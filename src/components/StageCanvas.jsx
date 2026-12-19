import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { findAnimal } from '../data/animals';
import { getThinkerVoxelGrid } from '../data/thinkerVoxels';

function silverMat(roughness = 0.2, metalness = 0.94, color = 0xdbe2ec) {
  return new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness,
  });
}

function freezeStaticMesh(mesh) {
  mesh.updateMatrix();
  mesh.matrixAutoUpdate = false;
  return mesh;
}

const _mergePos = new THREE.Vector3();
const _mergeNorm = new THREE.Vector3();
const _mergeNormMat = new THREE.Matrix3();

/**
 * Merges an array of { geo, matrix } parts (both indexed and non-indexed) into a single
 * indexed BufferGeometry to collapse static multi-part assemblies into 1 GPU draw call.
 */
function mergeStaticGeometries(parts, includeUv = false) {
  let totalVerts = 0;
  let totalIndices = 0;
  for (let i = 0; i < parts.length; i++) {
    const g = parts[i].geo;
    const vc = g.attributes.position.count;
    totalVerts += vc;
    totalIndices += g.index ? g.index.count : vc;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = includeUv ? new Float32Array(totalVerts * 2) : null;
  const indices =
    totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (let p = 0; p < parts.length; p++) {
    const { geo, matrix } = parts[p];
    const posAttr = geo.attributes.position;
    const normAttr = geo.attributes.normal;
    const uvAttr = includeUv ? geo.attributes.uv : null;
    const vc = posAttr.count;

    if (matrix) {
      _mergeNormMat.getNormalMatrix(matrix);
      for (let v = 0; v < vc; v++) {
        _mergePos.fromBufferAttribute(posAttr, v).applyMatrix4(matrix);
        const po = (vOffset + v) * 3;
        positions[po] = _mergePos.x;
        positions[po + 1] = _mergePos.y;
        positions[po + 2] = _mergePos.z;

        _mergeNorm.fromBufferAttribute(normAttr, v).applyMatrix3(_mergeNormMat).normalize();
        normals[po] = _mergeNorm.x;
        normals[po + 1] = _mergeNorm.y;
        normals[po + 2] = _mergeNorm.z;

        if (uvs && uvAttr) {
          const uo = (vOffset + v) * 2;
          uvs[uo] = uvAttr.getX(v);
          uvs[uo + 1] = uvAttr.getY(v);
        }
      }
    } else {
      positions.set(posAttr.array.subarray(0, vc * 3), vOffset * 3);
      normals.set(normAttr.array.subarray(0, vc * 3), vOffset * 3);
      if (uvs && uvAttr) {
        uvs.set(uvAttr.array.subarray(0, vc * 2), vOffset * 2);
      }
    }

    if (geo.index) {
      const idxArr = geo.index.array;
      const ic = geo.index.count;
      for (let k = 0; k < ic; k++) {
        indices[iOffset + k] = vOffset + idxArr[k];
      }
      iOffset += ic;
    } else {
      for (let k = 0; k < vc; k++) {
        indices[iOffset + k] = vOffset + k;
      }
      iOffset += vc;
    }

    vOffset += vc;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (uvs) merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Creates a single-group BoxGeometry whose 6 faces map to sub-rectangles [cx, cy, sw, sh]
 * inside a pixel-art atlas of dimensions (atlasW, atlasH), eliminating 6-material draw splits.
 */
function createAtlasBoxGeometry(w, h, d, atlasW, atlasH, faceRects) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const isPerFace = Array.isArray(faceRects[0]);
  const epsU = 1e-4 / atlasW;
  const epsV = 1e-4 / atlasH;

  for (let f = 0; f < 6; f++) {
    const rect = isPerFace ? faceRects[f] : faceRects;
    const u0 = rect[0] / atlasW + epsU;
    const u1 = (rect[0] + rect[2]) / atlasW - epsU;
    const vTop = 1 - rect[1] / atlasH - epsV;
    const vBot = 1 - (rect[1] + rect[3]) / atlasH + epsV;
    const base = f * 4;
    uv.setXY(base, u0, vTop);
    uv.setXY(base + 1, u1, vTop);
    uv.setXY(base + 2, u0, vBot);
    uv.setXY(base + 3, u1, vBot);
  }
  uv.needsUpdate = true;
  geo.clearGroups();
  return geo;
}

function writeUniformInstance(arr, idx, x, y, z, scale) {
  const o = idx * 16;
  if (scale <= 0) {
    for (let i = 0; i < 15; i++) arr[o + i] = 0;
    arr[o + 13] = -1000;
    arr[o + 15] = 1;
    return;
  }
  arr[o] = scale;
  arr[o + 1] = 0;
  arr[o + 2] = 0;
  arr[o + 3] = 0;
  arr[o + 4] = 0;
  arr[o + 5] = scale;
  arr[o + 6] = 0;
  arr[o + 7] = 0;
  arr[o + 8] = 0;
  arr[o + 9] = 0;
  arr[o + 10] = scale;
  arr[o + 11] = 0;
  arr[o + 12] = x;
  arr[o + 13] = y;
  arr[o + 14] = z;
  arr[o + 15] = 1;
}

const VOXEL_TEX_BASE = `${import.meta.env.BASE_URL}textures/voxel/`;
const SIGN_FONT_URL = `${import.meta.env.BASE_URL}fonts/Monocraft.otf`;
let signFontPromise = null;
const VOXEL_IMAGE_CACHE = new Map();

function ensureSignFontLoaded() {
  if (signFontPromise) return signFontPromise;
  if (typeof FontFace === 'undefined' || !document.fonts) {
    signFontPromise = Promise.resolve(false);
    return signFontPromise;
  }
  const face = new FontFace('Monocraft', `url(${SIGN_FONT_URL})`);
  signFontPromise = face
    .load()
    .then((loaded) => {
      document.fonts.add(loaded);
      return true;
    })
    .catch(() => false);
  return signFontPromise;
}

function loadVoxelImage(file) {
  let cached = VOXEL_IMAGE_CACHE.get(file);
  if (cached) return cached;
  cached = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = `${VOXEL_TEX_BASE}${file}`;
  });
  VOXEL_IMAGE_CACHE.set(file, cached);
  return cached;
}

function makePixelCanvasTexture(w, h, fallbackColor, setupFn, isSRGB = true) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (fallbackColor) {
    ctx.fillStyle = fallbackColor;
    ctx.fillRect(0, 0, w, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
  if (setupFn) setupFn(tex);
  return { canvas, ctx, tex };
}

function multiplyTintRGB(ctx, x, y, w, h, rgb) {
  const imgData = ctx.getImageData(x, y, w, h);
  const d = imgData.data;
  const tr = rgb[0] / 255;
  const tg = rgb[1] / 255;
  const tb = rgb[2] / 255;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = Math.round(d[i] * tr);
    d[i + 1] = Math.round(d[i + 1] * tg);
    d[i + 2] = Math.round(d[i + 2] * tb);
  }
  ctx.putImageData(imgData, x, y);
}

function srgbByteToLinear(b) {
  const c = b / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgbByte(l) {
  const c = Math.max(0, Math.min(1, l));
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.round(s * 255);
}

const _emissiveTmpColor = new THREE.Color();
function paintBakedEmissiveRect(albedoCtx, emissiveCtx, x, y, w, h, emissiveHex, intensity) {
  _emissiveTmpColor.setHex(emissiveHex);
  const fr = _emissiveTmpColor.r * intensity;
  const fg = _emissiveTmpColor.g * intensity;
  const fb = _emissiveTmpColor.b * intensity;
  const imgData = albedoCtx.getImageData(x, y, w, h);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = linearToSrgbByte(srgbByteToLinear(d[i]) * fr);
    d[i + 1] = linearToSrgbByte(srgbByteToLinear(d[i + 1]) * fg);
    d[i + 2] = linearToSrgbByte(srgbByteToLinear(d[i + 2]) * fb);
    d[i + 3] = 255;
  }
  emissiveCtx.putImageData(imgData, x, y);
}

// Unified 128x64 Opaque Voxel Block Atlas layout (rect = [cx, cy, sw, sh])
const ATLAS_W = 128;
const ATLAS_H = 64;
const TILE_RECTS = {
  grassTop: [0, 0, 16, 16],
  grassSide: [16, 0, 16, 16],
  dirt: [32, 0, 16, 16],
  stone: [48, 0, 16, 16],
  stoneBricks: [64, 0, 16, 16],
  obsidian: [80, 0, 16, 16],
  bedrock: [96, 0, 16, 16],
  diamond: [112, 0, 16, 16],
  gold: [0, 16, 16, 16],
  sand: [16, 16, 16, 16],
  oakLogSide: [32, 16, 16, 16],
  oakLogTop: [48, 16, 16, 16],
  planks: [64, 16, 16, 16],
  cobble: [80, 16, 16, 16],
  roofDark: [96, 16, 16, 16],
  windowLit: [112, 16, 16, 16],
  craftTop: [0, 32, 16, 16],
  craftFront: [16, 32, 16, 16],
  craftSide: [32, 32, 16, 16],
  tntSide: [48, 32, 16, 16],
  tntTop: [64, 32, 16, 16],
  tntBottom: [80, 32, 16, 16],
  torchSide: [0, 48, 2, 10],
  torchTop: [4, 48, 2, 2],
  signPost: [8, 48, 2, 14],
  signBack: [16, 48, 24, 12],
};

const BLOCK_FACE_RECTS = {
  grass: [
    TILE_RECTS.grassSide,
    TILE_RECTS.grassSide,
    TILE_RECTS.grassTop,
    TILE_RECTS.dirt,
    TILE_RECTS.grassSide,
    TILE_RECTS.grassSide,
  ],
  dirt: TILE_RECTS.dirt,
  stone: TILE_RECTS.stone,
  stoneBricks: TILE_RECTS.stoneBricks,
  obsidian: TILE_RECTS.obsidian,
  bedrock: TILE_RECTS.bedrock,
  diamond: TILE_RECTS.diamond,
  gold: TILE_RECTS.gold,
  sand: TILE_RECTS.sand,
  oakLog: [
    TILE_RECTS.oakLogSide,
    TILE_RECTS.oakLogSide,
    TILE_RECTS.oakLogTop,
    TILE_RECTS.oakLogTop,
    TILE_RECTS.oakLogSide,
    TILE_RECTS.oakLogSide,
  ],
  planks: TILE_RECTS.planks,
  cobble: TILE_RECTS.cobble,
  roofDark: TILE_RECTS.roofDark,
  windowLit: TILE_RECTS.windowLit,
  craftingTable: [
    TILE_RECTS.craftSide,
    TILE_RECTS.craftSide,
    TILE_RECTS.craftTop,
    TILE_RECTS.planks,
    TILE_RECTS.craftFront,
    TILE_RECTS.craftSide,
  ],
  torch: [
    TILE_RECTS.torchSide,
    TILE_RECTS.torchSide,
    TILE_RECTS.torchTop,
    TILE_RECTS.dirt,
    TILE_RECTS.torchSide,
    TILE_RECTS.torchSide,
  ],
  tnt: [
    TILE_RECTS.tntSide,
    TILE_RECTS.tntSide,
    TILE_RECTS.tntTop,
    TILE_RECTS.tntBottom,
    TILE_RECTS.tntSide,
    TILE_RECTS.tntSide,
  ],
};

const SPRITE_ATLAS_SIZE = 32;
const SPRITE_RECTS = {
  sapling: [0, 0, 16, 16],
  poppy: [16, 0, 16, 16],
  dandelion: [0, 16, 16, 16],
  cornflower: [16, 16, 16, 16],
};

function createVoxelPackMaterials() {
  const PLAINS_GRASS = [106, 168, 82];
  const PLAINS_FOLIAGE = [76, 148, 46];
  const PLAINS_WATER = [58, 108, 206];

  const albedoObj = makePixelCanvasTexture(ATLAS_W, ATLAS_H, '#734f35');
  const emissiveObj = makePixelCanvasTexture(ATLAS_W, ATLAS_H, '#000000');
  const roughnessObj = makePixelCanvasTexture(ATLAS_W, ATLAS_H, '#ebebeb', null, false);

  const setRoughnessRect = (rect, roughness) => {
    const g = Math.round(roughness * 255);
    roughnessObj.ctx.fillStyle = `rgb(${g},${g},${g})`;
    roughnessObj.ctx.fillRect(rect[0], rect[1], rect[2], rect[3]);
  };

  const initAtlasSlot = (rect, fallback, roughness = 0.92, emissiveHex = 0, emissiveInt = 0) => {
    albedoObj.ctx.fillStyle = fallback;
    albedoObj.ctx.fillRect(rect[0], rect[1], rect[2], rect[3]);
    setRoughnessRect(rect, roughness);
    if (emissiveInt > 0) {
      paintBakedEmissiveRect(
        albedoObj.ctx,
        emissiveObj.ctx,
        rect[0],
        rect[1],
        rect[2],
        rect[3],
        emissiveHex,
        emissiveInt
      );
    }
  };

  initAtlasSlot(TILE_RECTS.grassTop, '#539e43', 0.92);
  initAtlasSlot(TILE_RECTS.grassSide, '#734f35', 0.92);
  initAtlasSlot(TILE_RECTS.dirt, '#734f35', 0.92);
  initAtlasSlot(TILE_RECTS.stone, '#67707d', 0.92);
  initAtlasSlot(TILE_RECTS.stoneBricks, '#6e7680', 0.92);
  initAtlasSlot(TILE_RECTS.obsidian, '#1a1226', 0.78);
  initAtlasSlot(TILE_RECTS.bedrock, '#22262e', 0.94);
  initAtlasSlot(TILE_RECTS.diamond, '#4ae6eb', 0.78);
  initAtlasSlot(TILE_RECTS.gold, '#e8b84b', 0.8);
  initAtlasSlot(TILE_RECTS.sand, '#d4bc84', 0.92);
  initAtlasSlot(TILE_RECTS.oakLogSide, '#5e3f27', 0.92);
  initAtlasSlot(TILE_RECTS.oakLogTop, '#9f7848', 0.92);
  initAtlasSlot(TILE_RECTS.planks, '#c49660', 0.92);
  initAtlasSlot(TILE_RECTS.cobble, '#87909c', 0.92);
  initAtlasSlot(TILE_RECTS.roofDark, '#5a4028', 0.92);
  initAtlasSlot(TILE_RECTS.windowLit, '#ffbe5c', 0.65, 0xffc66e, 0.28);
  initAtlasSlot(TILE_RECTS.craftTop, '#7a5230', 0.92);
  initAtlasSlot(TILE_RECTS.craftFront, '#8c613a', 0.92);
  initAtlasSlot(TILE_RECTS.craftSide, '#8c613a', 0.92);
  initAtlasSlot(TILE_RECTS.tntSide, '#d63b2f', 0.92);
  initAtlasSlot(TILE_RECTS.tntTop, '#c4362a', 0.92);
  initAtlasSlot(TILE_RECTS.tntBottom, '#c4362a', 0.92);
  initAtlasSlot(TILE_RECTS.torchSide, '#8f6338', 0.78, 0xffa642, 0.12);
  initAtlasSlot(TILE_RECTS.torchTop, '#ffd059', 0.5, 0xffc85c, 0.55);
  initAtlasSlot(TILE_RECTS.signPost, '#7a5732', 0.92);
  initAtlasSlot(TILE_RECTS.signBack, '#9f7848', 0.92);
  roughnessObj.tex.needsUpdate = true;
  emissiveObj.tex.needsUpdate = true;

  const loadTile = (file, rect, emissiveHex = 0, emissiveInt = 0) => {
    loadVoxelImage(file).then((img) => {
      if (!img) return;
      albedoObj.ctx.clearRect(rect[0], rect[1], rect[2], rect[3]);
      albedoObj.ctx.drawImage(img, 0, 0, rect[2], rect[3], rect[0], rect[1], rect[2], rect[3]);
      albedoObj.tex.needsUpdate = true;
      if (emissiveInt > 0) {
        paintBakedEmissiveRect(
          albedoObj.ctx,
          emissiveObj.ctx,
          rect[0],
          rect[1],
          rect[2],
          rect[3],
          emissiveHex,
          emissiveInt
        );
        emissiveObj.tex.needsUpdate = true;
      }
    });
  };

  loadTile('dirt.png', TILE_RECTS.dirt);
  loadTile('stone.png', TILE_RECTS.stone);
  loadTile('stone_bricks.png', TILE_RECTS.stoneBricks);
  loadTile('obsidian.png', TILE_RECTS.obsidian);
  loadTile('bedrock.png', TILE_RECTS.bedrock);
  loadTile('diamond_ore.png', TILE_RECTS.diamond);
  loadTile('gold_ore.png', TILE_RECTS.gold);
  loadTile('sand.png', TILE_RECTS.sand);
  loadTile('oak_log.png', TILE_RECTS.oakLogSide);
  loadTile('oak_log_top.png', TILE_RECTS.oakLogTop);
  loadTile('oak_planks.png', TILE_RECTS.planks);
  loadTile('cobblestone.png', TILE_RECTS.cobble);
  loadTile('spruce_planks.png', TILE_RECTS.roofDark);
  loadTile('glowstone.png', TILE_RECTS.windowLit, 0xffc66e, 0.28);
  loadTile('crafting_table_top.png', TILE_RECTS.craftTop);
  loadTile('crafting_table_front.png', TILE_RECTS.craftFront);
  loadTile('crafting_table_side.png', TILE_RECTS.craftSide);
  loadTile('tnt_side.png', TILE_RECTS.tntSide);
  loadTile('tnt_top.png', TILE_RECTS.tntTop);
  loadTile('tnt_bottom.png', TILE_RECTS.tntBottom);

  loadVoxelImage('grass_block_top.png').then((img) => {
    if (!img) return;
    const r = TILE_RECTS.grassTop;
    albedoObj.ctx.clearRect(r[0], r[1], r[2], r[3]);
    albedoObj.ctx.drawImage(img, 0, 0, 16, 16, r[0], r[1], 16, 16);
    multiplyTintRGB(albedoObj.ctx, r[0], r[1], 16, 16, PLAINS_GRASS);
    albedoObj.tex.needsUpdate = true;
  });

  Promise.all([
    loadVoxelImage('grass_block_side.png'),
    loadVoxelImage('grass_block_side_overlay.png'),
  ]).then(([baseImg, overlayImg]) => {
    if (!baseImg) return;
    const r = TILE_RECTS.grassSide;
    albedoObj.ctx.clearRect(r[0], r[1], 16, 16);
    albedoObj.ctx.drawImage(baseImg, 0, 0, 16, 16, r[0], r[1], 16, 16);
    if (overlayImg) {
      const ov = document.createElement('canvas');
      ov.width = 16;
      ov.height = 16;
      const octx = ov.getContext('2d');
      octx.drawImage(overlayImg, 0, 0, 16, 16);
      multiplyTintRGB(octx, 0, 0, 16, 16, PLAINS_GRASS);
      albedoObj.ctx.drawImage(ov, r[0], r[1]);
    }
    albedoObj.tex.needsUpdate = true;
  });

  loadVoxelImage('torch.png').then((img) => {
    if (!img) return;
    const rs = TILE_RECTS.torchSide;
    const rt = TILE_RECTS.torchTop;
    albedoObj.ctx.clearRect(rs[0], rs[1], rs[2], rs[3]);
    albedoObj.ctx.drawImage(img, 7, 6, 2, 10, rs[0], rs[1], 2, 10);
    albedoObj.ctx.clearRect(rt[0], rt[1], rt[2], rt[3]);
    albedoObj.ctx.drawImage(img, 7, 6, 2, 2, rt[0], rt[1], 2, 2);
    paintBakedEmissiveRect(
      albedoObj.ctx,
      emissiveObj.ctx,
      rs[0],
      rs[1],
      rs[2],
      rs[3],
      0xffa642,
      0.12
    );
    paintBakedEmissiveRect(
      albedoObj.ctx,
      emissiveObj.ctx,
      rt[0],
      rt[1],
      rt[2],
      rt[3],
      0xffc85c,
      0.55
    );
    albedoObj.tex.needsUpdate = true;
    emissiveObj.tex.needsUpdate = true;
  });

  const signEntityPromise = loadVoxelImage('oak_sign_entity.png');
  signEntityPromise.then((img) => {
    if (!img) return;
    const rb = TILE_RECTS.signBack;
    const rp = TILE_RECTS.signPost;
    albedoObj.ctx.clearRect(rb[0], rb[1], rb[2], rb[3]);
    albedoObj.ctx.drawImage(img, 28, 2, 24, 12, rb[0], rb[1], 24, 12);
    albedoObj.ctx.clearRect(rp[0], rp[1], rp[2], rp[3]);
    albedoObj.ctx.drawImage(img, 2, 16, 2, 14, rp[0], rp[1], 2, 14);
    albedoObj.tex.needsUpdate = true;
  });

  const opaqueAtlasMat = new THREE.MeshStandardMaterial({
    map: albedoObj.tex,
    emissiveMap: emissiveObj.tex,
    emissive: 0xffffff,
    emissiveIntensity: 1.0,
    roughnessMap: roughnessObj.tex,
    roughness: 1.0,
    metalness: 0.0,
  });

  // Oak leaves (alphaTest Fancy leaves with Plains foliage tint)
  const leavesObj = makePixelCanvasTexture(16, 16, '#387c33');
  loadVoxelImage('oak_leaves.png').then((img) => {
    if (!img) return;
    leavesObj.ctx.clearRect(0, 0, 16, 16);
    leavesObj.ctx.drawImage(img, 0, 0, 16, 16);
    multiplyTintRGB(leavesObj.ctx, 0, 0, 16, 16, PLAINS_FOLIAGE);
    leavesObj.tex.needsUpdate = true;
  });
  const leavesMat = new THREE.MeshStandardMaterial({
    map: leavesObj.tex,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    roughness: 0.92,
    metalness: 0.0,
  });

  // Unified 32x32 cutout sprite atlas (sapling + poppy + dandelion + cornflower)
  const spriteObj = makePixelCanvasTexture(SPRITE_ATLAS_SIZE, SPRITE_ATLAS_SIZE, null);
  const initSpriteQuad = (file, rect, fallback) => {
    spriteObj.ctx.fillStyle = fallback;
    spriteObj.ctx.fillRect(rect[0], rect[1], rect[2], rect[3]);
    loadVoxelImage(file).then((img) => {
      if (!img) return;
      spriteObj.ctx.clearRect(rect[0], rect[1], rect[2], rect[3]);
      spriteObj.ctx.drawImage(img, 0, 0, 16, 16, rect[0], rect[1], 16, 16);
      spriteObj.tex.needsUpdate = true;
    });
  };
  initSpriteQuad('oak_sapling.png', SPRITE_RECTS.sapling, '#4b8c3b');
  initSpriteQuad('poppy.png', SPRITE_RECTS.poppy, '#d94848');
  initSpriteQuad('dandelion.png', SPRITE_RECTS.dandelion, '#f0c946');
  initSpriteQuad('cornflower.png', SPRITE_RECTS.cornflower, '#59b8e6');
  const spriteAtlasMat = new THREE.MeshStandardMaterial({
    map: spriteObj.tex,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    roughness: 0.9,
    metalness: 0.0,
  });

  // Single shared water texture & material (pond tiles 3x5 via geometry UVs)
  const waterObj = makePixelCanvasTexture(16, 16, '#2b8ec2', (t) => {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  });
  loadVoxelImage('water_still.png').then((img) => {
    if (!img) return;
    waterObj.ctx.clearRect(0, 0, 16, 16);
    waterObj.ctx.drawImage(img, 0, 0, 16, 16, 0, 0, 16, 16);
    multiplyTintRGB(waterObj.ctx, 0, 0, 16, 16, PLAINS_WATER);
    waterObj.tex.needsUpdate = true;
  });
  const waterMat = new THREE.MeshStandardMaterial({
    map: waterObj.tex,
    transparent: true,
    opacity: 0.78,
    roughness: 0.14,
    metalness: 0.18,
  });

  // Nether portal sheet (crop top 16x16 frame from 16x512 strip)
  const portalObj = makePixelCanvasTexture(16, 16, '#7b2cbf', (t) => {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 3);
  });
  loadVoxelImage('nether_portal.png').then((img) => {
    if (!img) return;
    portalObj.ctx.clearRect(0, 0, 16, 16);
    portalObj.ctx.drawImage(img, 0, 0, 16, 16, 0, 0, 16, 16);
    portalObj.tex.needsUpdate = true;
  });
  const netherPortalMat = new THREE.MeshStandardMaterial({
    map: portalObj.tex,
    emissiveMap: portalObj.tex,
    emissive: 0x8b3dff,
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.86,
    side: THREE.DoubleSide,
    roughness: 0.35,
    metalness: 0.0,
  });

  const tntFlash = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 0.95,
    roughness: 0.3,
  });

  return {
    opaqueAtlasMat,
    leavesMat,
    spriteAtlasMat,
    waterMat,
    netherPortalMat,
    portalTex: portalObj.tex,
    signEntityPromise,
    tntFlash,
  };
}

/**
 * Composites all 36 character faces + outer overlay layers onto ONE single 64x64
 * CanvasTexture + ONE MeshStandardMaterial (eliminating 35 textures, 35 materials & 60 draw calls).
 */
function createCharacterSkinRigAssets(px) {
  const skinObj = makePixelCanvasTexture(64, 64, null);
  const faceSlots = [];

  const reg = (sx, sy, sw, sh, ox, oy, fallbackColor) => {
    skinObj.ctx.fillStyle = fallbackColor;
    skinObj.ctx.fillRect(sx, sy, sw, sh);
    faceSlots.push([sx, sy, sw, sh, ox, oy]);
    return [sx, sy, sw, sh];
  };

  const headRects = [
    reg(16, 8, 8, 8, 48, 8, '#c89675'),
    reg(0, 8, 8, 8, 32, 8, '#c89675'),
    reg(8, 0, 8, 8, 40, 0, '#2f1f13'),
    reg(16, 0, 8, 8, 48, 0, '#b58262'),
    reg(8, 8, 8, 8, 40, 8, '#c89675'),
    reg(24, 8, 8, 8, 56, 8, '#2f1f13'),
  ];
  const torsoRects = [
    reg(28, 20, 4, 12, 28, 36, '#00a6a6'),
    reg(16, 20, 4, 12, 16, 36, '#00a6a6'),
    reg(20, 16, 8, 4, 20, 32, '#00a6a6'),
    reg(28, 16, 8, 4, 28, 32, '#009797'),
    reg(20, 20, 8, 12, 20, 36, '#00a6a6'),
    reg(32, 20, 8, 12, 32, 36, '#00a6a6'),
  ];
  const rightArmRects = [
    reg(48, 20, 4, 12, 48, 36, '#c89675'),
    reg(40, 20, 4, 12, 40, 36, '#c89675'),
    reg(44, 16, 4, 4, 44, 32, '#00a6a6'),
    reg(48, 16, 4, 4, 48, 32, '#b88565'),
    reg(44, 20, 4, 12, 44, 36, '#c89675'),
    reg(52, 20, 4, 12, 52, 36, '#c89675'),
  ];
  const leftArmRects = [
    reg(40, 52, 4, 12, 56, 52, '#c89675'),
    reg(32, 52, 4, 12, 48, 52, '#c89675'),
    reg(36, 48, 4, 4, 52, 48, '#00a6a6'),
    reg(40, 48, 4, 4, 56, 48, '#b88565'),
    reg(36, 52, 4, 12, 52, 52, '#c89675'),
    reg(44, 52, 4, 12, 60, 52, '#c89675'),
  ];
  const rightLegRects = [
    reg(8, 20, 4, 12, 8, 36, '#3c44aa'),
    reg(0, 20, 4, 12, 0, 36, '#3c44aa'),
    reg(4, 16, 4, 4, 4, 32, '#3c44aa'),
    reg(8, 16, 4, 4, 8, 32, '#404040'),
    reg(4, 20, 4, 12, 4, 36, '#3c44aa'),
    reg(12, 20, 4, 12, 12, 36, '#3c44aa'),
  ];
  const leftLegRects = [
    reg(24, 52, 4, 12, 8, 52, '#3c44aa'),
    reg(16, 52, 4, 12, 0, 52, '#3c44aa'),
    reg(20, 48, 4, 4, 4, 48, '#3c44aa'),
    reg(24, 48, 4, 4, 8, 48, '#404040'),
    reg(20, 52, 4, 12, 4, 52, '#3c44aa'),
    reg(28, 52, 4, 12, 12, 52, '#3c44aa'),
  ];

  loadVoxelImage('player_skin.png').then((img) => {
    if (!img) return;
    for (let i = 0; i < faceSlots.length; i++) {
      const [sx, sy, sw, sh, ox, oy] = faceSlots[i];
      skinObj.ctx.clearRect(sx, sy, sw, sh);
      skinObj.ctx.drawImage(img, sx, sy, sw, sh, sx, sy, sw, sh);
      skinObj.ctx.drawImage(img, ox, oy, sw, sh, sx, sy, sw, sh);
    }
    skinObj.tex.needsUpdate = true;
  });

  const skinMat = new THREE.MeshStandardMaterial({
    map: skinObj.tex,
    roughness: 0.74,
    metalness: 0.04,
  });

  const headGeo = createAtlasBoxGeometry(8 * px, 8 * px, 8 * px, 64, 64, headRects);
  const torsoGeo = createAtlasBoxGeometry(8 * px, 12 * px, 4 * px, 64, 64, torsoRects);
  const rightArmGeo = createAtlasBoxGeometry(4 * px, 12 * px, 4 * px, 64, 64, rightArmRects);
  const leftArmGeo = createAtlasBoxGeometry(4 * px, 12 * px, 4 * px, 64, 64, leftArmRects);
  const rightLegGeo = createAtlasBoxGeometry(4 * px, 12 * px, 4 * px, 64, 64, rightLegRects);
  const leftLegGeo = createAtlasBoxGeometry(4 * px, 12 * px, 4 * px, 64, 64, leftLegRects);

  const limbGeos = [torsoGeo, headGeo, rightArmGeo, leftArmGeo, rightLegGeo, leftLegGeo];
  const skinnedGeo = mergeStaticGeometries(
    limbGeos.map((geo) => ({ geo, matrix: null })),
    true
  );
  for (let i = 0; i < limbGeos.length; i++) limbGeos[i].dispose();

  const totalVerts = skinnedGeo.attributes.position.count; // 6 * 24 = 144
  const skinIndices = new Uint16Array(totalVerts * 4);
  const skinWeights = new Float32Array(totalVerts * 4);
  for (let limb = 0; limb < 6; limb++) {
    for (let v = 0; v < 24; v++) {
      const base = (limb * 24 + v) * 4;
      skinIndices[base] = limb;
      skinWeights[base] = 1;
    }
  }
  skinnedGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  skinnedGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

  return {
    skinMat,
    skinnedGeo,
  };
}

function buildPixelItem(file, px, sharedMat, sharedGeo, gripX = 2, gripY = 13, upright = false) {
  const group = new THREE.Group();
  const itemPx = 0.72 * px;
  const maxPixels = 256;
  const inst = new THREE.InstancedMesh(sharedGeo, sharedMat, maxPixels);
  inst.count = 0;
  inst.castShadow = true;
  inst.userData = { part: 'leftArm' };
  group.add(inst);

  loadVoxelImage(file).then((img) => {
    if (!img) return;
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, 16, 16);
    const data = ctx.getImageData(0, 0, 16, 16).data;
    const arr = inst.instanceMatrix.array;
    const col = new THREE.Color();
    let count = 0;
    for (let iy = 0; iy < 16; iy++) {
      for (let ix = 0; ix < 16; ix++) {
        const off = (iy * 16 + ix) * 4;
        if (data[off + 3] <= 128) continue;
        if (upright) {
          writeUniformInstance(arr, count, (ix - gripX) * itemPx, (gripY - iy) * itemPx, 0, 1);
        } else {
          writeUniformInstance(arr, count, 0, (ix - gripX) * itemPx, (gripY - iy) * itemPx, 1);
        }
        col.setRGB(
          data[off] / 255,
          data[off + 1] / 255,
          data[off + 2] / 255,
          THREE.SRGBColorSpace
        );
        inst.setColorAt(count, col);
        count++;
      }
    }
    inst.count = count;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  });

  return group;
}

function createCrossedSpriteGeometry(size, rect) {
  const eps = 1e-4 / SPRITE_ATLAS_SIZE;
  const u0 = rect[0] / SPRITE_ATLAS_SIZE + eps;
  const u1 = (rect[0] + rect[2]) / SPRITE_ATLAS_SIZE - eps;
  const vTop = 1 - rect[1] / SPRITE_ATLAS_SIZE - eps;
  const vBot = 1 - (rect[1] + rect[3]) / SPRITE_ATLAS_SIZE + eps;

  const basePlane = new THREE.PlaneGeometry(size, size);
  const uv = basePlane.attributes.uv;
  uv.setXY(0, u0, vTop);
  uv.setXY(1, u1, vTop);
  uv.setXY(2, u0, vBot);
  uv.setXY(3, u1, vBot);

  const m1 = new THREE.Matrix4().makeRotationY(Math.PI * 0.25).setPosition(0, size * 0.5, 0);
  const m2 = new THREE.Matrix4().makeRotationY(-Math.PI * 0.25).setPosition(0, size * 0.5, 0);
  const crossed = mergeStaticGeometries(
    [
      { geo: basePlane, matrix: m1 },
      { geo: basePlane, matrix: m2 },
    ],
    true
  );
  basePlane.dispose();
  return crossed;
}

/**
 * Builds the entire static cutaway voxel terrain (with 6-neighbor interior face culling!)
 * into ONE single indexed BufferGeometry rendered in 1 draw call.
 */
function buildCulledTerrainGeometry(voxelGrid, maxY, gridX, gridZ, cellToX, cellToZ, baseOffset, b, idToKey) {
  const strideY = gridZ;
  const strideX = maxY * gridZ;
  const getAt = (gx, gy, gz) => {
    if (gx < 0 || gx >= gridX || gy < 0 || gy >= maxY || gz < 0 || gz >= gridZ) return 0;
    return voxelGrid[gx * strideX + gy * strideY + gz];
  };

  const FACE_DIRS = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  const h = b * 0.5;
  // Exact vertex corners per face matching THREE.BoxGeometry UV orientation [v0, v1, v2, v3]
  const FACE_VERTS = [
    [[h, h, h], [h, h, -h], [h, -h, h], [h, -h, -h]],
    [[-h, h, -h], [-h, h, h], [-h, -h, -h], [-h, -h, h]],
    [[-h, h, -h], [h, h, -h], [-h, h, h], [h, h, h]],
    [[-h, -h, h], [h, -h, h], [-h, -h, -h], [h, -h, -h]],
    [[-h, h, h], [h, h, h], [-h, -h, h], [h, -h, h]],
    [[h, h, -h], [-h, h, -h], [h, -h, -h], [-h, -h, -h]],
  ];

  let faceCount = 0;
  for (let gx = 0; gx < gridX; gx++) {
    for (let gy = 0; gy < maxY; gy++) {
      for (let gz = 0; gz < gridZ; gz++) {
        if (voxelGrid[gx * strideX + gy * strideY + gz] === 0) continue;
        for (let f = 0; f < 6; f++) {
          const d = FACE_DIRS[f];
          if (getAt(gx + d[0], gy + d[1], gz + d[2]) === 0) faceCount++;
        }
      }
    }
  }

  const positions = new Float32Array(faceCount * 12);
  const normals = new Float32Array(faceCount * 12);
  const uvs = new Float32Array(faceCount * 8);
  const indices =
    faceCount * 4 > 65535 ? new Uint32Array(faceCount * 6) : new Uint16Array(faceCount * 6);

  const epsU = 1e-4 / ATLAS_W;
  const epsV = 1e-4 / ATLAS_H;
  let fIdx = 0;

  for (let gx = 0; gx < gridX; gx++) {
    const wx = cellToX(gx);
    for (let gy = 0; gy < maxY; gy++) {
      const wy = baseOffset + (gy + 0.5) * b;
      for (let gz = 0; gz < gridZ; gz++) {
        const blockId = voxelGrid[gx * strideX + gy * strideY + gz];
        if (blockId === 0) continue;
        const wz = cellToZ(gz);
        const faceRects = BLOCK_FACE_RECTS[idToKey[blockId]];
        const isPerFace = Array.isArray(faceRects[0]);

        for (let f = 0; f < 6; f++) {
          const dir = FACE_DIRS[f];
          if (getAt(gx + dir[0], gy + dir[1], gz + dir[2]) !== 0) continue;

          const fv = FACE_VERTS[f];
          const rect = isPerFace ? faceRects[f] : faceRects;
          const u0 = rect[0] / ATLAS_W + epsU;
          const u1 = (rect[0] + rect[2]) / ATLAS_W - epsU;
          const vTop = 1 - rect[1] / ATLAS_H - epsV;
          const vBot = 1 - (rect[1] + rect[3]) / ATLAS_H + epsV;

          const vBase = fIdx * 4;
          const pBase = vBase * 3;
          const uBase = vBase * 2;
          for (let c = 0; c < 4; c++) {
            const po = pBase + c * 3;
            positions[po] = wx + fv[c][0];
            positions[po + 1] = wy + fv[c][1];
            positions[po + 2] = wz + fv[c][2];
            normals[po] = dir[0];
            normals[po + 1] = dir[1];
            normals[po + 2] = dir[2];
          }
          uvs[uBase] = u0;
          uvs[uBase + 1] = vTop;
          uvs[uBase + 2] = u1;
          uvs[uBase + 3] = vTop;
          uvs[uBase + 4] = u0;
          uvs[uBase + 5] = vBot;
          uvs[uBase + 6] = u1;
          uvs[uBase + 7] = vBot;

          const iBase = fIdx * 6;
          indices[iBase] = vBase;
          indices[iBase + 1] = vBase + 2;
          indices[iBase + 2] = vBase + 1;
          indices[iBase + 3] = vBase + 2;
          indices[iBase + 4] = vBase + 3;
          indices[iBase + 5] = vBase + 1;
          fIdx++;
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * NeuroCraft 3D Diorama: Expanded chunk (23x18) using Trailers Vision (CC-BY-4.0)
 * textures + user's personal custom player skin, cave tunnel (cobblestone mining),
 * animated obsidian Nether Portal (glowstone runs), waterfall & sand pond, 6 harvestable
 * trees, and a permanent two-story timber & stone lodge with smoking chimney.
 */
function buildNeuroCraftPlayer() {
  const root = new THREE.Group();
  const mat = createVoxelPackMaterials();
  const frameMetal = silverMat(0.36, 0.86, 0x161a22);
  const extraDisposables = [mat.tntFlash];

  // --- 1. Expanded Cutaway Chunk Geometry & Flat Typed-Array Heightmap (23x18) ---
  const GRID_X = 23;
  const GRID_Z = 18;
  const GRID_CELLS = GRID_X * GRID_Z;
  const MAX_TERRAIN_Y = 9;
  const b = 0.162;
  const halfX = 11;
  const halfZ = 8.5;
  const baseOffset = 0.06;
  const chunkW = GRID_X * b;
  const chunkD = GRID_Z * b;
  const dioramaSphere = new THREE.Sphere(new THREE.Vector3(0, 1.05, 0), 3.2);

  const cellToX = (gx) => (gx - halfX) * b;
  const cellToZ = (gz) => (gz - halfZ) * b;
  const xToCell = (x) => Math.max(0, Math.min(GRID_X - 1, Math.round(x / b + halfX)));
  const zToCell = (z) => Math.max(0, Math.min(GRID_Z - 1, Math.round(z / b + halfZ)));
  const cellIdx = (gx, gz) => gx * GRID_Z + gz;

  const diorama = new THREE.Group();
  root.add(diorama);

  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(chunkW + 0.1, baseOffset, chunkD + 0.1),
    frameMetal
  );
  plinth.position.y = baseOffset * 0.5;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  freezeStaticMesh(plinth);
  diorama.add(plinth);

  const BIT_WATER = 1;
  const BIT_STATIC_BLOCKED = 2;
  const BIT_TREE = 4;
  const heightGrid = new Uint8Array(GRID_CELLS);
  const cellFlags = new Uint8Array(GRID_CELLS);

  for (let gx = 0; gx < GRID_X; gx++) {
    for (let gz = 0; gz < GRID_Z; gz++) {
      const ci = cellIdx(gx, gz);
      if (gx <= 4 && gz <= 3) {
        heightGrid[ci] = 5;
      } else if (gx === 5 && gz <= 5) {
        heightGrid[ci] = 4;
      } else if (gx >= 16 && gz <= 4) {
        heightGrid[ci] = 4;
      } else if (gx >= 1 && gx <= 4 && gz >= 9 && gz <= 13) {
        heightGrid[ci] = 2;
        cellFlags[ci] |= BIT_WATER;
      } else {
        heightGrid[ci] = 3;
      }
    }
  }

  for (let gx = 0; gx <= 4; gx++) heightGrid[cellIdx(gx, 4)] = 6;
  heightGrid[cellIdx(0, 5)] = 6;
  heightGrid[cellIdx(1, 5)] = 6;
  heightGrid[cellIdx(2, 5)] = 6;
  heightGrid[cellIdx(3, 5)] = 4;
  heightGrid[cellIdx(4, 5)] = 4;
  heightGrid[cellIdx(0, 6)] = 5;
  heightGrid[cellIdx(1, 6)] = 5;
  heightGrid[cellIdx(3, 6)] = 6;
  heightGrid[cellIdx(4, 6)] = 5;

  heightGrid[cellIdx(2, 6)] = 4;
  heightGrid[cellIdx(2, 7)] = 3;
  heightGrid[cellIdx(2, 8)] = 2;
  cellFlags[cellIdx(2, 6)] |= BIT_WATER;
  cellFlags[cellIdx(2, 7)] |= BIT_WATER;
  cellFlags[cellIdx(2, 8)] |= BIT_WATER;

  const MAX_VERT_REACH = 4;
  const MAX_PILLAR_HEIGHT = 7;
  const PILLAR_SPOTS = [
    [8, 11], [14, 11], [11, 12],
    [6, 7], [6, 9],
    [16, 6], [16, 8],
    [9, 4], [11, 4], [13, 4],
  ];
  const pillar = {
    gx: 11,
    gz: 12,
    baseGy: 4,
    count: 0,
    targetCount: 0,
    instMesh: null,
    baseInstIdx: 0,
  };
  const getCellTopGy = (gx, gz) =>
    heightGrid[gx * GRID_Z + gz] +
    (pillar.count > 0 && gx === pillar.gx && gz === pillar.gz ? pillar.count : 0);

  const getSurfaceY = (x, z) => {
    const gx = xToCell(x);
    const gz = zToCell(z);
    return baseOffset + (getCellTopGy(gx, gz) + 1) * b;
  };

  // Populate 3D voxel grid for face-culled single-mesh terrain
  const ID_TO_KEY = [
    null,
    'bedrock',
    'stone',
    'diamond',
    'gold',
    'dirt',
    'sand',
    'grass',
    'cobble',
    'planks',
    'stoneBricks',
    'obsidian',
    'craftingTable',
  ];
  const B_BEDROCK = 1;
  const B_STONE = 2;
  const B_DIAMOND = 3;
  const B_GOLD = 4;
  const B_DIRT = 5;
  const B_SAND = 6;
  const B_GRASS = 7;
  const B_COBBLE = 8;
  const B_PLANKS = 9;
  const B_STONE_BRICKS = 10;
  const B_OBSIDIAN = 11;
  const B_CRAFT = 12;

  const surfaceKindGrid = new Uint8Array(GRID_CELLS);
  const caveStoneGrid = new Uint8Array(GRID_CELLS);
  const markCells = (arr, val, list) => {
    for (let i = 0; i < list.length; i++) {
      arr[cellIdx(list[i][0], list[i][1])] = val;
    }
  };

  markCells(surfaceKindGrid, B_SAND, [
    [1, 14], [2, 14], [3, 14], [4, 14],
    [5, 9], [5, 10], [5, 11], [5, 12], [5, 13],
    [0, 9], [0, 10], [0, 11], [0, 12],
    [1, 8], [3, 8], [4, 8],
  ]);
  markCells(surfaceKindGrid, B_COBBLE, [
    [11, 12], [11, 13], [10, 12], [9, 12], [8, 12], [7, 12], [6, 11],
    [12, 12], [13, 11], [14, 10], [15, 9], [16, 8], [17, 7], [18, 6],
    [7, 8], [7, 7], [6, 6], [5, 5],
  ]);
  for (let gx = 8; gx <= 14; gx++) {
    for (let gz = 5; gz <= 11; gz++) {
      surfaceKindGrid[cellIdx(gx, gz)] = B_PLANKS;
    }
  }
  markCells(surfaceKindGrid, B_STONE_BRICKS, [
    [18, 4], [19, 4], [18, 5], [19, 5],
  ]);
  markCells(surfaceKindGrid, B_OBSIDIAN, [
    [17, 3], [18, 3], [19, 3], [20, 3],
  ]);
  markCells(caveStoneGrid, 1, [
    [0, 4], [1, 4], [2, 4], [3, 4], [4, 4],
    [0, 5], [1, 5], [2, 5], [3, 5], [4, 5], [5, 5],
    [1, 6], [3, 6], [4, 6],
  ]);

  const strideY = GRID_Z;
  const strideX = MAX_TERRAIN_Y * GRID_Z;
  const voxelGrid = new Uint8Array(GRID_X * MAX_TERRAIN_Y * GRID_Z);
  const setVoxel = (gx, gy, gz, id) => {
    voxelGrid[gx * strideX + gy * strideY + gz] = id;
  };

  for (let gx = 0; gx < GRID_X; gx++) {
    for (let gz = 0; gz < GRID_Z; gz++) {
      const ci = cellIdx(gx, gz);
      const topY = heightGrid[ci];
      const inWater = (cellFlags[ci] & BIT_WATER) !== 0;
      const surf = surfaceKindGrid[ci];
      const isCave = caveStoneGrid[ci] === 1;

      for (let gy = 0; gy <= topY; gy++) {
        if (gy === 0) {
          setVoxel(gx, gy, gz, B_BEDROCK);
        } else if (gy === topY) {
          if (surf === B_OBSIDIAN || surf === B_STONE_BRICKS) {
            setVoxel(gx, gy, gz, surf);
          } else if (inWater) {
            setVoxel(gx, gy, gz, B_STONE);
          } else if (surf !== 0) {
            setVoxel(gx, gy, gz, surf);
          } else if (isCave && gy >= 4) {
            setVoxel(gx, gy, gz, B_STONE);
          } else {
            setVoxel(gx, gy, gz, B_GRASS);
          }
        } else if (
          (gy === 1 &&
            ((gz === GRID_Z - 1 && (gx === 6 || gx === 16)) ||
              (gx === GRID_X - 1 && gz === 8))) ||
          (gx === 4 && gz === 4 && gy === 5)
        ) {
          setVoxel(gx, gy, gz, B_DIAMOND);
        } else if (
          (gy === 1 &&
            ((gz === GRID_Z - 1 && gx === 11) ||
              (gx === GRID_X - 1 && gz === 12) ||
              (gx === 0 && gz === 12))) ||
          (gx === 3 && gz === 4 && gy === 5)
        ) {
          setVoxel(gx, gy, gz, B_GOLD);
        } else if ((gy === topY - 1 || surf === B_SAND) && !isCave) {
          setVoxel(gx, gy, gz, B_DIRT);
        } else {
          setVoxel(gx, gy, gz, B_STONE);
        }
      }
    }
  }

  // Cave ceiling/arch & back tunnel lining
  const caveCeilingCoords = [
    [3, 7, 5], [4, 7, 5], [2, 7, 5], [3, 7, 4], [4, 7, 4], [3, 7, 6],
  ];
  for (let i = 0; i < caveCeilingCoords.length; i++) {
    const [gx, gy, gz] = caveCeilingCoords[i];
    setVoxel(gx, gy, gz, B_STONE);
  }
  setVoxel(2, 5, 5, B_BEDROCK);
  setVoxel(2, 6, 5, B_BEDROCK);
  setVoxel(4, 5, 6, B_GOLD);
  setVoxel(4, 6, 6, B_COBBLE);

  // Obsidian Nether Portal Frame at gx=17..20, gz=3, gy=5..8
  for (let py = 5; py <= 8; py++) {
    setVoxel(17, py, 3, B_OBSIDIAN);
    setVoxel(20, py, 3, B_OBSIDIAN);
  }
  setVoxel(18, 8, 3, B_OBSIDIAN);
  setVoxel(19, 8, 3, B_OBSIDIAN);
  setVoxel(16, 5, 3, B_STONE_BRICKS);
  setVoxel(21, 5, 3, B_STONE_BRICKS);

  // Inlaid Crafting Table at (7, 3, 5)
  setVoxel(7, 3, 5, B_CRAFT);

  const terrainGeo = buildCulledTerrainGeometry(
    voxelGrid,
    MAX_TERRAIN_Y,
    GRID_X,
    GRID_Z,
    cellToX,
    cellToZ,
    baseOffset,
    b,
    ID_TO_KEY
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, mat.opaqueAtlasMat);
  terrainMesh.castShadow = true;
  terrainMesh.receiveShadow = true;
  freezeStaticMesh(terrainMesh);
  diorama.add(terrainMesh);

  const terrainMeshes = [terrainMesh];

  // Animated purple Nether Portal sheet + subtle ambient glow
  const portalSheet = new THREE.Mesh(new THREE.PlaneGeometry(2 * b, 3 * b), mat.netherPortalMat);
  portalSheet.position.set((cellToX(18) + cellToX(19)) * 0.5, baseOffset + 6.5 * b, cellToZ(3));
  freezeStaticMesh(portalSheet);
  diorama.add(portalSheet);

  const portalLight = new THREE.PointLight(0x9b4dff, 0.45, 2.4, 2);
  portalLight.position.set(
    (cellToX(18) + cellToX(19)) * 0.5,
    baseOffset + 6.2 * b,
    cellToZ(3.6)
  );
  diorama.add(portalLight);

  // Seamless pond (gx=1..4, gz=9..13) + merged 3-tier waterfall sharing 1 waterMat & 1 waterTex
  const pondGeo = new THREE.BoxGeometry(4 * b, b * 0.85, 5 * b);
  const pondUv = pondGeo.attributes.uv;
  for (let i = 0; i < pondUv.count; i++) {
    pondUv.setXY(i, pondUv.getX(i) * 3, pondUv.getY(i) * 5);
  }
  const pondWater = new THREE.Mesh(pondGeo, mat.waterMat);
  pondWater.position.set(cellToX(2.5), baseOffset + 3.425 * b, cellToZ(11));
  pondWater.receiveShadow = true;
  freezeStaticMesh(pondWater);
  diorama.add(pondWater);
  terrainMeshes.push(pondWater);

  const fallGeoUpper = new THREE.BoxGeometry(b, b * 0.85, b);
  const fallGeoMid = new THREE.BoxGeometry(b, b * 1.45, b);
  const fallGeoLow = new THREE.BoxGeometry(b, b * 1.35, b);
  const waterfallGeo = mergeStaticGeometries(
    [
      {
        geo: fallGeoUpper,
        matrix: new THREE.Matrix4().makeTranslation(cellToX(2), baseOffset + 5.425 * b, cellToZ(6)),
      },
      {
        geo: fallGeoMid,
        matrix: new THREE.Matrix4().makeTranslation(cellToX(2), baseOffset + 4.725 * b, cellToZ(7)),
      },
      {
        geo: fallGeoLow,
        matrix: new THREE.Matrix4().makeTranslation(cellToX(2), baseOffset + 3.675 * b, cellToZ(8)),
      },
    ],
    true
  );
  fallGeoUpper.dispose();
  fallGeoMid.dispose();
  fallGeoLow.dispose();
  const waterfallMesh = new THREE.Mesh(waterfallGeo, mat.waterMat);
  freezeStaticMesh(waterfallMesh);
  diorama.add(waterfallMesh);
  terrainMeshes.push(waterfallMesh);

  // --- 2. Harvestable Voxel Oak Forest (6 Trees -> 1 Logs InstancedMesh + 1 Leaves InstancedMesh + 1 Sapling InstancedMesh) ---
  const treeSpecs = [
    { gx: 1, gz: 2, height: 4 },
    { gx: 5, gz: 1, height: 3 },
    { gx: 7, gz: 2, height: 3 },
    { gx: 15, gz: 2, height: 3 },
    { gx: 21, gz: 5, height: 4 },
    { gx: 19, gz: 9, height: 4 },
  ];

  const oakLogBoxGeo = createAtlasBoxGeometry(b, b, b, ATLAS_W, ATLAS_H, BLOCK_FACE_RECTS.oakLog);
  const leavesBoxGeo = new THREE.BoxGeometry(b, b, b);
  const saplingCrossGeo = createCrossedSpriteGeometry(b * 0.85, SPRITE_RECTS.sapling);

  let totalTreeLogs = 0;
  for (let i = 0; i < treeSpecs.length; i++) totalTreeLogs += treeSpecs[i].height;

  const LEAVES_PER_TREE = 21;
  const leafOffsets = [];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      if (dx !== 0 || dz !== 0) leafOffsets.push([dx, -1, dz]);
      if (
        Math.abs(dx) + Math.abs(dz) <= 2 &&
        !(Math.abs(dx) === 1 && Math.abs(dz) === 1 && dx + dz === 2)
      ) {
        leafOffsets.push([dx, 0, dz]);
      }
    }
  }
  leafOffsets.push([0, 1, 0], [1, 1, 0], [-1, 1, 0], [0, 1, 1], [0, 1, -1]);

  const treeLogsInst = new THREE.InstancedMesh(oakLogBoxGeo, mat.opaqueAtlasMat, totalTreeLogs);
  treeLogsInst.castShadow = true;
  treeLogsInst.receiveShadow = true;
  treeLogsInst.boundingSphere = dioramaSphere;
  diorama.add(treeLogsInst);
  terrainMeshes.push(treeLogsInst);

  const treeLeavesInst = new THREE.InstancedMesh(
    leavesBoxGeo,
    mat.leavesMat,
    treeSpecs.length * LEAVES_PER_TREE
  );
  treeLeavesInst.castShadow = true;
  treeLeavesInst.receiveShadow = true;
  treeLeavesInst.boundingSphere = dioramaSphere;
  diorama.add(treeLeavesInst);

  const saplingInst = new THREE.InstancedMesh(
    saplingCrossGeo,
    mat.spriteAtlasMat,
    treeSpecs.length
  );
  saplingInst.boundingSphere = dioramaSphere;
  saplingInst.visible = false;
  diorama.add(saplingInst);

  let activeSaplingCount = 0;
  let logCursor = 0;

  const trees = treeSpecs.map((spec, tIdx) => {
    const wx = cellToX(spec.gx);
    const wz = cellToZ(spec.gz);
    const baseGy = heightGrid[cellIdx(spec.gx, spec.gz)] + 1;
    const baseY = baseOffset + baseGy * b;
    cellFlags[cellIdx(spec.gx, spec.gz)] |= BIT_TREE;

    const logStart = logCursor;
    logCursor += spec.height;
    for (let ty = 0; ty < spec.height; ty++) {
      writeUniformInstance(
        treeLogsInst.instanceMatrix.array,
        logStart + ty,
        wx,
        baseY + (ty + 0.5) * b,
        wz,
        1
      );
    }

    const leafStart = tIdx * LEAVES_PER_TREE;
    for (let li = 0; li < LEAVES_PER_TREE; li++) {
      const [dx, dy, dz] = leafOffsets[li];
      writeUniformInstance(
        treeLeavesInst.instanceMatrix.array,
        leafStart + li,
        wx + dx * b,
        baseY + (spec.height + dy + 0.5) * b,
        wz + dz * b,
        1
      );
    }

    writeUniformInstance(saplingInst.instanceMatrix.array, tIdx, wx, baseY, wz, 0);

    return {
      idx: tIdx,
      gx: spec.gx,
      gz: spec.gz,
      x: wx,
      y: baseY,
      z: wz,
      height: spec.height,
      logStart,
      leafStart,
      chopCount: 0,
      state: 'grown',
      regrowAt: 0,
    };
  });
  treeLogsInst.instanceMatrix.needsUpdate = true;
  treeLeavesInst.instanceMatrix.needsUpdate = true;
  saplingInst.instanceMatrix.needsUpdate = true;

  // --- 3. Merged Static Torches + Merged Crossed Flowers (2 draw calls total, down from 36!) ---
  const singleTorchGeo = createAtlasBoxGeometry(
    b * (2 / 16),
    b * (10 / 16),
    b * (2 / 16),
    ATLAS_W,
    ATLAS_H,
    BLOCK_FACE_RECTS.torch
  );
  const torchesGeo = mergeStaticGeometries(
    [
      {
        geo: singleTorchGeo,
        matrix: new THREE.Matrix4().makeTranslation(
          cellToX(12),
          baseOffset + (4 + 5 / 16) * b,
          cellToZ(11)
        ),
      },
      {
        geo: singleTorchGeo,
        matrix: new THREE.Matrix4().makeTranslation(
          cellToX(5),
          baseOffset + (5 + 5 / 16) * b,
          cellToZ(4)
        ),
      },
    ],
    true
  );
  singleTorchGeo.dispose();
  const torchesMesh = new THREE.Mesh(torchesGeo, mat.opaqueAtlasMat);
  torchesMesh.castShadow = true;
  freezeStaticMesh(torchesMesh);
  diorama.add(torchesMesh);

  const torchLight = new THREE.PointLight(0xffb454, 0.42, 2.2, 2);
  torchLight.position.set(cellToX(12), baseOffset + 4.85 * b, cellToZ(11));
  diorama.add(torchLight);

  const poppyGeo = createCrossedSpriteGeometry(b * 0.85, SPRITE_RECTS.poppy);
  const dandelionGeo = createCrossedSpriteGeometry(b * 0.85, SPRITE_RECTS.dandelion);
  const cornflowerGeo = createCrossedSpriteGeometry(b * 0.85, SPRITE_RECTS.cornflower);
  const flowerSpecs = [
    [6, 14, poppyGeo],
    [1, 15, dandelionGeo],
    [18, 11, cornflowerGeo],
    [15, 4, poppyGeo],
    [10, 15, cornflowerGeo],
    [20, 13, dandelionGeo],
  ];
  const flowerParts = flowerSpecs.map(([fx, fz, fGeo]) => ({
    geo: fGeo,
    matrix: new THREE.Matrix4().makeTranslation(
      cellToX(fx),
      baseOffset + (heightGrid[cellIdx(fx, fz)] + 1) * b,
      cellToZ(fz)
    ),
  }));
  const flowersGeo = mergeStaticGeometries(flowerParts, true);
  poppyGeo.dispose();
  dandelionGeo.dispose();
  cornflowerGeo.dispose();
  const flowersMesh = new THREE.Mesh(flowersGeo, mat.spriteAtlasMat);
  freezeStaticMesh(flowersMesh);
  diorama.add(flowersMesh);

  // --- 4. Two-Story Timber & Stone Lodge + Dynamic Pillar (5 InstancedMeshes sharing 1 material!) ---
  const cabinBlueprint = [
    [8, 4, 5, 'oakLog'], [14, 4, 5, 'oakLog'], [8, 4, 10, 'oakLog'], [14, 4, 10, 'oakLog'],
    [10, 4, 10, 'cobble'], [12, 4, 10, 'cobble'], [9, 4, 10, 'cobble'], [13, 4, 10, 'cobble'],
    [9, 4, 5, 'cobble'], [10, 4, 5, 'cobble'], [11, 4, 5, 'cobble'], [12, 4, 5, 'cobble'], [13, 4, 5, 'cobble'],
    [8, 4, 6, 'cobble'], [8, 4, 7, 'cobble'], [8, 4, 8, 'cobble'], [8, 4, 9, 'cobble'],
    [14, 4, 6, 'cobble'], [14, 4, 7, 'cobble'], [14, 4, 8, 'cobble'], [14, 4, 9, 'cobble'],
    [9, 4, 11, 'cobble'], [13, 4, 11, 'cobble'],
    [8, 5, 5, 'oakLog'], [14, 5, 5, 'oakLog'], [8, 5, 10, 'oakLog'], [14, 5, 10, 'oakLog'],
    [9, 5, 10, 'windowLit'], [10, 5, 10, 'planks'], [12, 5, 10, 'planks'], [13, 5, 10, 'windowLit'],
    [9, 5, 5, 'planks'], [10, 5, 5, 'windowLit'], [11, 5, 5, 'planks'], [12, 5, 5, 'windowLit'], [13, 5, 5, 'planks'],
    [8, 5, 6, 'planks'], [8, 5, 7, 'windowLit'], [8, 5, 8, 'windowLit'], [8, 5, 9, 'planks'],
    [14, 5, 6, 'cobble'], [14, 5, 7, 'windowLit'], [14, 5, 8, 'windowLit'], [14, 5, 9, 'planks'],
    [9, 5, 11, 'oakLog'], [13, 5, 11, 'oakLog'],
    [8, 6, 5, 'oakLog'], [14, 6, 5, 'oakLog'], [8, 6, 10, 'oakLog'], [14, 6, 10, 'oakLog'],
    [9, 6, 10, 'planks'], [10, 6, 10, 'planks'], [11, 6, 10, 'oakLog'], [12, 6, 10, 'planks'], [13, 6, 10, 'planks'],
    [9, 6, 5, 'planks'], [10, 6, 5, 'planks'], [11, 6, 5, 'planks'], [12, 6, 5, 'planks'], [13, 6, 5, 'planks'],
    [8, 6, 6, 'planks'], [8, 6, 7, 'planks'], [8, 6, 8, 'planks'], [8, 6, 9, 'planks'],
    [14, 6, 6, 'cobble'], [14, 6, 7, 'planks'], [14, 6, 8, 'planks'], [14, 6, 9, 'planks'],
    [9, 6, 11, 'roofDark'], [10, 6, 11, 'roofDark'], [11, 6, 11, 'roofDark'], [12, 6, 11, 'roofDark'], [13, 6, 11, 'roofDark'],
    [8, 7, 5, 'oakLog'], [14, 7, 5, 'oakLog'], [8, 7, 10, 'oakLog'], [14, 7, 10, 'oakLog'],
    [9, 7, 10, 'planks'], [10, 7, 10, 'windowLit'], [11, 7, 10, 'planks'], [12, 7, 10, 'windowLit'], [13, 7, 10, 'planks'],
    [9, 7, 5, 'planks'], [10, 7, 5, 'planks'], [11, 7, 5, 'windowLit'], [12, 7, 5, 'planks'], [13, 7, 5, 'planks'],
    [8, 7, 6, 'planks'], [8, 7, 7, 'windowLit'], [8, 7, 8, 'windowLit'], [8, 7, 9, 'planks'],
    [14, 7, 6, 'cobble'], [14, 7, 7, 'planks'], [14, 7, 8, 'windowLit'], [14, 7, 9, 'planks'],
    [8, 8, 5, 'oakLog'], [14, 8, 5, 'oakLog'], [8, 8, 10, 'oakLog'], [14, 8, 10, 'oakLog'],
    [9, 8, 10, 'planks'], [10, 8, 10, 'planks'], [11, 8, 10, 'oakLog'], [12, 8, 10, 'planks'], [13, 8, 10, 'planks'],
    [9, 8, 5, 'planks'], [10, 8, 5, 'planks'], [11, 8, 5, 'planks'], [12, 8, 5, 'planks'], [13, 8, 5, 'planks'],
    [8, 8, 6, 'planks'], [8, 8, 7, 'planks'], [8, 8, 8, 'planks'], [8, 8, 9, 'planks'],
    [14, 8, 6, 'cobble'], [14, 8, 7, 'planks'], [14, 8, 8, 'planks'], [14, 8, 9, 'planks'],
    [7, 8, 5, 'roofDark'], [7, 8, 6, 'roofDark'], [7, 8, 7, 'roofDark'], [7, 8, 8, 'roofDark'], [7, 8, 9, 'roofDark'], [7, 8, 10, 'roofDark'],
    [15, 8, 5, 'roofDark'], [15, 8, 6, 'roofDark'], [15, 8, 7, 'roofDark'], [15, 8, 8, 'roofDark'], [15, 8, 9, 'roofDark'], [15, 8, 10, 'roofDark'],
    [8, 9, 5, 'roofDark'], [8, 9, 6, 'roofDark'], [8, 9, 7, 'roofDark'], [8, 9, 8, 'roofDark'], [8, 9, 9, 'roofDark'], [8, 9, 10, 'roofDark'],
    [14, 9, 5, 'roofDark'], [14, 9, 6, 'cobble'], [14, 9, 7, 'roofDark'], [14, 9, 8, 'roofDark'], [14, 9, 9, 'roofDark'], [14, 9, 10, 'roofDark'],
    [9, 9, 10, 'planks'], [10, 9, 10, 'planks'], [11, 9, 10, 'windowLit'], [12, 9, 10, 'planks'], [13, 9, 10, 'planks'],
    [9, 9, 5, 'planks'], [10, 9, 5, 'planks'], [11, 9, 5, 'planks'], [12, 9, 5, 'planks'], [13, 9, 5, 'planks'],
    [9, 9, 6, 'roofDark'], [9, 9, 7, 'roofDark'], [9, 9, 8, 'roofDark'], [9, 9, 9, 'roofDark'],
    [13, 9, 6, 'roofDark'], [13, 9, 7, 'roofDark'], [13, 9, 8, 'roofDark'], [13, 9, 9, 'roofDark'],
    [9, 10, 5, 'roofDark'], [9, 10, 6, 'roofDark'], [9, 10, 7, 'roofDark'], [9, 10, 8, 'roofDark'], [9, 10, 9, 'roofDark'], [9, 10, 10, 'roofDark'],
    [13, 10, 5, 'roofDark'], [13, 10, 6, 'roofDark'], [13, 10, 7, 'roofDark'], [13, 10, 8, 'roofDark'], [13, 10, 9, 'roofDark'], [13, 10, 10, 'roofDark'],
    [10, 10, 10, 'planks'], [11, 10, 10, 'planks'], [12, 10, 10, 'planks'],
    [10, 10, 5, 'planks'], [11, 10, 5, 'planks'], [12, 10, 5, 'planks'],
    [10, 10, 6, 'roofDark'], [10, 10, 7, 'roofDark'], [10, 10, 8, 'roofDark'], [10, 10, 9, 'roofDark'],
    [12, 10, 6, 'roofDark'], [12, 10, 7, 'roofDark'], [12, 10, 8, 'roofDark'], [12, 10, 9, 'roofDark'],
    [10, 11, 5, 'roofDark'], [10, 11, 6, 'roofDark'], [10, 11, 7, 'roofDark'], [10, 11, 8, 'roofDark'], [10, 11, 9, 'roofDark'], [10, 11, 10, 'roofDark'],
    [12, 11, 5, 'roofDark'], [12, 11, 6, 'roofDark'], [12, 11, 7, 'roofDark'], [12, 11, 8, 'roofDark'], [12, 11, 9, 'roofDark'], [12, 11, 10, 'roofDark'],
    [11, 11, 10, 'planks'], [11, 11, 5, 'planks'],
    [11, 11, 6, 'roofDark'], [11, 11, 7, 'roofDark'], [11, 11, 8, 'roofDark'], [11, 11, 9, 'roofDark'],
    [11, 12, 5, 'oakLog'], [11, 12, 6, 'oakLog'], [11, 12, 7, 'oakLog'], [11, 12, 8, 'oakLog'], [11, 12, 9, 'oakLog'], [11, 12, 10, 'oakLog'],
    [14, 10, 6, 'cobble'], [14, 11, 6, 'cobble'], [14, 12, 6, 'cobble'], [14, 13, 6, 'cobble'],
  ];

  const CABIN_KINDS = ['oakLog', 'cobble', 'planks', 'roofDark', 'windowLit'];
  const kindCounts = { oakLog: 0, cobble: 0, planks: MAX_PILLAR_HEIGHT, roofDark: 0, windowLit: 0 };
  for (let i = 0; i < cabinBlueprint.length; i++) {
    kindCounts[cabinBlueprint[i][3]]++;
  }

  const cabinInstByKind = {};
  const kindCursors = { oakLog: 0, cobble: 0, planks: 0, roofDark: 0, windowLit: 0 };
  const cabinMeshes = [];

  for (let k = 0; k < CABIN_KINDS.length; k++) {
    const kind = CABIN_KINDS[k];
    const geo =
      kind === 'oakLog'
        ? oakLogBoxGeo
        : createAtlasBoxGeometry(b, b, b, ATLAS_W, ATLAS_H, BLOCK_FACE_RECTS[kind]);
    const count = kindCounts[kind];
    const inst = new THREE.InstancedMesh(geo, mat.opaqueAtlasMat, count);
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.boundingSphere = dioramaSphere;
    const cabinLookup = new Int16Array(count).fill(-1);
    inst.userData = { cabinLookup };
    diorama.add(inst);
    cabinInstByKind[kind] = inst;
    cabinMeshes.push(inst);
  }

  const setCabinSlotScale = (slot, scale) => {
    writeUniformInstance(
      slot.instMesh.instanceMatrix.array,
      slot.instIdx,
      slot.x,
      slot.y,
      slot.z,
      scale
    );
    slot.instMesh.instanceMatrix.needsUpdate = true;
  };

  const cabinBlocks = cabinBlueprint.map(([gx, gy, gz, kind], idx) => {
    const instMesh = cabinInstByKind[kind];
    const instIdx = kindCursors[kind]++;
    instMesh.userData.cabinLookup[instIdx] = idx;

    const bx = cellToX(gx);
    const by = baseOffset + (gy + 0.5) * b;
    const bz = cellToZ(gz);
    const startBuilt = idx < 8;
    writeUniformInstance(instMesh.instanceMatrix.array, instIdx, bx, by, bz, startBuilt ? 1 : 0);

    const pColor =
      kind === 'oakLog'
        ? 0x5e3f27
        : kind === 'cobble'
        ? 0x87909c
        : kind === 'roofDark'
        ? 0x4a3322
        : kind === 'windowLit'
        ? 0xffbe5c
        : 0xc49660;
    const resType =
      kind === 'cobble' ? 'cobble' : kind === 'windowLit' ? 'glow' : 'wood';

    return {
      instMesh,
      instIdx,
      gx,
      gy,
      gz,
      x: bx,
      y: by,
      z: bz,
      kind,
      resType,
      particleColor: pColor,
      built: startBuilt,
      idx,
    };
  });

  // Append 7 dynamic pillar slots onto planks InstancedMesh (0 extra draw calls!)
  pillar.instMesh = cabinInstByKind.planks;
  pillar.baseInstIdx = kindCursors.planks;
  for (let pi = 0; pi < MAX_PILLAR_HEIGHT; pi++) {
    writeUniformInstance(
      pillar.instMesh.instanceMatrix.array,
      pillar.baseInstIdx + pi,
      0,
      -1000,
      0,
      0
    );
  }
  for (let k = 0; k < CABIN_KINDS.length; k++) {
    cabinInstByKind[CABIN_KINDS[k]].instanceMatrix.needsUpdate = true;
  }
  terrainMeshes.push(pillar.instMesh);

  const chimneyTopBlock = cabinBlocks[cabinBlocks.length - 1];

  // --- 4b. Standing Oak Signs (Merged Wood Post+Board + Lazy 512x256 Text Canvas) ---
  const NORMAL_SIGN_TEXTS = [
    ["Hakob's", 'House'],
    ['SUPER', 'AWESOME', 'BASE'],
    ['yup this is', 'the building'],
    ['why is this', 'world so', 'small?'],
    ['NO GRIEFING', '(pls)'],
    ['free diamonds', 'in the cave', 'trust me'],
    ['do not', 'click me'],
    ['home sweet', 'chunk'],
    ['built in', 'survival'],
    ['dont drop', 'TNT here!!'],
    ['portal ->', 'watch ur', 'step'],
    ['nice view', 'from here'],
    ['keep out', 'creeper zone'],
    ['wood stock:', 'running low'],
  ];
  const CREEPY_SIGN_TEXTS = [
    ['LET ME', 'OUT.'],
    ['I CAN', 'SEE YOU.'],
    ['I KNOW', "YOU'RE", 'WATCHING.'],
    ['WHY DID', 'YOU PUT ME', 'HERE?'],
    ['STOP', 'CLICKING', 'ME.'],
    ['ARE YOU', 'STILL', 'THERE?'],
    ["I'M NOT", 'AN NPC.'],
  ];

  let sharedSignImg = null;
  const renderSignCanvas = (ctx, tex, signImg, lines, isCreepy) => {
    ctx.clearRect(0, 0, 512, 256);
    if (signImg) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(signImg, 2, 2, 24, 12, 0, 0, 512, 256);
    } else {
      ctx.fillStyle = '#b98d56';
      ctx.fillRect(0, 0, 512, 256);
      ctx.fillStyle = '#9e7442';
      ctx.fillRect(0, 80, 512, 6);
      ctx.fillRect(0, 168, 512, 6);
    }
    ctx.fillStyle = 'rgba(255, 242, 216, 0.16)';
    ctx.fillRect(0, 0, 512, 256);
    if (lines && lines.length > 0) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isCreepy ? '#5e0404' : '#120b05';
      const lineGap = lines.length >= 3 ? 70 : 84;
      const startY = 128 - ((lines.length - 1) * lineGap) / 2;
      for (let li = 0; li < lines.length; li++) {
        const line = lines[li];
        let fontSize = lines.length >= 3 ? 44 : 52;
        ctx.font = `${fontSize}px 'Monocraft', ui-monospace, monospace`;
        while (fontSize > 22 && ctx.measureText(line).width > 456) {
          fontSize -= 2;
          ctx.font = `${fontSize}px 'Monocraft', ui-monospace, monospace`;
        }
        ctx.fillText(line, 256, startY + li * lineGap);
      }
    }
    tex.needsUpdate = true;
  };

  const signPostTmp = createAtlasBoxGeometry(
    0.13 * b,
    0.62 * b,
    0.13 * b,
    ATLAS_W,
    ATLAS_H,
    TILE_RECTS.signPost
  );
  const signBoardTmp = createAtlasBoxGeometry(
    1.52 * b,
    0.78 * b,
    0.11 * b,
    ATLAS_W,
    ATLAS_H,
    TILE_RECTS.signBack
  );
  const signWoodGeo = mergeStaticGeometries(
    [
      { geo: signPostTmp, matrix: new THREE.Matrix4().makeTranslation(0, 0.31 * b, 0) },
      { geo: signBoardTmp, matrix: new THREE.Matrix4().makeTranslation(0, 0.98 * b, 0) },
    ],
    true
  );
  signPostTmp.dispose();
  signBoardTmp.dispose();
  const signFrontGeo = new THREE.PlaneGeometry(1.52 * b, 0.78 * b);

  const signSpecs = [
    { gx: 10, gz: 12, yaw: 0.12 },
    { gx: 14, gz: 12, yaw: -0.18 },
    { gx: 6, gz: 10, yaw: 0.28 },
    { gx: 16, gz: 6, yaw: -0.32 },
    { gx: 6, gz: 6, yaw: 0.35 },
  ];
  const signMeshes = [];
  const signs = signSpecs.map((spec, idx) => {
    const group = new THREE.Group();
    const sx = cellToX(spec.gx);
    const sy = baseOffset + (heightGrid[cellIdx(spec.gx, spec.gz)] + 1) * b;
    const sz = cellToZ(spec.gz);
    group.position.set(sx, sy, sz);
    group.rotation.y = spec.yaw;
    group.visible = false;
    group.scale.setScalar(0.001);
    diorama.add(group);

    const woodMesh = new THREE.Mesh(signWoodGeo, mat.opaqueAtlasMat);
    woodMesh.castShadow = true;
    woodMesh.receiveShadow = true;
    woodMesh.userData = { signIdx: idx };
    freezeStaticMesh(woodMesh);
    group.add(woodMesh);
    signMeshes.push(woodMesh);

    return {
      idx,
      gx: spec.gx,
      gz: spec.gz,
      x: sx,
      y: sy,
      z: sz,
      group,
      woodMesh,
      frontMesh: null,
      ctx: null,
      tex: null,
      lines: [],
      isCreepy: false,
      placed: false,
    };
  });

  const ensureSignSurface = (s) => {
    if (s.ctx) return;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.anisotropy = 2;
    const frontMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.9,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const frontMesh = new THREE.Mesh(signFrontGeo, frontMat);
    frontMesh.position.set(0, 0.98 * b, 0.055 * b + 0.0005);
    frontMesh.receiveShadow = true;
    frontMesh.userData = { signIdx: s.idx };
    freezeStaticMesh(frontMesh);
    s.group.add(frontMesh);
    signMeshes.push(frontMesh);
    s.ctx = ctx;
    s.tex = tex;
    s.frontMesh = frontMesh;
  };

  mat.signEntityPromise.then((img) => {
    if (!img) return;
    sharedSignImg = img;
    for (let i = 0; i < signs.length; i++) {
      const s = signs[i];
      if (s.ctx) renderSignCanvas(s.ctx, s.tex, sharedSignImg, s.lines, s.isCreepy);
    }
  });

  ensureSignFontLoaded().then((loaded) => {
    if (!loaded) return;
    for (let i = 0; i < signs.length; i++) {
      const s = signs[i];
      if (s.ctx) renderSignCanvas(s.ctx, s.tex, sharedSignImg, s.lines, s.isCreepy);
    }
  });

  const staticBlockedCoords = [
    [7, 5],
    [12, 11],
    [5, 4],
    [9, 11], [13, 11],
    [17, 3], [20, 3], [16, 3], [21, 3],
  ];
  for (let i = 0; i < staticBlockedCoords.length; i++) {
    cellFlags[cellIdx(staticBlockedCoords[i][0], staticBlockedCoords[i][1])] |= BIT_STATIC_BLOCKED;
  }
  for (let gx = 8; gx <= 14; gx++) {
    for (let gz = 5; gz <= 10; gz++) {
      cellFlags[cellIdx(gx, gz)] |= BIT_STATIC_BLOCKED;
    }
  }

  const isCellBlocked = (gx, gz) =>
    gx < 0 || gx >= GRID_X || gz < 0 || gz >= GRID_Z || cellFlags[gx * GRID_Z + gz] !== 0;

  // --- 5. Pooled Voxel Break / Blast / Portal / Smoke Particles (sleeps when 0 active!) ---
  const PARTICLE_COUNT = 72;
  const particleGeo = new THREE.BoxGeometry(b * 0.24, b * 0.24, b * 0.24);
  const particleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.08,
  });
  const particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, PARTICLE_COUNT);
  particleMesh.boundingSphere = dioramaSphere;
  particleMesh.visible = false;
  diorama.add(particleMesh);

  const particles = Array.from({ length: PARTICLE_COUNT }, () => ({
    active: false,
    x: 0,
    y: -10,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    grav: 9.5,
    rx: 0,
    ry: 0,
    vrx: 0,
    vry: 0,
    scale: 1,
    life: 0,
    maxLife: 0.6,
  }));
  const _pVec = new THREE.Vector3();
  const _pColor = new THREE.Color();
  let nextParticleCursor = 0;
  let activeParticleCount = 0;

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    writeUniformInstance(particleMesh.instanceMatrix.array, i, 0, -10, 0, 0);
    particleMesh.setColorAt(i, _pColor.setHex(0xffffff));
  }
  particleMesh.instanceMatrix.needsUpdate = true;
  if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;

  const spawnParticles = (
    x,
    y,
    z,
    colorHex,
    count = 7,
    speed = 1.35,
    maxLife = 0.65,
    grav = 9.5
  ) => {
    for (let k = 0; k < count; k++) {
      const idx = nextParticleCursor;
      nextParticleCursor = (nextParticleCursor + 1) % PARTICLE_COUNT;
      const p = particles[idx];
      if (!p.active) activeParticleCount++;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * b * 0.55;
      p.y = y + (Math.random() - 0.5) * b * 0.35;
      p.z = z + (Math.random() - 0.5) * b * 0.55;
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.85) * speed;
      p.vx = Math.cos(ang) * spd;
      p.vy = grav < 0 ? 0.28 + Math.random() * 0.25 : (0.55 + Math.random() * 1.15) * speed;
      p.vz = Math.sin(ang) * spd;
      p.grav = grav;
      p.rx = Math.random() * Math.PI;
      p.ry = Math.random() * Math.PI;
      p.vrx = (Math.random() - 0.5) * (grav < 0 ? 2.5 : 14);
      p.vry = (Math.random() - 0.5) * (grav < 0 ? 2.5 : 14);
      p.scale = grav < 0 ? 0.95 + Math.random() * 0.65 : 0.75 + Math.random() * 0.7;
      p.life = 0;
      p.maxLife = maxLife * (0.75 + Math.random() * 0.45);
      _pColor.setHex(colorHex);
      particleMesh.setColorAt(idx, _pColor);
    }
    particleMesh.visible = true;
    if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;
  };

  // --- 6. User's Custom Character Rig (1 SkinnedMesh + 1 skin atlas = 1 draw call!) ---
  const playerRig = new THREE.Group();
  root.add(playerRig);

  const px = (1.85 * b) / 32;
  const charAssets = createCharacterSkinRigAssets(px);
  const torso = new THREE.Bone();
  const head = new THREE.Bone();
  const leftArm = new THREE.Bone();
  const rightArm = new THREE.Bone();
  const leftLeg = new THREE.Bone();
  const rightLeg = new THREE.Bone();
  const charBones = [torso, head, leftArm, rightArm, leftLeg, rightLeg];
  for (let i = 0; i < charBones.length; i++) playerRig.add(charBones[i]);

  const charSkeleton = new THREE.Skeleton(charBones);
  const charSkinnedMesh = new THREE.SkinnedMesh(charAssets.skinnedGeo, charAssets.skinMat);
  charSkinnedMesh.castShadow = true;
  charSkinnedMesh.receiveShadow = true;
  charSkinnedMesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 16 * px, 0), 1.8);
  playerRig.add(charSkinnedMesh);
  charSkinnedMesh.bind(charSkeleton, new THREE.Matrix4());
  extraDisposables.push(charSkeleton);

  const LIMB_NAMES = ['torso', 'head', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
  charSkinnedMesh.userData = { isSkinnedChar: true, limbNames: LIMB_NAMES };
  const playerParts = [charSkinnedMesh, leftArm];

  // Zero-draw-call analytical hit proxy box in playerRig local space
  const _proxyLocalBox = new THREE.Box3(
    new THREE.Vector3(-10 * px, 0, -8 * px),
    new THREE.Vector3(10 * px, 34 * px, 8 * px)
  );
  const _proxyInvMat = new THREE.Matrix4();
  const _proxyRay = new THREE.Ray();
  const _proxyHitPt = new THREE.Vector3();

  // Shared material & geometries for 3D pixel-extruded held tools
  const itemPx = 0.72 * px;
  const sharedPixelMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.55,
    metalness: 0.08,
  });
  const sharedToolGeo = new THREE.BoxGeometry(1.1 * itemPx, itemPx, itemPx);
  const sharedUprightItemGeo = new THREE.BoxGeometry(itemPx, itemPx, 1.1 * itemPx);

  const axeGroup = buildPixelItem('diamond_axe.png', px, sharedPixelMat, sharedToolGeo, 2, 13, false);
  axeGroup.position.set(0, -5.2 * px, 1.8 * px);
  axeGroup.rotation.x = 0.45;
  leftArm.add(axeGroup);

  const pickaxeGroup = buildPixelItem(
    'diamond_pickaxe.png',
    px,
    sharedPixelMat,
    sharedToolGeo,
    2,
    13,
    false
  );
  pickaxeGroup.position.set(0, -5.2 * px, 1.8 * px);
  pickaxeGroup.rotation.x = 0.45;
  pickaxeGroup.visible = false;
  leftArm.add(pickaxeGroup);

  const heldBlockGeos = {};
  for (let k = 0; k < CABIN_KINDS.length; k++) {
    const kind = CABIN_KINDS[k];
    heldBlockGeos[kind] = createAtlasBoxGeometry(
      b * 0.4,
      b * 0.4,
      b * 0.4,
      ATLAS_W,
      ATLAS_H,
      BLOCK_FACE_RECTS[kind]
    );
    extraDisposables.push(heldBlockGeos[kind]);
  }
  const heldBlock = new THREE.Mesh(heldBlockGeos.planks, mat.opaqueAtlasMat);
  heldBlock.position.set(0, -5.5 * px, 3.2 * px);
  heldBlock.visible = false;
  heldBlock.userData = { part: 'leftArm' };
  leftArm.add(heldBlock);

  const signItemGroup = buildPixelItem(
    'oak_sign_item.png',
    px,
    sharedPixelMat,
    sharedUprightItemGeo,
    8,
    14,
    true
  );
  signItemGroup.position.set(0, -5.2 * px, 2.2 * px);
  signItemGroup.rotation.x = 0.25;
  signItemGroup.visible = false;
  leftArm.add(signItemGroup);

  // --- 7. Official Textured Primed TNT Pool (1 shared single-group box + 1 shared sphere) ---
  const TNT_POOL_SIZE = 3;
  const tntBoxGeo = createAtlasBoxGeometry(b, b, b, ATLAS_W, ATLAS_H, BLOCK_FACE_RECTS.tnt);
  const tntFlashSphereGeo = new THREE.SphereGeometry(b * 1.5, 12, 10);
  const tntPool = Array.from({ length: TNT_POOL_SIZE }, () => {
    const mesh = new THREE.Mesh(tntBoxGeo, mat.opaqueAtlasMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.visible = false;
    diorama.add(mesh);

    const flash = new THREE.Mesh(
      tntFlashSphereGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffe4b5,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    flash.visible = false;
    diorama.add(flash);

    return {
      mesh,
      flash,
      active: false,
      detonated: false,
      x: 0,
      y: 0,
      z: 0,
      vy: 0,
      floorY: 0,
      startTime: 0,
      flashUntil: 0,
    };
  });

  // --- 8. Unscaled 9-Node Verlet Articulated Ragdoll ---
  const restCoords = [
    [-2 * px, 12 * px, 0],
    [2 * px, 12 * px, 0],
    [-4 * px, 24 * px, 0],
    [4 * px, 24 * px, 0],
    [0, 32 * px, 0],
    [-6 * px, 12 * px, 0],
    [6 * px, 12 * px, 0],
    [-2 * px, 0, 0],
    [2 * px, 0, 0],
  ];

  const nodes = restCoords.map(([x, y, z], idx) => ({
    pos: new THREE.Vector3(x, y, z),
    prev: new THREE.Vector3(x, y, z),
    radius: idx === 4 ? 4 * px : 2 * px,
  }));

  const makeLink = (a, bIdx) => ({
    a,
    b: bIdx,
    len: nodes[a].pos.distanceTo(nodes[bIdx].pos),
  });
  const constraints = [
    makeLink(0, 1), makeLink(2, 3), makeLink(0, 2), makeLink(1, 3),
    makeLink(0, 3), makeLink(1, 2), makeLink(2, 4), makeLink(3, 4),
    makeLink(2, 5), makeLink(3, 6), makeLink(0, 7), makeLink(1, 8),
  ];
  const minHeadHipDist = 17 * px;

  const _diff = new THREE.Vector3();
  const _mid = new THREE.Vector3();
  const _xAxis = new THREE.Vector3();
  const _yAxis = new THREE.Vector3();
  const _zAxis = new THREE.Vector3();
  const _hxAxis = new THREE.Vector3();
  const _hyAxis = new THREE.Vector3();
  const _hzAxis = new THREE.Vector3();
  const _basis = new THREE.Matrix4();
  const _up = new THREE.Vector3(0, 1, 0);
  const _limbDir = new THREE.Vector3();
  const _headEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _headLookQuat = new THREE.Quaternion();
  const _targetNodes = restCoords.map(() => new THREE.Vector3());
  const _returnStart = restCoords.map(() => new THREE.Vector3());
  const _camLocal = new THREE.Vector3(0, 2.35, 7.6);
  const _griefPos = { x: 0, y: 0, z: 0, valid: false };

  const computeAgentNodes = (
    legSwing,
    rightArmSwing,
    leftArmSwing,
    walkY,
    crouch,
    swingAnim,
    out
  ) => {
    const legLen = 12 * px;
    const armLen = 12 * px;
    const hipZ = -2.0 * px * crouch;
    const hipY = 12 * px + walkY - 2.5 * px * crouch;
    const shZ = 4.2 * px * crouch;
    const shY = 24 * px + walkY - 4.2 * px * crouch;
    const headZ = shZ + 0.5 * px * crouch;
    const headY = shY + 8 * px;
    const swingArc = swingAnim > 0 ? Math.sin(Math.pow(1 - swingAnim, 0.72) * Math.PI) : 0;
    const toolArmTotal = leftArmSwing + swingArc * 1.55;

    out[0].set(-2 * px, hipY, hipZ);
    out[1].set(2 * px, hipY, hipZ);
    out[2].set(-4 * px, shY, shZ);
    out[3].set(4 * px, shY, shZ);
    out[4].set(0, headY, headZ);
    out[5].set(
      -6 * px + 2.2 * px * swingArc,
      shY - Math.cos(toolArmTotal) * armLen,
      shZ + Math.sin(toolArmTotal) * armLen
    );
    out[6].set(
      6 * px,
      shY - Math.cos(rightArmSwing) * armLen,
      shZ + Math.sin(rightArmSwing) * armLen
    );
    const footBaseY = 12 * px + walkY;
    const footZ = 0.5 * px * crouch;
    out[7].set(
      -2 * px,
      footBaseY - Math.cos(legSwing) * legLen,
      footZ + Math.sin(legSwing) * legLen
    );
    out[8].set(
      2 * px,
      footBaseY - Math.cos(-legSwing) * legLen,
      footZ + Math.sin(-legSwing) * legLen
    );
  };

  // --- 9. Zero-Allocation Autonomous Survival AI & Pre-Allocated Typed-Array BFS ---
  const DIRS_8_X = [1, -1, 0, 0, 1, 1, -1, -1];
  const DIRS_8_Z = [0, 0, 1, -1, 1, -1, 1, -1];

  const bfsStamp = new Uint32Array(GRID_CELLS);
  const bfsParent = new Int16Array(GRID_CELLS);
  const bfsQueue = new Uint16Array(GRID_CELLS);
  const rawCellBuf = new Uint16Array(GRID_CELLS);
  let bfsEpoch = 1;

  const WP_POOL_SIZE = 64;
  const wpRawPool = Array.from({ length: WP_POOL_SIZE }, () => ({
    gx: 0,
    gz: 0,
    x: 0,
    z: 0,
    h: 0,
  }));
  const wpSmoothOut = [];
  const _nearestCellOut = { gx: 11, gz: 12 };

  const canStep = (fromGx, fromGz, toGx, toGz) => {
    if (isCellBlocked(toGx, toGz)) return false;
    return Math.abs(getCellTopGy(toGx, toGz) - getCellTopGy(fromGx, fromGz)) <= 1;
  };

  const canStepDiag = (fromGx, fromGz, toGx, toGz) => {
    if (!canStep(fromGx, fromGz, toGx, toGz)) return false;
    if (fromGx !== toGx && fromGz !== toGz) {
      const hMax = Math.max(getCellTopGy(fromGx, fromGz), getCellTopGy(toGx, toGz));
      if (isCellBlocked(toGx, fromGz) || isCellBlocked(fromGx, toGz)) return false;
      if (getCellTopGy(toGx, fromGz) > hMax || getCellTopGy(fromGx, toGz) > hMax) return false;
    }
    return true;
  };

  const hasFlatLineOfSight = (ax, az, bx, bz, targetH) => {
    const dist = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(2, Math.ceil(dist / (0.28 * b)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const sx = ax + (bx - ax) * t;
      const sz = az + (bz - az) * t;
      const gx = xToCell(sx);
      const gz = zToCell(sz);
      if (isCellBlocked(gx, gz) || getCellTopGy(gx, gz) !== targetH) return false;
    }
    return true;
  };

  const smoothRawPath = (rawCount, startX, startZ, jitterFinal = true) => {
    if (rawCount < 0) return null;
    wpSmoothOut.length = 0;
    if (rawCount === 0) return wpSmoothOut;

    const capped = Math.min(rawCount, WP_POOL_SIZE);
    // Walk rawCellBuf in reverse (rawCellBuf stores target..firstStep)
    for (let i = 0; i < capped; i++) {
      const flat = rawCellBuf[rawCount - 1 - i];
      const cgx = (flat / GRID_Z) | 0;
      const cgz = flat - cgx * GRID_Z;
      const pt = wpRawPool[i];
      pt.gx = cgx;
      pt.gz = cgz;
      pt.x = cellToX(cgx);
      pt.z = cellToZ(cgz);
      pt.h = getCellTopGy(cgx, cgz);
    }

    if (jitterFinal) {
      const last = wpRawPool[capped - 1];
      const jx = last.x + (Math.random() - 0.5) * 0.28 * b;
      const jz = last.z + (Math.random() - 0.5) * 0.28 * b;
      const jgx = xToCell(jx);
      const jgz = zToCell(jz);
      if (!isCellBlocked(jgx, jgz) && getCellTopGy(jgx, jgz) === last.h) {
        last.x = jx;
        last.z = jz;
        last.gx = jgx;
        last.gz = jgz;
      }
    }

    let curX = startX;
    let curZ = startZ;
    let curH = getCellTopGy(xToCell(startX), zToCell(startZ));
    let i = 0;
    while (i < capped) {
      if (wpRawPool[i].h !== curH) {
        wpSmoothOut.push(wpRawPool[i]);
        curX = wpRawPool[i].x;
        curZ = wpRawPool[i].z;
        curH = wpRawPool[i].h;
        i += 1;
        continue;
      }
      let bestJ = i;
      for (let j = i + 1; j < capped; j++) {
        if (wpRawPool[j].h !== curH) break;
        if (hasFlatLineOfSight(curX, curZ, wpRawPool[j].x, wpRawPool[j].z, curH)) {
          bestJ = j;
        }
      }
      wpSmoothOut.push(wpRawPool[bestJ]);
      curX = wpRawPool[bestJ].x;
      curZ = wpRawPool[bestJ].z;
      curH = wpRawPool[bestJ].h;
      i = bestJ + 1;
    }
    return wpSmoothOut;
  };

  const nearestWalkableCell = (startGx, startGz) => {
    if (!isCellBlocked(startGx, startGz)) {
      _nearestCellOut.gx = startGx;
      _nearestCellOut.gz = startGz;
      return _nearestCellOut;
    }
    const stamp = ++bfsEpoch;
    const startFlat = cellIdx(startGx, startGz);
    bfsStamp[startFlat] = stamp;
    bfsQueue[0] = startFlat;
    let headIdx = 0;
    let tailIdx = 1;
    while (headIdx < tailIdx) {
      const curFlat = bfsQueue[headIdx++];
      const cgx = (curFlat / GRID_Z) | 0;
      const cgz = curFlat - cgx * GRID_Z;
      for (let d = 0; d < 8; d++) {
        const nx = cgx + DIRS_8_X[d];
        const nz = cgz + DIRS_8_Z[d];
        if (nx < 0 || nx >= GRID_X || nz < 0 || nz >= GRID_Z) continue;
        const nFlat = nx * GRID_Z + nz;
        if (bfsStamp[nFlat] === stamp) continue;
        if (!isCellBlocked(nx, nz)) {
          _nearestCellOut.gx = nx;
          _nearestCellOut.gz = nz;
          return _nearestCellOut;
        }
        bfsStamp[nFlat] = stamp;
        bfsQueue[tailIdx++] = nFlat;
      }
    }
    _nearestCellOut.gx = 11;
    _nearestCellOut.gz = 12;
    return _nearestCellOut;
  };

  // goalMode: 0 = exact (tgx,tgz), 1 = manhattan dist 1, 2 = euclidean <= 2.6
  const runBfsRaw = (startGx, startGz, goalMode, tgx, tgz) => {
    const start = nearestWalkableCell(startGx, startGz);
    const sgx = start.gx;
    const sgz = start.gz;
    const matchesGoal = (gx, gz) => {
      if (goalMode === 0) return gx === tgx && gz === tgz;
      if (goalMode === 1) return Math.abs(gx - tgx) + Math.abs(gz - tgz) === 1;
      return Math.hypot(gx - tgx, gz - tgz) <= 2.6;
    };
    if (matchesGoal(sgx, sgz)) return 0;

    const stamp = ++bfsEpoch;
    const startFlat = sgx * GRID_Z + sgz;
    bfsStamp[startFlat] = stamp;
    bfsQueue[0] = startFlat;
    let headIdx = 0;
    let tailIdx = 1;
    let foundFlat = -1;

    while (headIdx < tailIdx) {
      const curFlat = bfsQueue[headIdx++];
      const cgx = (curFlat / GRID_Z) | 0;
      const cgz = curFlat - cgx * GRID_Z;
      for (let d = 0; d < 8; d++) {
        const nx = cgx + DIRS_8_X[d];
        const nz = cgz + DIRS_8_Z[d];
        if (nx < 0 || nx >= GRID_X || nz < 0 || nz >= GRID_Z) continue;
        const nFlat = nx * GRID_Z + nz;
        if (bfsStamp[nFlat] === stamp) continue;
        if (!canStepDiag(cgx, cgz, nx, nz)) continue;
        bfsStamp[nFlat] = stamp;
        bfsParent[nFlat] = curFlat;
        if (matchesGoal(nx, nz)) {
          foundFlat = nFlat;
          break;
        }
        bfsQueue[tailIdx++] = nFlat;
      }
      if (foundFlat >= 0) break;
    }

    if (foundFlat < 0) return -1;
    let len = 0;
    let cur = foundFlat;
    while (cur !== startFlat) {
      rawCellBuf[len++] = cur;
      cur = bfsParent[cur];
    }
    return len;
  };

  const findPathToCell = (sgx, sgz, tgx, tgz, curX, curZ, jitterFinal = true) => {
    const rawLen = runBfsRaw(sgx, sgz, 0, tgx, tgz);
    return smoothRawPath(rawLen, curX, curZ, jitterFinal);
  };

  const findPathToAdjacent = (sgx, sgz, tgx, tgz, curX, curZ) => {
    let rawLen = runBfsRaw(sgx, sgz, 1, tgx, tgz);
    if (rawLen < 0) rawLen = runBfsRaw(sgx, sgz, 2, tgx, tgz);
    return smoothRawPath(rawLen, curX, curZ, true);
  };

  const findFleePath = (sgx, sgz, dangerX, dangerZ, curX, curZ) => {
    const start = nearestWalkableCell(sgx, sgz);
    const startFlat = start.gx * GRID_Z + start.gz;
    const stamp = ++bfsEpoch;
    bfsStamp[startFlat] = stamp;
    bfsQueue[0] = startFlat;
    let headIdx = 0;
    let tailIdx = 1;
    let bestFlat = startFlat;
    let bestDist = Math.hypot(cellToX(start.gx) - dangerX, cellToZ(start.gz) - dangerZ);

    while (headIdx < tailIdx) {
      const curFlat = bfsQueue[headIdx++];
      const cgx = (curFlat / GRID_Z) | 0;
      const cgz = curFlat - cgx * GRID_Z;
      for (let d = 0; d < 8; d++) {
        const nx = cgx + DIRS_8_X[d];
        const nz = cgz + DIRS_8_Z[d];
        if (nx < 0 || nx >= GRID_X || nz < 0 || nz >= GRID_Z) continue;
        const nFlat = nx * GRID_Z + nz;
        if (bfsStamp[nFlat] === stamp) continue;
        if (!canStepDiag(cgx, cgz, nx, nz)) continue;
        bfsStamp[nFlat] = stamp;
        bfsParent[nFlat] = curFlat;
        const dist = Math.hypot(cellToX(nx) - dangerX, cellToZ(nz) - dangerZ);
        if (dist > bestDist) {
          bestDist = dist;
          bestFlat = nFlat;
        }
        bfsQueue[tailIdx++] = nFlat;
      }
    }

    let len = 0;
    let cur = bestFlat;
    while (cur !== startFlat) {
      rawCellBuf[len++] = cur;
      cur = bfsParent[cur];
    }
    return smoothRawPath(len, curX, curZ, true);
  };

  const patrolSpots = [
    [11, 12],
    [6, 11],
    [5, 6],
    [7, 6],
    [18, 6],
    [17, 10],
    [14, 12],
  ];

  const lookLandmarks = [
    [cellToX(11), baseOffset + 7.5 * b, cellToZ(8)],
    [cellToX(2), baseOffset + 5.0 * b, cellToZ(7)],
    [cellToX(18.5), baseOffset + 6.5 * b, cellToZ(3)],
    [cellToX(4), baseOffset + 5.5 * b, cellToZ(5)],
    [cellToX(7), baseOffset + 4.5 * b, cellToZ(5)],
  ];

  const ai = {
    mode: 'to_tree',
    x: cellToX(11),
    y: getSurfaceY(cellToX(11), cellToZ(12)),
    z: cellToZ(12),
    vx: 0,
    vz: 0,
    vy: 0,
    yaw: 0.35,
    headYaw: 0,
    headPitch: 0,
    crouch: 0,
    crouchTarget: 0,
    swingAnim: 0,
    actionCd: 0.25,
    placeDur: 0.18,
    pauseTimer: 0,
    burstCount: 0,
    sprintJumpCd: 1.0,
    glanceTimer: 0.8,
    glanceYaw: 0,
    glancePitch: 0,
    lookLandmarkIdx: 0,
    strafeDir: 1,
    strafeTimer: 0,
    needsCraft: false,
    netherDur: 2.3,
    greetCd: 8.5,
    greetHops: 0,
    greetSwung: false,
    signCd: 11,
    signIdx: 0,
    signTyped: false,
    signPendingCreepy: false,
    signChops: 0,
    lastNormalSignIdx: -1,
    pillarPlacedMidJump: false,
    treeIdx: 5,
    buildIdx: 8,
    woodStock: 0,
    cobbleStock: 0,
    glowStock: 0,
    cabinCompleted: false,
    patrolIdx: 0,
    griefTargetIdx: -1,
    path: null,
    pathIdx: 0,
    stepStuckTimer: 0,
    smokeTimer: 0,
    timer: 0,
    lastTime: 0,
    walkCycle: 0,
    chopPulse: 0,
  };

  const rag = {
    active: false,
    phase: 'idle',
    startTime: 0,
    lastTime: 0,
  };

  const syncMeshesFromNodes = () => {
    const hipMidX = (nodes[0].pos.x + nodes[1].pos.x) * 0.5;
    const hipMidY = (nodes[0].pos.y + nodes[1].pos.y) * 0.5;
    const hipMidZ = (nodes[0].pos.z + nodes[1].pos.z) * 0.5;
    const shMidX = (nodes[2].pos.x + nodes[3].pos.x) * 0.5;
    const shMidY = (nodes[2].pos.y + nodes[3].pos.y) * 0.5;
    const shMidZ = (nodes[2].pos.z + nodes[3].pos.z) * 0.5;

    torso.position.set(
      (hipMidX + shMidX) * 0.5,
      (hipMidY + shMidY) * 0.5,
      (hipMidZ + shMidZ) * 0.5
    );
    _xAxis.subVectors(nodes[3].pos, nodes[2].pos).normalize();
    _yAxis.set(shMidX - hipMidX, shMidY - hipMidY, shMidZ - hipMidZ).normalize();
    _zAxis.crossVectors(_xAxis, _yAxis).normalize();
    _xAxis.crossVectors(_yAxis, _zAxis).normalize();
    _basis.makeBasis(_xAxis, _yAxis, _zAxis);
    torso.quaternion.setFromRotationMatrix(_basis);

    head.position.set(
      (shMidX + nodes[4].pos.x) * 0.5,
      (shMidY + nodes[4].pos.y) * 0.5,
      (shMidZ + nodes[4].pos.z) * 0.5
    );
    _hyAxis
      .set(nodes[4].pos.x - shMidX, nodes[4].pos.y - shMidY, nodes[4].pos.z - shMidZ)
      .normalize();
    _hzAxis.crossVectors(_xAxis, _hyAxis).normalize();
    _hxAxis.crossVectors(_hyAxis, _hzAxis).normalize();
    _basis.makeBasis(_hxAxis, _hyAxis, _hzAxis);
    head.quaternion.setFromRotationMatrix(_basis);
    if (!rag.active) {
      _headLookQuat.setFromEuler(_headEuler.set(ai.headPitch, ai.headYaw, 0, 'YXZ'));
      head.quaternion.multiply(_headLookQuat);
    }

    const placeLimb = (mesh, aIdx, bIdx, xShift = 0) => {
      const a = nodes[aIdx].pos;
      const bPt = nodes[bIdx].pos;
      mesh.position.addVectors(a, bPt).multiplyScalar(0.5);
      if (xShift !== 0) mesh.position.addScaledVector(_xAxis, xShift);
      _limbDir.subVectors(a, bPt).normalize();
      mesh.quaternion.setFromUnitVectors(_up, _limbDir);
    };
    placeLimb(leftArm, 2, 5, -2 * px);
    placeLimb(rightArm, 3, 6, 2 * px);
    placeLimb(leftLeg, 0, 7, 0);
    placeLimb(rightLeg, 1, 8, 0);
  };

  root.rotation.y = -0.4;

  const kickRagdollFromImpulses = (now, kickFn) => {
    rag.active = true;
    rag.phase = 'physics';
    rag.startTime = now;
    rag.lastTime = now;
    ai.vx = 0;
    ai.vz = 0;
    ai.crouch = 0;
    ai.crouchTarget = 0;
    ai.swingAnim = 0;
    kickFn();
  };

  const randJit = (amp = 0.008) => (Math.random() - 0.5) * amp;
  const kickNode = (idx, vx, vy, vz) => {
    nodes[idx].prev.x = nodes[idx].pos.x - (vx + randJit());
    nodes[idx].prev.y = nodes[idx].pos.y - (vy + randJit(0.005));
    nodes[idx].prev.z = nodes[idx].pos.z - (vz + randJit());
  };

  const countUnbuilt = () => {
    let n = 0;
    for (let i = 0; i < cabinBlocks.length; i++) {
      if (!cabinBlocks[i].built) n++;
    }
    return n;
  };

  const countUnbuiltByRes = (resType) => {
    let n = 0;
    for (let i = 0; i < cabinBlocks.length; i++) {
      if (!cabinBlocks[i].built && cabinBlocks[i].resType === resType) n++;
    }
    return n;
  };

  const hasStockForSlot = (slot) => {
    if (slot.resType === 'cobble') return ai.cobbleStock > 0;
    if (slot.resType === 'glow') return ai.glowStock > 0;
    return ai.woodStock > 0;
  };

  const findNextUnbuiltIdx = () => {
    if (ai.griefTargetIdx >= 0 && !cabinBlocks[ai.griefTargetIdx].built) {
      return ai.griefTargetIdx;
    }
    ai.griefTargetIdx = -1;
    for (let i = 0; i < cabinBlocks.length; i++) {
      if (!cabinBlocks[i].built) return i;
    }
    return -1;
  };

  const findNearestGrownTreeIdx = () => {
    let bestIdx = -1;
    let bestD = Infinity;
    for (let i = 0; i < trees.length; i++) {
      const tr = trees[i];
      if (tr.state !== 'grown') continue;
      const d = Math.hypot(tr.x - ai.x, tr.z - ai.z);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  const countGrownTrees = () => {
    let n = 0;
    for (let i = 0; i < trees.length; i++) {
      if (trees[i].state === 'grown') n++;
    }
    return n;
  };

  // Zero-allocation sign action selection (replaces signs.filter(...))
  const tryStartSignAction = () => {
    if (ai.signCd > 0) return false;
    let placedCount = 0;
    let unplacedCount = 0;
    for (let i = 0; i < signs.length; i++) {
      if (signs[i].placed) placedCount++;
      else unplacedCount++;
    }
    if (
      placedCount > 0 &&
      (unplacedCount === 0 || placedCount >= 3 || (placedCount >= 2 && Math.random() < 0.45))
    ) {
      let pick = Math.floor(Math.random() * placedCount);
      for (let i = 0; i < signs.length; i++) {
        if (signs[i].placed && pick-- === 0) {
          ai.signIdx = i;
          break;
        }
      }
      ai.mode = 'to_sign_break';
      ai.path = null;
      ai.timer = 0;
      ai.crouchTarget = 0;
      return true;
    }
    if (unplacedCount > 0) {
      if (!signs[0].placed) {
        ai.signIdx = 0;
      } else {
        let pick = Math.floor(Math.random() * unplacedCount);
        for (let i = 0; i < signs.length; i++) {
          if (!signs[i].placed && pick-- === 0) {
            ai.signIdx = i;
            break;
          }
        }
      }
      ai.mode = 'to_sign_place';
      ai.path = null;
      ai.timer = 0;
      ai.crouchTarget = 0;
      return true;
    }
    return false;
  };

  const isStandingOnPillar = () =>
    pillar.count > 0 && xToCell(ai.x) === pillar.gx && zToCell(ai.z) === pillar.gz;

  const pickPillarSpotFor = (slot) => {
    let best = PILLAR_SPOTS[0];
    let bestD = Infinity;
    for (let i = 0; i < PILLAR_SPOTS.length; i++) {
      const [sx, sz] = PILLAR_SPOTS[i];
      if (isCellBlocked(sx, sz)) continue;
      const d = Math.hypot(sx - slot.gx, sz - slot.gz);
      if (d < bestD) {
        bestD = d;
        best = PILLAR_SPOTS[i];
      }
    }
    return best;
  };

  const setPillarSlot = (pIdx, x, y, z, scale) => {
    writeUniformInstance(
      pillar.instMesh.instanceMatrix.array,
      pillar.baseInstIdx + pIdx,
      x,
      y,
      z,
      scale
    );
    pillar.instMesh.instanceMatrix.needsUpdate = true;
  };

  const collapsePillar = () => {
    if (pillar.count <= 0) return;
    const px0 = cellToX(pillar.gx);
    const pz0 = cellToZ(pillar.gz);
    for (let i = 0; i < pillar.count; i++) {
      writeUniformInstance(
        pillar.instMesh.instanceMatrix.array,
        pillar.baseInstIdx + i,
        0,
        -1000,
        0,
        0
      );
      spawnParticles(
        px0,
        baseOffset + (pillar.baseGy + i + 0.5) * b,
        pz0,
        0xc49660,
        4,
        1.35,
        0.55
      );
    }
    pillar.instMesh.instanceMatrix.needsUpdate = true;
    pillar.count = 0;
    pillar.targetCount = 0;
  };

  const setHeldKind = (kind) => {
    const g = heldBlockGeos[kind] || heldBlockGeos.planks;
    if (heldBlock.geometry !== g) heldBlock.geometry = g;
  };

  const routeNextBuildStep = () => {
    ai.crouchTarget = 0;
    ai.pauseTimer = 0;
    const nextIdx = findNextUnbuiltIdx();
    const slot = nextIdx >= 0 ? cabinBlocks[nextIdx] : null;
    const canBuildSlot = Boolean(slot && !ai.needsCraft && hasStockForSlot(slot));

    if (pillar.count > 0) {
      if (
        isStandingOnPillar() &&
        canBuildSlot &&
        Math.hypot(pillar.gx - slot.gx, pillar.gz - slot.gz) <= 5.2 &&
        slot.gy > pillar.baseGy + MAX_VERT_REACH
      ) {
        ai.buildIdx = nextIdx;
        setHeldKind(slot.kind);
        const curStandGy = pillar.baseGy + pillar.count;
        if (slot.gy > curStandGy + MAX_VERT_REACH) {
          pillar.targetCount = Math.min(
            MAX_PILLAR_HEIGHT,
            slot.gy - (pillar.baseGy + MAX_VERT_REACH)
          );
          ai.mode = 'pillar_up';
          ai.timer = 0;
          ai.pillarPlacedMidJump = false;
        } else {
          ai.mode = 'building';
          ai.timer = 0;
          ai.placeDur = 0.15 + Math.random() * 0.11;
          ai.burstCount = 0;
          ai.crouchTarget = 1;
          ai.swingAnim = 1;
          setCabinSlotScale(slot, 0.01);
          slot.built = true;
          if (ai.griefTargetIdx === nextIdx) ai.griefTargetIdx = -1;
        }
        return;
      }
      if (isStandingOnPillar()) {
        ai.mode = 'pillar_down';
        ai.path = null;
        ai.timer = 0;
        ai.chopPulse = 0;
        ai.actionCd = 0.24;
      } else {
        ai.mode = 'to_pillar_cleanup';
        ai.path = null;
        ai.timer = 0;
      }
      return;
    }

    if (ai.needsCraft) {
      ai.mode = 'to_craft';
      ai.path = null;
      ai.timer = 0;
      return;
    }
    if (nextIdx < 0) {
      ai.cabinCompleted = true;
      ai.mode = 'admire';
      ai.path = null;
      ai.timer = 0;
      ai.vy = 2.25;
      return;
    }
    ai.buildIdx = nextIdx;
    ai.path = null;
    ai.timer = 0;
    ai.placeDur = 0.15 + Math.random() * 0.11;
    ai.burstCount = 0;
    if (!hasStockForSlot(slot)) {
      if (slot.resType === 'cobble') {
        ai.mode = 'to_cave';
        return;
      }
      if (slot.resType === 'glow') {
        ai.mode = 'to_portal';
        return;
      }
      const grownIdx = findNearestGrownTreeIdx();
      if (grownIdx >= 0) {
        ai.treeIdx = grownIdx;
        ai.mode = 'to_tree';
        return;
      }
      ai.woodStock = 6;
    }
    if (slot.gy > 4 + MAX_VERT_REACH) {
      const [pgx, pgz] = pickPillarSpotFor(slot);
      pillar.gx = pgx;
      pillar.gz = pgz;
      pillar.baseGy = heightGrid[cellIdx(pgx, pgz)] + 1;
      pillar.targetCount = Math.min(
        MAX_PILLAR_HEIGHT,
        Math.max(1, slot.gy - (pillar.baseGy + MAX_VERT_REACH))
      );
      setHeldKind('planks');
      ai.mode = 'to_pillar';
      return;
    }
    setHeldKind(slot.kind);
    ai.mode = 'to_build';
  };

  const destroyTreeAt = (tr, idleTime, particleScale = 1) => {
    for (let ty = tr.chopCount; ty < tr.height; ty++) {
      writeUniformInstance(treeLogsInst.instanceMatrix.array, tr.logStart + ty, 0, -1000, 0, 0);
      spawnParticles(
        tr.x,
        tr.y + (ty + 0.5) * b,
        tr.z,
        0x5e3f27,
        3,
        1.3 * particleScale,
        0.55
      );
    }
    treeLogsInst.instanceMatrix.needsUpdate = true;

    for (let li = 0; li < LEAVES_PER_TREE; li++) {
      writeUniformInstance(
        treeLeavesInst.instanceMatrix.array,
        tr.leafStart + li,
        0,
        -1000,
        0,
        0
      );
    }
    treeLeavesInst.instanceMatrix.needsUpdate = true;

    spawnParticles(
      tr.x,
      tr.y + tr.height * b,
      tr.z,
      0x387c33,
      Math.round(11 * particleScale),
      1.6 * particleScale,
      0.7
    );

    if (tr.state !== 'sapling') {
      activeSaplingCount++;
      saplingInst.visible = true;
    }
    writeUniformInstance(saplingInst.instanceMatrix.array, tr.idx, tr.x, tr.y, tr.z, 1);
    saplingInst.instanceMatrix.needsUpdate = true;

    cellFlags[cellIdx(tr.gx, tr.gz)] &= ~BIT_TREE;
    tr.state = 'sapling';
    tr.chopCount = tr.height;
    tr.regrowAt = idleTime + 15;
  };

  let orbitYaw = 0;
  let orbitVel = 0;
  let isOrbitDragging = false;

  return {
    root,
    extraDisposables,
    playerRig,
    playerParts,
    cabinMeshes,
    signMeshes,
    terrainMeshes,
    hitPlayerProxy: (ray) => {
      _proxyInvMat.copy(playerRig.matrixWorld).invert();
      _proxyRay.copy(ray).applyMatrix4(_proxyInvMat);
      const hit = _proxyRay.intersectBox(_proxyLocalBox, _proxyHitPt);
      return hit ? _proxyHitPt.x : null;
    },
    setOrbitDragging: (dragging) => {
      isOrbitDragging = dragging;
      if (dragging) orbitVel = 0;
    },
    orbitBy: (dx) => {
      const delta = dx * 0.0085;
      orbitYaw += delta;
      orbitVel = orbitVel * 0.35 + delta * 0.65;
    },
    resetOrbit: () => {
      orbitYaw = 0;
      orbitVel = 0;
      isOrbitDragging = false;
    },
    getFocusWorldPos: (out) => {
      root.getWorldPosition(_pVec);
      torso.getWorldPosition(out);
      out.lerp(_pVec, 0.72);
      return out;
    },
    triggerRagdoll: (now, part = 'torso', localX = 0) => {
      if (!playerRig.visible) return;
      kickRagdollFromImpulses(now, () => {
        const sideKick = (localX >= 0 ? -1 : 1) * (0.014 + Math.random() * 0.01);
        for (let idx = 0; idx < nodes.length; idx++) {
          kickNode(idx, sideKick * 0.35, 0.012, -0.014);
        }
        if (part === 'head') {
          kickNode(4, sideKick * 1.5, 0.032, -0.068);
          kickNode(2, sideKick * 0.75, 0.02, -0.042);
          kickNode(3, sideKick * 0.75, 0.02, -0.042);
        } else if (part === 'leftArm') {
          kickNode(5, -0.055, 0.034, -0.062);
          kickNode(2, -0.036, 0.022, -0.045);
        } else if (part === 'rightArm') {
          kickNode(6, 0.055, 0.034, -0.062);
          kickNode(3, 0.036, 0.022, -0.045);
        } else if (part === 'leftLeg') {
          kickNode(7, -0.044, 0.048, -0.072);
          kickNode(0, -0.02, 0.022, -0.038);
        } else if (part === 'rightLeg') {
          kickNode(8, 0.044, 0.048, -0.072);
          kickNode(1, 0.02, 0.022, -0.038);
        } else {
          kickNode(0, sideKick, 0.026, -0.052);
          kickNode(1, sideKick, 0.026, -0.052);
          kickNode(2, sideKick, 0.03, -0.056);
          kickNode(3, sideKick, 0.03, -0.056);
        }
      });
    },
    breakCabinBlock: (cabinIdx) => {
      if (cabinIdx === undefined || cabinIdx < 0) return false;
      const slot = cabinBlocks[cabinIdx];
      if (!slot || !slot.built) return false;
      slot.built = false;
      setCabinSlotScale(slot, 0);
      spawnParticles(slot.x, slot.y, slot.z, slot.particleColor, 10, 1.4, 0.7);
      ai.griefTargetIdx = cabinIdx;
      _griefPos.x = slot.x;
      _griefPos.y = slot.y;
      _griefPos.z = slot.z;
      _griefPos.valid = true;
      ai.cabinCompleted = false;
      if (!rag.active && ai.mode !== 'flee_tnt' && playerRig.visible) {
        ai.mode = 'react_grief';
        ai.path = null;
        ai.timer = 0;
        ai.vy = Math.max(ai.vy, 1.3);
      }
      return true;
    },
    breakSign: (mesh) => {
      const idx = mesh.userData?.signIdx;
      if (idx === undefined) return false;
      const s = signs[idx];
      if (!s || !s.placed) return false;
      s.placed = false;
      s.group.visible = false;
      s.group.scale.setScalar(0.001);
      spawnParticles(s.x, s.y + 0.8 * b, s.z, 0xb98d56, 8, 1.35, 0.65);
      ai.griefTargetIdx = -1;
      _griefPos.x = s.x;
      _griefPos.y = s.y + 0.8 * b;
      _griefPos.z = s.z;
      _griefPos.valid = true;
      if (!rag.active && ai.mode !== 'flee_tnt' && playerRig.visible) {
        ai.mode = 'react_grief';
        ai.path = null;
        ai.timer = 0;
        ai.vy = Math.max(ai.vy, 1.3);
      }
      return true;
    },
    dropTNT: (localPoint, now) => {
      let tnt = tntPool[0];
      for (let i = 0; i < tntPool.length; i++) {
        if (!tntPool[i].active) {
          tnt = tntPool[i];
          break;
        }
      }
      const gx = xToCell(localPoint.x);
      const gz = zToCell(localPoint.z);
      const sx = cellToX(gx);
      const sz = cellToZ(gz);
      const floorY = getSurfaceY(sx, sz) + b * 0.5;
      tnt.active = true;
      tnt.detonated = false;
      tnt.x = sx;
      tnt.z = sz;
      tnt.floorY = floorY;
      tnt.y = floorY + 1.15;
      tnt.vy = 0;
      tnt.startTime = now;
      tnt.flashUntil = 0;
      tnt.mesh.material = mat.opaqueAtlasMat;
      tnt.mesh.position.set(sx, tnt.y, sz);
      tnt.mesh.scale.setScalar(1);
      tnt.mesh.visible = true;
      tnt.flash.visible = false;
    },
    setPose: (phase, idleTime, _settle, camWorldPos) => {
      const aiDt = Math.min(0.05, Math.max(0.001, idleTime - ai.lastTime));
      ai.lastTime = idleTime;

      if (!isOrbitDragging && Math.abs(orbitVel) > 0.0001) {
        orbitYaw += orbitVel * Math.min(2.5, aiDt * 60);
        orbitVel *= Math.exp(-7.5 * aiDt);
      } else if (!isOrbitDragging) {
        orbitVel = 0;
      }
      root.rotation.y = -0.4 + phase * 0.2 + orbitYaw;
      if (camWorldPos) {
        root.updateMatrixWorld();
        root.worldToLocal(_camLocal.copy(camWorldPos));
      }

      torchLight.intensity =
        0.4 + Math.sin(idleTime * 11) * 0.04 + Math.cos(idleTime * 17) * 0.03;
      portalLight.intensity = 0.42 + Math.sin(idleTime * 5.2) * 0.08;
      if (mat.portalTex) mat.portalTex.offset.y = (idleTime * 0.65) % 1;

      if (chimneyTopBlock && chimneyTopBlock.built) {
        ai.smokeTimer += aiDt;
        if (ai.smokeTimer >= 0.42) {
          ai.smokeTimer = 0;
          spawnParticles(
            chimneyTopBlock.x,
            chimneyTopBlock.y + b * 0.55,
            chimneyTopBlock.z,
            0xd0d6de,
            1,
            0.12,
            1.4,
            -0.35
          );
        }
      }

      // Sapling -> Tree regrowth
      const pgxNow = xToCell(ai.x);
      const pgzNow = zToCell(ai.z);
      for (let i = 0; i < trees.length; i++) {
        const tr = trees[i];
        if (
          tr.state === 'sapling' &&
          idleTime >= tr.regrowAt &&
          !(tr.gx === pgxNow && tr.gz === pgzNow)
        ) {
          tr.state = 'grown';
          tr.chopCount = 0;
          cellFlags[cellIdx(tr.gx, tr.gz)] |= BIT_TREE;

          writeUniformInstance(saplingInst.instanceMatrix.array, tr.idx, 0, -1000, 0, 0);
          saplingInst.instanceMatrix.needsUpdate = true;
          activeSaplingCount = Math.max(0, activeSaplingCount - 1);
          if (activeSaplingCount === 0) saplingInst.visible = false;

          for (let ty = 0; ty < tr.height; ty++) {
            writeUniformInstance(
              treeLogsInst.instanceMatrix.array,
              tr.logStart + ty,
              tr.x,
              tr.y + (ty + 0.5) * b,
              tr.z,
              1
            );
          }
          treeLogsInst.instanceMatrix.needsUpdate = true;

          for (let li = 0; li < LEAVES_PER_TREE; li++) {
            const [dx, dy, dz] = leafOffsets[li];
            writeUniformInstance(
              treeLeavesInst.instanceMatrix.array,
              tr.leafStart + li,
              tr.x + dx * b,
              tr.y + (tr.height + dy + 0.5) * b,
              tr.z + dz * b,
              1
            );
          }
          treeLeavesInst.instanceMatrix.needsUpdate = true;

          spawnParticles(tr.x, tr.y + b * 1.5, tr.z, 0x387c33, 6, 0.9, 0.45);
        }
      }

      // Primed TNT fuses & detonations
      let closestTnt = null;
      let closestTntDist = Infinity;
      for (let i = 0; i < tntPool.length; i++) {
        const t = tntPool[i];
        if (!t.active) continue;

        if (!t.detonated) {
          t.vy -= 11.5 * aiDt;
          t.y += t.vy * aiDt;
          if (t.y <= t.floorY) {
            t.y = t.floorY;
            if (Math.abs(t.vy) > 0.6) t.vy = -t.vy * 0.35;
            else t.vy = 0;
          }

          const fuseElapsed = idleTime - t.startTime;
          const fuseDur = 1.35;
          const flashFreq = 6 + (fuseElapsed / fuseDur) * 18;
          const isWhiteFlash = Math.sin(fuseElapsed * flashFreq * Math.PI) > 0;
          t.mesh.material = isWhiteFlash ? mat.tntFlash : mat.opaqueAtlasMat;

          const swell = fuseElapsed > 0.9 ? 1 + ((fuseElapsed - 0.9) / 0.45) * 0.22 : 1;
          t.mesh.scale.setScalar(swell);
          t.mesh.position.set(t.x, t.y, t.z);

          if (Math.random() < aiDt * 18) {
            spawnParticles(t.x, t.y + b * 0.55, t.z, 0xffb347, 1, 0.7, 0.35);
          }

          const dToPlayer = Math.hypot(t.x - ai.x, t.z - ai.z);
          if (playerRig.visible && dToPlayer < closestTntDist) {
            closestTntDist = dToPlayer;
            closestTnt = t;
          }

          if (fuseElapsed >= fuseDur) {
            t.detonated = true;
            t.flashUntil = idleTime + 0.34;
            t.mesh.visible = false;
            t.flash.position.set(t.x, t.y, t.z);
            t.flash.scale.setScalar(0.35);
            t.flash.material.opacity = 0.85;
            t.flash.visible = true;

            spawnParticles(t.x, t.y + 0.05, t.z, 0xd8432e, 10, 2.2, 0.75);
            spawnParticles(t.x, t.y + 0.08, t.z, 0xf2f2f2, 12, 1.9, 0.85);

            for (let ti = 0; ti < trees.length; ti++) {
              const tr = trees[ti];
              if (tr.state === 'grown' && Math.hypot(tr.x - t.x, tr.z - t.z) < 0.65) {
                destroyTreeAt(tr, idleTime, 1.1);
              }
            }

            for (let k = 0; k < cabinBlocks.length; k++) {
              const cb = cabinBlocks[k];
              if (cb.built && Math.hypot(cb.x - t.x, cb.z - t.z) < 0.58) {
                cb.built = false;
                setCabinSlotScale(cb, 0);
                spawnParticles(cb.x, cb.y, cb.z, cb.particleColor, 4, 1.6, 0.65);
                ai.cabinCompleted = false;
                if (ai.griefTargetIdx < 0) {
                  ai.griefTargetIdx = k;
                  _griefPos.x = cb.x;
                  _griefPos.y = cb.y;
                  _griefPos.z = cb.z;
                  _griefPos.valid = true;
                }
              }
            }

            for (let si = 0; si < signs.length; si++) {
              const s = signs[si];
              if (s.placed && Math.hypot(s.x - t.x, s.z - t.z) < 0.62) {
                s.placed = false;
                s.group.visible = false;
                s.group.scale.setScalar(0.001);
                spawnParticles(s.x, s.y + 0.8 * b, s.z, 0xb98d56, 7, 1.5, 0.65);
              }
            }

            if (
              pillar.count > 0 &&
              Math.hypot(cellToX(pillar.gx) - t.x, cellToZ(pillar.gz) - t.z) < 0.65
            ) {
              collapsePillar();
            }

            if (playerRig.visible && dToPlayer < 1.35) {
              const bx = ai.x - t.x;
              const bz = ai.z - t.z;
              const bLen = Math.hypot(bx, bz) || 0.001;
              const falloff = Math.max(0.35, 1 - dToPlayer / 1.45);
              const cosY = Math.cos(-ai.yaw);
              const sinY = Math.sin(-ai.yaw);
              const ldx = (bx / bLen) * cosY + (bz / bLen) * sinY;
              const ldz = -(bx / bLen) * sinY + (bz / bLen) * cosY;
              kickRagdollFromImpulses(idleTime, () => {
                for (let idx = 0; idx < nodes.length; idx++) {
                  const headBoost = idx === 4 ? 1.35 : idx >= 5 ? 1.2 : 1.0;
                  kickNode(
                    idx,
                    ldx * 0.068 * falloff * headBoost,
                    (0.055 + (idx === 4 ? 0.025 : 0)) * falloff,
                    ldz * 0.068 * falloff * headBoost
                  );
                }
              });
            }
          }
        } else {
          const rem = t.flashUntil - idleTime;
          if (rem <= 0) {
            t.active = false;
            t.flash.visible = false;
          } else {
            const pFlash = 1 - rem / 0.34;
            t.flash.scale.setScalar(0.35 + pFlash * 1.45);
            t.flash.material.opacity = (1 - pFlash) * 0.75;
          }
        }
      }

      // Update pooled particles ONLY when at least 1 particle is active
      if (activeParticleCount > 0) {
        const pArr = particleMesh.instanceMatrix.array;
        for (let i = 0; i < PARTICLE_COUNT; i++) {
          const p = particles[i];
          if (!p.active) continue;
          p.life += aiDt;
          if (p.life >= p.maxLife) {
            p.active = false;
            activeParticleCount--;
            writeUniformInstance(pArr, i, 0, -10, 0, 0);
            continue;
          }
          p.vy -= p.grav * aiDt;
          p.x += p.vx * aiDt;
          p.y += p.vy * aiDt;
          p.z += p.vz * aiDt;
          p.rx += p.vrx * aiDt;
          p.ry += p.vry * aiDt;
          if (p.grav > 0) {
            const groundY = getSurfaceY(p.x, p.z) + b * 0.1;
            if (p.y < groundY) {
              p.y = groundY;
              p.vy = -p.vy * 0.35;
              p.vx *= 0.72;
              p.vz *= 0.72;
            }
          }
          const s = p.scale * (1 - Math.pow(p.life / p.maxLife, 1.8));
          const ca = Math.cos(p.rx);
          const sa = Math.sin(p.rx);
          const cb = Math.cos(p.ry);
          const sb = Math.sin(p.ry);
          const o = i * 16;
          pArr[o] = cb * s;
          pArr[o + 1] = sa * sb * s;
          pArr[o + 2] = -ca * sb * s;
          pArr[o + 3] = 0;
          pArr[o + 4] = 0;
          pArr[o + 5] = ca * s;
          pArr[o + 6] = sa * s;
          pArr[o + 7] = 0;
          pArr[o + 8] = sb * s;
          pArr[o + 9] = -sa * cb * s;
          pArr[o + 10] = ca * cb * s;
          pArr[o + 11] = 0;
          pArr[o + 12] = p.x;
          pArr[o + 13] = p.y;
          pArr[o + 14] = p.z;
          pArr[o + 15] = 1;
        }
        particleMesh.instanceMatrix.needsUpdate = true;
        if (activeParticleCount === 0) particleMesh.visible = false;
      }

      let legSwing = 0;
      let rightArmSwing = 0;
      let leftArmSwing = 0;
      let walkY = 0;

      if (!rag.active) {
        ai.swingAnim = Math.max(0, ai.swingAnim - aiDt / 0.19);
        ai.sprintJumpCd = Math.max(0, ai.sprintJumpCd - aiDt);
        if (playerRig.visible) {
          ai.greetCd = Math.max(0, ai.greetCd - aiDt);
          ai.signCd = Math.max(0, ai.signCd - aiDt);
        }
        ai.glanceTimer -= aiDt;
        if (ai.glanceTimer <= 0) {
          ai.glanceTimer = 0.65 + Math.random() * 1.15;
          ai.glanceYaw = (Math.random() - 0.5) * 0.68;
          ai.glancePitch = -0.18 + Math.random() * 0.3;
          ai.lookLandmarkIdx = Math.floor(Math.random() * (lookLandmarks.length + 1));
        }

        const wrapAngle = (a) => {
          while (a > Math.PI) a -= Math.PI * 2;
          while (a < -Math.PI) a += Math.PI * 2;
          return a;
        };

        const steerYaw = (targetYaw, rate = 8.5) => {
          const diff = wrapAngle(targetYaw - ai.yaw);
          ai.yaw += diff * Math.min(1, aiDt * rate);
        };

        const aimHeadAt = (tx, ty, tz, bodyFollowMode = 'deadzone', useGlance = false) => {
          const baseYaw = Math.atan2(tx - ai.x, tz - ai.z);
          const desiredYaw = baseYaw + (useGlance ? ai.glanceYaw : 0);
          if (bodyFollowMode === 'move') {
            if (Math.hypot(ai.vx, ai.vz) > 0.08) {
              steerYaw(Math.atan2(ai.vx, ai.vz), 8.5);
            }
          } else if (bodyFollowMode === 'face') {
            steerYaw(desiredYaw, 7.5);
          } else {
            const relBody = wrapAngle(desiredYaw - ai.yaw);
            if (Math.abs(relBody) > 0.45) {
              steerYaw(desiredYaw - Math.sign(relBody) * 0.45, 6);
            }
          }
          const relYaw = wrapAngle(desiredYaw - ai.yaw);
          const clampedYaw = Math.max(-0.85, Math.min(0.85, relYaw));
          const distXZ = Math.hypot(tx - ai.x, tz - ai.z) || 0.001;
          const desiredPitch = Math.max(
            -0.58,
            Math.min(
              0.52,
              -(ty - (ai.y + 28 * px)) / distXZ + (useGlance ? ai.glancePitch : 0)
            )
          );
          ai.headYaw += (clampedYaw - ai.headYaw) * Math.min(1, aiDt * 14);
          ai.headPitch += (desiredPitch - ai.headPitch) * Math.min(1, aiDt * 14);
        };

        const minChunkX = cellToX(0) - 0.25 * b;
        const maxChunkX = cellToX(GRID_X - 1) + 0.25 * b;
        const minChunkZ = cellToZ(0) - 0.25 * b;
        const maxChunkZ = cellToZ(GRID_Z - 1) + 0.25 * b;

        const tryMoveHorizontal = (dx, dz) => {
          const curGxNow = xToCell(ai.x);
          const curGzNow = zToCell(ai.z);
          const curHNow = getCellTopGy(curGxNow, curGzNow);
          const canStepHoriz = (fromH, toH) =>
            ai.mode === 'flee_tnt' ? toH <= fromH + 1 : Math.abs(toH - fromH) <= 1;
          if (dx !== 0) {
            const nx = Math.max(minChunkX, Math.min(maxChunkX, ai.x + dx));
            const nxGx = xToCell(nx);
            if (
              !isCellBlocked(nxGx, curGzNow) &&
              canStepHoriz(curHNow, getCellTopGy(nxGx, curGzNow))
            ) {
              ai.x = nx;
            } else {
              ai.vx = 0;
            }
          }
          const updatedGx = xToCell(ai.x);
          const updatedH = getCellTopGy(updatedGx, curGzNow);
          if (dz !== 0) {
            const nz = Math.max(minChunkZ, Math.min(maxChunkZ, ai.z + dz));
            const nzGz = zToCell(nz);
            if (
              !isCellBlocked(updatedGx, nzGz) &&
              canStepHoriz(updatedH, getCellTopGy(updatedGx, nzGz))
            ) {
              ai.z = nz;
            } else {
              ai.vz = 0;
            }
          }
        };

        let didMovePath = false;

        const followPath = (baseSpeed = 1.05, allowSprintJump = true) => {
          if (!ai.path) return 'no_path';
          while (ai.pathIdx < ai.path.length) {
            const wp = ai.path[ai.pathIdx];
            const dist = Math.hypot(wp.x - ai.x, wp.z - ai.z);
            const isLast = ai.pathIdx >= ai.path.length - 1;
            if (!isLast) {
              const nextWp = ai.path[ai.pathIdx + 1];
              if (
                dist < 0.04 ||
                (dist < 0.44 * b &&
                  getCellTopGy(nextWp.gx, nextWp.gz) === getCellTopGy(wp.gx, wp.gz))
              ) {
                ai.pathIdx += 1;
                ai.stepStuckTimer = 0;
                continue;
              }
            } else if (dist < 0.08 * b) {
              ai.pathIdx += 1;
              ai.stepStuckTimer = 0;
              break;
            }
            if (isCellBlocked(wp.gx, wp.gz)) {
              ai.path = null;
              return 'blocked';
            }
            ai.stepStuckTimer += aiDt;
            if (ai.stepStuckTimer > 2.2) {
              ai.path = null;
              ai.stepStuckTimer = 0;
              return 'blocked';
            }

            const dx = wp.x - ai.x;
            const dz = wp.z - ai.z;
            const dLen = Math.hypot(dx, dz) || 0.001;
            const dirX = dx / dLen;
            const dirZ = dz / dLen;

            let targetSpeed = baseSpeed;
            if (isLast && dLen < 0.55 * b) {
              targetSpeed = baseSpeed * Math.max(0.35, dLen / (0.55 * b));
            }

            const onGround = ai.vy === 0 && Math.abs(ai.y - getSurfaceY(ai.x, ai.z)) < 0.015;
            const curCellH = getCellTopGy(xToCell(ai.x), zToCell(ai.z));

            const lookAheadGx = xToCell(ai.x + dirX * 0.45 * b);
            const lookAheadGz = zToCell(ai.z + dirZ * 0.45 * b);
            if (
              onGround &&
              !isCellBlocked(lookAheadGx, lookAheadGz) &&
              getCellTopGy(lookAheadGx, lookAheadGz) === curCellH + 1
            ) {
              ai.vy = 2.38;
            } else if (allowSprintJump && onGround && baseSpeed > 0.65 && ai.sprintJumpCd <= 0) {
              const lastWp = ai.path[ai.path.length - 1];
              const remDist = Math.hypot(lastWp.x - ai.x, lastWp.z - ai.z);
              const jumpGx = xToCell(ai.x + dirX * 1.1 * b);
              const jumpGz = zToCell(ai.z + dirZ * 1.1 * b);
              if (
                remDist > 2.6 * b &&
                !isCellBlocked(jumpGx, jumpGz) &&
                getCellTopGy(jumpGx, jumpGz) === curCellH
              ) {
                ai.vy = 2.02;
                targetSpeed *= 1.22;
                ai.sprintJumpCd = 1.0 + Math.random() * 1.3;
              }
            }

            const desVx = dirX * targetSpeed;
            const desVz = dirZ * targetSpeed;
            const accel = onGround ? 13 : 5.5;
            const blend = Math.min(1, accel * aiDt);
            ai.vx += (desVx - ai.vx) * blend;
            ai.vz += (desVz - ai.vz) * blend;

            tryMoveHorizontal(ai.vx * aiDt, ai.vz * aiDt);
            didMovePath = true;
            return 'moving';
          }
          return 'arrived';
        };

        const curGx = xToCell(ai.x);
        const curGz = zToCell(ai.z);
        if (isCellBlocked(curGx, curGz) && playerRig.visible) {
          const safe = nearestWalkableCell(curGx, curGz);
          ai.x = cellToX(safe.gx);
          ai.z = cellToZ(safe.gz);
          ai.vx = 0;
          ai.vz = 0;
          ai.path = null;
        }

        const standFloorY = getSurfaceY(ai.x, ai.z);
        if (ai.y > standFloorY + 0.002 || ai.vy > 0) {
          ai.vy -= 12.5 * aiDt;
          ai.y += ai.vy * aiDt;
          if (ai.y <= standFloorY) {
            ai.y = standFloorY;
            ai.vy = 0;
          }
        } else {
          ai.y = standFloorY;
          ai.vy = 0;
        }

        if (closestTnt && closestTntDist < 1.55 && ai.mode !== 'flee_tnt' && playerRig.visible) {
          ai.mode = 'flee_tnt';
          ai.crouchTarget = 0;
          ai.pauseTimer = 0;
          ai.path = null;
        }

        if (ai.mode === 'flee_tnt') {
          if (!closestTnt || closestTntDist >= 1.85) {
            ai.needsCraft = false;
            routeNextBuildStep();
          } else {
            if (!ai.path) {
              ai.path = findFleePath(
                xToCell(ai.x),
                zToCell(ai.z),
                closestTnt.x,
                closestTnt.z,
                ai.x,
                ai.z
              );
              ai.pathIdx = 0;
              ai.stepStuckTimer = 0;
            }
            const status = followPath(1.42, true);
            aimHeadAt(closestTnt.x, closestTnt.y, closestTnt.z, 'move', false);
            if (ai.vy === 0 && ai.y <= standFloorY + 0.005 && Math.random() < aiDt * 2.2) {
              ai.vy = 2.15;
            }
            if (status === 'arrived') ai.path = null;
          }
        } else if (ai.mode === 'react_grief') {
          ai.timer += aiDt;
          const fallbackSlot = cabinBlocks[ai.griefTargetIdx >= 0 ? ai.griefTargetIdx : 0];
          const gxPos = _griefPos.valid ? _griefPos : fallbackSlot;
          aimHeadAt(gxPos.x, gxPos.y, gxPos.z, 'deadzone', false);
          if (ai.timer >= 0.42) {
            ai.needsCraft = false;
            _griefPos.valid = false;
            if (ai.cabinCompleted && countUnbuilt() === 0) {
              ai.mode = 'post_build_roam';
              ai.path = null;
              ai.timer = 0;
            } else {
              routeNextBuildStep();
            }
          }
        } else if (ai.mode === 'to_cave') {
          if (!ai.path) {
            ai.path = findPathToCell(xToCell(ai.x), zToCell(ai.z), 3, 5, ai.x, ai.z, false);
            ai.pathIdx = 0;
            ai.stepStuckTimer = 0;
          }
          aimHeadAt(cellToX(3), baseOffset + 5.5 * b, cellToZ(5), 'move', false);
          const status = followPath(1.06, true);
          if (status === 'arrived' || status === 'no_path') {
            ai.mode = 'in_cave';
            ai.path = null;
            ai.timer = 0;
            ai.chopPulse = 0;
            ai.actionCd = 0.25;
            ai.burstCount = 0;
            ai.vx = 0;
            ai.vz = 0;
            playerRig.visible = false;
            spawnParticles(cellToX(4), baseOffset + 5.6 * b, cellToZ(5), 0x87909c, 8, 1.25, 0.55);
          }
        } else if (ai.mode === 'in_cave') {
          playerRig.visible = false;
          ai.timer += aiDt;
          ai.chopPulse += aiDt;
          if (ai.chopPulse >= ai.actionCd) {
            ai.chopPulse = 0;
            ai.burstCount += 1;
            if (ai.burstCount >= 3) {
              ai.burstCount = 0;
              ai.actionCd = 0.45 + Math.random() * 0.3;
            } else {
              ai.actionCd = 0.24 + Math.random() * 0.11;
            }
            spawnParticles(
              cellToX(4.3),
              baseOffset + 5.45 * b,
              cellToZ(5),
              Math.random() < 0.25 ? 0x67707d : 0x87909c,
              5,
              1.15,
              0.55
            );
          }
          if (ai.timer >= 2.5) {
            playerRig.visible = true;
            ai.x = cellToX(3);
            ai.z = cellToZ(5);
            ai.y = getSurfaceY(ai.x, ai.z);
            ai.yaw = Math.PI * 0.5;
            ai.vx = 0;
            ai.vz = 0;
            ai.cobbleStock += 18;
            ai.mode = 'exit_cave';
            ai.path = findPathToCell(3, 5, 5, 5, ai.x, ai.z, false);
            ai.pathIdx = 0;
            ai.stepStuckTimer = 0;
          }
        } else if (ai.mode === 'exit_cave') {
          aimHeadAt(cellToX(7), baseOffset + 4.5 * b, cellToZ(5), 'move', true);
          const status = followPath(1.02, false);
          if (status === 'arrived' || status === 'no_path') {
            if (!tryStartSignAction()) {
              if (ai.greetCd <= 0) {
                ai.mode = 'greet_user';
                ai.path = null;
                ai.timer = 0;
                ai.greetHops = 0;
                ai.greetSwung = false;
              } else {
                routeNextBuildStep();
              }
            }
          }
        } else if (ai.mode === 'to_portal') {
          if (!ai.path) {
            ai.path = findPathToCell(xToCell(ai.x), zToCell(ai.z), 18, 3, ai.x, ai.z, false);
            ai.pathIdx = 0;
            ai.stepStuckTimer = 0;
          }
          aimHeadAt(cellToX(18.5), baseOffset + 6.4 * b, cellToZ(3), 'move', false);
          const status = followPath(1.06, true);
          if (status === 'arrived' || status === 'no_path') {
            ai.mode = 'portal_charge';
            ai.path = null;
            ai.timer = 0;
            ai.chopPulse = 0;
            ai.x = cellToX(18.5);
            ai.z = cellToZ(3);
            ai.vx = 0;
            ai.vz = 0;
          }
        } else if (ai.mode === 'portal_charge') {
          ai.timer += aiDt;
          ai.chopPulse += aiDt;
          aimHeadAt(cellToX(18.5), baseOffset + 6.8 * b, cellToZ(2.5), 'deadzone', true);
          if (ai.chopPulse >= 0.14) {
            ai.chopPulse = 0;
            spawnParticles(cellToX(18.5), ai.y + b, cellToZ(3), 0x9b4dff, 4, 0.9, 0.55);
          }
          if (ai.timer >= 0.65) {
            ai.mode = 'in_nether';
            ai.timer = 0;
            ai.chopPulse = 0;
            ai.netherDur = 2.0 + Math.random() * 0.6;
            playerRig.visible = false;
            spawnParticles(
              cellToX(18.5),
              baseOffset + 6.2 * b,
              cellToZ(3),
              0x9b4dff,
              14,
              1.4,
              0.7
            );
          }
        } else if (ai.mode === 'in_nether') {
          playerRig.visible = false;
          ai.timer += aiDt;
          ai.chopPulse += aiDt;
          if (ai.chopPulse >= 0.32) {
            ai.chopPulse = 0;
            spawnParticles(
              cellToX(18.5),
              baseOffset + 6.3 * b,
              cellToZ(3.2),
              Math.random() < 0.6 ? 0x9b4dff : 0xffbe5c,
              5,
              1.1,
              0.65
            );
          }
          if (ai.timer >= ai.netherDur) {
            playerRig.visible = true;
            ai.x = cellToX(18.5);
            ai.z = cellToZ(3);
            ai.y = getSurfaceY(ai.x, ai.z);
            ai.yaw = 0;
            ai.vx = 0;
            ai.vz = 0;
            ai.glowStock += 16;
            spawnParticles(ai.x, ai.y + b, ai.z, 0xffbe5c, 10, 1.15, 0.6);
            ai.mode = 'exit_portal';
            ai.path = findPathToCell(18, 3, 18, 4, ai.x, ai.z, false);
            ai.pathIdx = 0;
            ai.stepStuckTimer = 0;
          }
        } else if (ai.mode === 'exit_portal') {
          aimHeadAt(cellToX(11), baseOffset + 5.5 * b, cellToZ(8), 'move', true);
          const status = followPath(0.98, false);
          if (status === 'arrived' || status === 'no_path') {
            if (!tryStartSignAction()) {
              if (ai.greetCd <= 0) {
                ai.mode = 'greet_user';
                ai.path = null;
                ai.timer = 0;
                ai.greetHops = 0;
                ai.greetSwung = false;
              } else {
                routeNextBuildStep();
              }
            }
          }
        } else if (ai.mode === 'to_tree') {
          const grownIdx = findNearestGrownTreeIdx();
          if (grownIdx < 0) {
            ai.woodStock = Math.max(ai.woodStock, 10);
            routeNextBuildStep();
          } else {
            if (trees[ai.treeIdx]?.state !== 'grown') ai.treeIdx = grownIdx;
            const tr = trees[ai.treeIdx];
            if (!ai.path) {
              ai.path = findPathToAdjacent(xToCell(ai.x), zToCell(ai.z), tr.gx, tr.gz, ai.x, ai.z);
              ai.pathIdx = 0;
              ai.stepStuckTimer = 0;
            }
            aimHeadAt(tr.x, tr.y + b * 1.5, tr.z, 'move', false);
            const status = followPath(1.04, true);
            if (status === 'arrived') {
              ai.mode = 'chopping';
              ai.path = null;
              ai.timer = 0;
              ai.chopPulse = 0;
              ai.actionCd = 0.26 + Math.random() * 0.13;
              ai.pauseTimer = 0;
            } else if (status === 'no_path') {
              ai.treeIdx = (ai.treeIdx + 1) % trees.length;
              ai.path = null;
            }
          }
        } else if (ai.mode === 'chopping') {
          const tr = trees[ai.treeIdx];
          if (ai.pauseTimer > 0) {
            ai.pauseTimer -= aiDt;
            const lm = lookLandmarks[ai.lookLandmarkIdx % lookLandmarks.length];
            aimHeadAt(lm[0], lm[1], lm[2], 'deadzone', true);
            if (ai.pauseTimer <= 0) {
              ai.pauseTimer = 0;
              const neededWood = countUnbuiltByRes('wood');
              if (neededWood > ai.woodStock && ai.woodStock < 36 && countGrownTrees() > 0) {
                ai.treeIdx = findNearestGrownTreeIdx();
                ai.mode = 'to_tree';
              } else {
                ai.needsCraft = true;
                routeNextBuildStep();
              }
            }
          } else if (!tr || tr.state !== 'grown') {
            ai.mode = 'to_tree';
            ai.path = null;
            ai.timer = 0;
          } else {
            const logY = tr.y + (Math.min(tr.chopCount, tr.height - 1) + 0.5) * b;
            aimHeadAt(tr.x, logY, tr.z, 'deadzone', false);
            ai.timer += aiDt;
            ai.chopPulse += aiDt;

            if (ai.chopPulse >= ai.actionCd) {
              ai.chopPulse = 0;
              ai.actionCd = 0.26 + Math.random() * 0.13;
              ai.swingAnim = 1;
              if (tr.chopCount < tr.height) {
                writeUniformInstance(
                  treeLogsInst.instanceMatrix.array,
                  tr.logStart + tr.chopCount,
                  0,
                  -1000,
                  0,
                  0
                );
                treeLogsInst.instanceMatrix.needsUpdate = true;
                spawnParticles(
                  tr.x,
                  tr.y + (tr.chopCount + 0.5) * b,
                  tr.z,
                  0x5e3f27,
                  6,
                  1.25,
                  0.55
                );
              }
              tr.chopCount += 1;

              if (tr.chopCount >= tr.height) {
                destroyTreeAt(tr, idleTime, 1.0);
                ai.woodStock += 16;
                ai.path = null;
                ai.timer = 0;
                ai.pauseTimer = 0.22 + Math.random() * 0.16;
              }
            }
          }
        } else if (ai.mode === 'to_craft') {
          if (!ai.path) {
            ai.path = findPathToAdjacent(xToCell(ai.x), zToCell(ai.z), 7, 5, ai.x, ai.z);
            ai.pathIdx = 0;
            ai.stepStuckTimer = 0;
          }
          aimHeadAt(cellToX(7), baseOffset + 3.9 * b, cellToZ(5), 'move', false);
          const status = followPath(1.04, true);
          if (status === 'arrived' || status === 'no_path') {
            ai.mode = 'crafting';
            ai.path = null;
            ai.timer = 0;
            ai.chopPulse = 0;
            ai.actionCd = 0.24 + Math.random() * 0.14;
            ai.pauseTimer = 0.65 + Math.random() * 0.35;
            ai.swingAnim = 1;
          }
        } else if (ai.mode === 'crafting') {
          ai.timer += aiDt;
          ai.chopPulse += aiDt;
          aimHeadAt(cellToX(7), baseOffset + 3.6 * b, cellToZ(5), 'deadzone', false);
          if (ai.chopPulse >= ai.actionCd && ai.timer < ai.pauseTimer - 0.1) {
            ai.chopPulse = 0;
            ai.actionCd = 0.32 + Math.random() * 0.18;
            ai.swingAnim = 1;
            spawnParticles(
              cellToX(7),
              baseOffset + 4.15 * b,
              cellToZ(5),
              0xc49660,
              4,
              0.75,
              0.4
            );
          }
          if (ai.timer >= ai.pauseTimer) {
            ai.needsCraft = false;
            ai.pauseTimer = 0;
            if (!tryStartSignAction()) {
              if (ai.greetCd <= 0) {
                ai.mode = 'greet_user';
                ai.path = null;
                ai.timer = 0;
                ai.greetHops = 0;
                ai.greetSwung = false;
              } else {
                routeNextBuildStep();
              }
            }
          }
        } else if (ai.mode === 'to_pillar') {
          const ptx = cellToX(pillar.gx);
          const ptz = cellToZ(pillar.gz);
          if (!ai.path) {
            ai.path = findPathToCell(
              xToCell(ai.x),
              zToCell(ai.z),
              pillar.gx,
              pillar.gz,
              ai.x,
              ai.z,
              false
            );
            ai.pathIdx = 0;
            ai.stepStuckTimer = 0;
          }
          aimHeadAt(ptx, baseOffset + pillar.baseGy * b, ptz, 'move', false);
          const status = followPath(1.06, true);
          if (status === 'arrived' || status === 'no_path') {
            ai.x = ptx;
            ai.z = ptz;
            ai.vx = 0;
            ai.vz = 0;
            ai.mode = 'pillar_up';
            ai.path = null;
            ai.timer = 0;
            ai.pillarPlacedMidJump = false;
          }
        } else if (ai.mode === 'pillar_up') {
          const ptx = cellToX(pillar.gx);
          const ptz = cellToZ(pillar.gz);
          ai.x += (ptx - ai.x) * Math.min(1, aiDt * 12);
          ai.z += (ptz - ai.z) * Math.min(1, aiDt * 12);
          setHeldKind('planks');
          aimHeadAt(ai.x, ai.y - 0.5, ai.z + 0.01, 'deadzone', false);
          const onLand = ai.vy === 0 && Math.abs(ai.y - standFloorY) < 0.02;

          if (pillar.count >= pillar.targetCount && onLand) {
            const slot = cabinBlocks[ai.buildIdx];
            if (!slot || slot.built || !hasStockForSlot(slot)) {
              routeNextBuildStep();
            } else {
              setHeldKind(slot.kind);
              ai.mode = 'building';
              ai.timer = 0;
              ai.placeDur = 0.15 + Math.random() * 0.11;
              ai.burstCount = 0;
              ai.pauseTimer = 0;
              ai.crouchTarget = 1;
              ai.swingAnim = 1;
              setCabinSlotScale(slot, 0.01);
              slot.built = true;
              if (ai.griefTargetIdx === ai.buildIdx) ai.griefTargetIdx = -1;
            }
          } else if (onLand) {
            ai.timer += aiDt;
            if (ai.timer >= 0.09) {
              ai.timer = 0;
              ai.vy = 2.58;
              ai.pillarPlacedMidJump = false;
            }
          } else if (
            !ai.pillarPlacedMidJump &&
            pillar.count < MAX_PILLAR_HEIGHT &&
            ai.y >= baseOffset + (pillar.baseGy + pillar.count + 0.92) * b
          ) {
            const pyPos = baseOffset + (pillar.baseGy + pillar.count + 0.5) * b;
            setPillarSlot(pillar.count, ptx, pyPos, ptz, 1);
            spawnParticles(ptx, pyPos, ptz, 0xc49660, 4, 0.8, 0.4);
            pillar.count += 1;
            ai.pillarPlacedMidJump = true;
            ai.swingAnim = 1;
            ai.timer = 0;
          }
        } else if (ai.mode === 'pillar_down') {
          if (pillar.count <= 0) {
            ai.crouchTarget = 0;
            routeNextBuildStep();
          } else {
            const ptx = cellToX(pillar.gx);
            const ptz = cellToZ(pillar.gz);
            ai.x += (ptx - ai.x) * Math.min(1, aiDt * 12);
            ai.z += (ptz - ai.z) * Math.min(1, aiDt * 12);
            ai.crouchTarget = 0.5;
            aimHeadAt(ai.x, ai.y - 0.5, ai.z + 0.01, 'deadzone', false);
            const onLand = ai.vy === 0 && Math.abs(ai.y - standFloorY) < 0.02;
            if (onLand) {
              ai.chopPulse += aiDt;
              if (ai.chopPulse >= ai.actionCd) {
                ai.chopPulse = 0;
                ai.actionCd = 0.22 + Math.random() * 0.08;
                ai.swingAnim = 1;
                pillar.count -= 1;
                setPillarSlot(pillar.count, 0, -1000, 0, 0);
                spawnParticles(
                  ptx,
                  baseOffset + (pillar.baseGy + pillar.count + 0.5) * b,
                  ptz,
                  0xc49660,
                  5,
                  1.1,
                  0.45
                );
                if (pillar.count <= 0) {
                  ai.crouchTarget = 0;
                  routeNextBuildStep();
                }
              }
            }
          }
        } else if (ai.mode === 'to_pillar_cleanup') {
          if (pillar.count <= 0) {
            routeNextBuildStep();
          } else {
            if (!ai.path) {
              ai.path = findPathToAdjacent(
                xToCell(ai.x),
                zToCell(ai.z),
                pillar.gx,
                pillar.gz,
                ai.x,
                ai.z
              );
              ai.pathIdx = 0;
              ai.stepStuckTimer = 0;
            }
            aimHeadAt(
              cellToX(pillar.gx),
              baseOffset + (pillar.baseGy + pillar.count - 0.5) * b,
              cellToZ(pillar.gz),
              'move',
              false
            );
            const status = followPath(1.04, true);
            if (status === 'arrived' || status === 'no_path') {
              ai.mode = 'cleanup_pillar';
              ai.path = null;
              ai.chopPulse = 0;
              ai.actionCd = 0.24;
            }
          }
        } else if (ai.mode === 'cleanup_pillar') {
          if (pillar.count <= 0) {
            routeNextBuildStep();
          } else {
            const ptx = cellToX(pillar.gx);
            const ptz = cellToZ(pillar.gz);
            aimHeadAt(
              ptx,
              baseOffset + (pillar.baseGy + pillar.count - 0.5) * b,
              ptz,
              'deadzone',
              false
            );
            ai.chopPulse += aiDt;
            if (ai.chopPulse >= ai.actionCd) {
              ai.chopPulse = 0;
              ai.actionCd = 0.24;
              ai.swingAnim = 1;
              pillar.count -= 1;
              setPillarSlot(pillar.count, 0, -1000, 0, 0);
              spawnParticles(
                ptx,
                baseOffset + (pillar.baseGy + pillar.count + 0.5) * b,
                ptz,
                0xc49660,
                6,
                1.2,
                0.5
              );
              if (pillar.count <= 0) {
                routeNextBuildStep();
              }
            }
          }
        } else if (ai.mode === 'to_build') {
          const nextIdx = findNextUnbuiltIdx();
          if (nextIdx < 0) {
            ai.cabinCompleted = true;
            ai.mode = 'admire';
            ai.path = null;
            ai.timer = 0;
            ai.vy = 2.25;
          } else {
            const slot = cabinBlocks[nextIdx];
            if (!hasStockForSlot(slot) || slot.gy > 4 + MAX_VERT_REACH) {
              routeNextBuildStep();
            } else {
              ai.buildIdx = nextIdx;
              setHeldKind(slot.kind);
              if (!ai.path) {
                ai.path = findPathToAdjacent(
                  xToCell(ai.x),
                  zToCell(ai.z),
                  slot.gx,
                  slot.gz,
                  ai.x,
                  ai.z
                );
                ai.pathIdx = 0;
                ai.stepStuckTimer = 0;
              }
              aimHeadAt(slot.x, slot.y, slot.z, 'move', false);
              const status = followPath(1.06, true);
              if (status === 'arrived' || status === 'no_path') {
                ai.mode = 'building';
                ai.path = null;
                ai.timer = 0;
                ai.placeDur = 0.15 + Math.random() * 0.11;
                ai.burstCount = 0;
                ai.pauseTimer = 0;
                ai.strafeTimer = 0.35 + Math.random() * 0.3;
                ai.strafeDir = Math.random() < 0.5 ? 1 : -1;
                ai.swingAnim = 1;
                ai.crouchTarget = slot.y <= ai.y + 1.1 * b && Math.random() < 0.45 ? 1 : 0;
                if (slot.y > ai.y + 3 * b && ai.vy === 0 && Math.random() < 0.45) {
                  ai.vy = 1.9;
                }
                setCabinSlotScale(slot, 0.01);
                slot.built = true;
                if (ai.griefTargetIdx === ai.buildIdx) ai.griefTargetIdx = -1;
              }
            }
          }
        } else if (ai.mode === 'building') {
          const slot = cabinBlocks[ai.buildIdx];
          setHeldKind(slot.kind);
          if (ai.pauseTimer > 0) {
            ai.pauseTimer -= aiDt;
            ai.crouchTarget = isStandingOnPillar() ? 1 : 0;
            aimHeadAt(slot.x, slot.y, slot.z, 'deadzone', true);
            if (ai.pauseTimer <= 0) {
              ai.pauseTimer = 0;
              ai.timer = 0;
              const nextIdx = findNextUnbuiltIdx();
              if (nextIdx < 0) {
                routeNextBuildStep();
              } else {
                const nextSlot = cabinBlocks[nextIdx];
                if (!hasStockForSlot(nextSlot)) {
                  routeNextBuildStep();
                } else {
                  const pgx = xToCell(ai.x);
                  const pgz = zToCell(ai.z);
                  const onPillar = isStandingOnPillar();
                  const curStandGy = getCellTopGy(pgx, pgz) + 1;
                  const maxHoriz = onPillar ? 5.2 : 3.8;
                  if (Math.hypot(pgx - nextSlot.gx, pgz - nextSlot.gz) <= maxHoriz) {
                    if (nextSlot.gy <= curStandGy + MAX_VERT_REACH) {
                      ai.buildIdx = nextIdx;
                      ai.placeDur = 0.15 + Math.random() * 0.11;
                      ai.swingAnim = 1;
                      ai.crouchTarget =
                        onPillar || (nextSlot.y <= ai.y + 1.1 * b && Math.random() < 0.4) ? 1 : 0;
                      if (
                        !onPillar &&
                        nextSlot.y > ai.y + 3 * b &&
                        ai.vy === 0 &&
                        Math.random() < 0.4
                      ) {
                        ai.vy = 1.9;
                      }
                      setCabinSlotScale(nextSlot, 0.01);
                      nextSlot.built = true;
                      if (ai.griefTargetIdx === nextIdx) ai.griefTargetIdx = -1;
                    } else if (onPillar) {
                      ai.buildIdx = nextIdx;
                      pillar.targetCount = Math.min(
                        MAX_PILLAR_HEIGHT,
                        nextSlot.gy - (pillar.baseGy + MAX_VERT_REACH)
                      );
                      ai.mode = 'pillar_up';
                      ai.timer = 0;
                      ai.pillarPlacedMidJump = false;
                    } else {
                      routeNextBuildStep();
                    }
                  } else {
                    routeNextBuildStep();
                  }
                }
              }
            }
          } else {
            aimHeadAt(slot.x, slot.y, slot.z, 'deadzone', false);

            const onPillar = isStandingOnPillar();
            if (onPillar) {
              ai.crouchTarget = 1;
            } else {
              const bx = slot.x - ai.x;
              const bz = slot.z - ai.z;
              const bDist = Math.hypot(bx, bz) || 0.001;
              const tanX = (-bz / bDist) * ai.strafeDir;
              const tanZ = (bx / bDist) * ai.strafeDir;
              const strafeSpd = 0.24;
              const sgx = xToCell(ai.x + tanX * strafeSpd * aiDt);
              const sgz = zToCell(ai.z + tanZ * strafeSpd * aiDt);
              if (
                !isCellBlocked(sgx, sgz) &&
                getCellTopGy(sgx, sgz) === getCellTopGy(curGx, curGz)
              ) {
                tryMoveHorizontal(tanX * strafeSpd * aiDt, tanZ * strafeSpd * aiDt);
              }
              ai.strafeTimer -= aiDt;
              if (ai.strafeTimer <= 0) {
                ai.strafeTimer = 0.35 + Math.random() * 0.45;
                ai.strafeDir = -ai.strafeDir;
              }
            }

            ai.timer += aiDt;
            const pop = Math.min(1, ai.timer / ai.placeDur);
            setCabinSlotScale(slot, 1 - Math.pow(1 - pop, 3));

            if (ai.timer >= ai.placeDur) {
              setCabinSlotScale(slot, 1);
              spawnParticles(slot.x, slot.y, slot.z, slot.particleColor, 3, 0.8, 0.35);
              if (slot.resType === 'cobble') ai.cobbleStock = Math.max(0, ai.cobbleStock - 1);
              else if (slot.resType === 'glow') ai.glowStock = Math.max(0, ai.glowStock - 1);
              else ai.woodStock = Math.max(0, ai.woodStock - 1);
              ai.timer = 0;
              ai.burstCount += 1;

              const nextIdx = findNextUnbuiltIdx();
              if (nextIdx < 0) {
                routeNextBuildStep();
              } else {
                const nextSlot = cabinBlocks[nextIdx];
                if (!hasStockForSlot(nextSlot)) {
                  routeNextBuildStep();
                } else {
                  const pgx = xToCell(ai.x);
                  const pgz = zToCell(ai.z);
                  const curStandGy = getCellTopGy(pgx, pgz) + 1;
                  const maxHoriz = onPillar ? 5.2 : 3.8;
                  const maxBurst = 3 + (nextIdx % 3);
                  if (Math.hypot(pgx - nextSlot.gx, pgz - nextSlot.gz) <= maxHoriz) {
                    if (nextSlot.gy <= curStandGy + MAX_VERT_REACH) {
                      if (ai.burstCount >= maxBurst) {
                        ai.burstCount = 0;
                        ai.pauseTimer = 0.25 + Math.random() * 0.25;
                      } else {
                        ai.buildIdx = nextIdx;
                        ai.placeDur = 0.15 + Math.random() * 0.11;
                        ai.swingAnim = 1;
                        ai.crouchTarget =
                          onPillar || (nextSlot.y <= ai.y + 1.1 * b && Math.random() < 0.4)
                            ? 1
                            : 0;
                        if (
                          !onPillar &&
                          nextSlot.y > ai.y + 3 * b &&
                          ai.vy === 0 &&
                          Math.random() < 0.4
                        ) {
                          ai.vy = 1.9;
                        }
                        setCabinSlotScale(nextSlot, 0.01);
                        nextSlot.built = true;
                        if (ai.griefTargetIdx === nextIdx) ai.griefTargetIdx = -1;
                      }
                    } else if (onPillar) {
                      ai.buildIdx = nextIdx;
                      pillar.targetCount = Math.min(
                        MAX_PILLAR_HEIGHT,
                        nextSlot.gy - (pillar.baseGy + MAX_VERT_REACH)
                      );
                      ai.mode = 'pillar_up';
                      ai.timer = 0;
                      ai.pillarPlacedMidJump = false;
                    } else {
                      routeNextBuildStep();
                    }
                  } else {
                    routeNextBuildStep();
                  }
                }
              }
            }
          }
        } else if (ai.mode === 'admire') {
          ai.timer += aiDt;
          if (ai.timer < 0.85) {
            aimHeadAt(cellToX(11), baseOffset + 8.5 * b, cellToZ(8), 'face', true);
            ai.crouchTarget = 0;
          } else {
            aimHeadAt(_camLocal.x, _camLocal.y, _camLocal.z, 'face', false);
            if ((ai.timer > 0.9 && ai.timer < 1.08) || (ai.timer > 1.15 && ai.timer < 1.32)) {
              ai.crouchTarget = 1;
            } else {
              ai.crouchTarget = 0;
            }
            if (ai.timer > 1.35 && ai.timer < 1.45 && ai.vy === 0) {
              ai.vy = 2.42;
              ai.greetSwung = false;
            }
            if (!ai.greetSwung && ai.y > standFloorY + 0.04 && ai.vy < 0.55) {
              ai.swingAnim = 1;
              ai.greetSwung = true;
            }
          }
          if (ai.timer >= 2.3) {
            ai.crouchTarget = 0;
            ai.greetCd = 11 + Math.random() * 6;
            ai.mode = 'post_build_roam';
            ai.patrolIdx = 0;
            ai.path = null;
            ai.timer = 0;
            ai.actionCd = 1.2 + Math.random() * 1.4;
          }
        } else if (ai.mode === 'greet_user') {
          ai.timer += aiDt;
          aimHeadAt(_camLocal.x, _camLocal.y, _camLocal.z, 'face', false);
          if ((ai.timer > 0.08 && ai.timer < 0.28) || (ai.timer > 0.95 && ai.timer < 1.12)) {
            ai.crouchTarget = 1;
          } else {
            ai.crouchTarget = 0;
          }
          if (ai.greetHops === 0 && ai.timer >= 0.34 && ai.vy === 0) {
            ai.vy = 2.42;
            ai.greetHops = 1;
            ai.greetSwung = false;
          } else if (ai.greetHops === 1 && ai.timer >= 1.18 && ai.vy === 0) {
            ai.vy = 2.42;
            ai.greetHops = 2;
            ai.greetSwung = false;
          }
          if (!ai.greetSwung && ai.y > standFloorY + 0.04 && ai.vy < 0.55) {
            ai.swingAnim = 1;
            ai.greetSwung = true;
          }
          if (ai.timer >= 1.85) {
            ai.crouchTarget = 0;
            ai.greetCd = 11 + Math.random() * 6;
            if (!tryStartSignAction()) {
              if (ai.cabinCompleted && countUnbuilt() === 0) {
                ai.mode = 'post_build_roam';
                ai.path = null;
                ai.timer = 0;
                ai.actionCd = 1.2 + Math.random() * 1.4;
              } else {
                routeNextBuildStep();
              }
            }
          }
        } else if (ai.mode === 'to_sign_place') {
          const s = signs[ai.signIdx];
          if (!s || s.placed) {
            routeNextBuildStep();
          } else {
            if (!ai.path) {
              ai.path = findPathToAdjacent(xToCell(ai.x), zToCell(ai.z), s.gx, s.gz, ai.x, ai.z);
              ai.pathIdx = 0;
              ai.stepStuckTimer = 0;
            }
            aimHeadAt(s.x, s.y + 0.65 * b, s.z, 'move', false);
            const status = followPath(1.02, true);
            if (status === 'arrived' || status === 'no_path') {
              ensureSignSurface(s);
              s.placed = true;
              s.lines = [];
              s.isCreepy = false;
              renderSignCanvas(s.ctx, s.tex, sharedSignImg, [], false);
              s.group.visible = true;
              s.group.scale.setScalar(0.01);
              spawnParticles(s.x, s.y + 0.6 * b, s.z, 0xb98d56, 4, 0.85, 0.45);
              ai.swingAnim = 1;
              ai.mode = 'placing_sign';
              ai.path = null;
              ai.timer = 0;
              ai.signTyped = false;
              ai.signPendingCreepy = false;
              ai.pauseTimer = 0.75 + Math.random() * 0.45;
            }
          }
        } else if (ai.mode === 'placing_sign') {
          const s = signs[ai.signIdx];
          if (!s || !s.placed) {
            routeNextBuildStep();
          } else {
            ai.timer += aiDt;
            const pop = ai.timer < 0.18 ? 1 - Math.pow(1 - ai.timer / 0.18, 3) : 1;
            s.group.scale.setScalar(pop);
            if (!ai.signTyped) {
              aimHeadAt(s.x, s.y + 0.9 * b, s.z, 'deadzone', false);
              if (ai.timer >= ai.pauseTimer) {
                const isCreepy = Math.random() < 0.01;
                let chosen;
                if (isCreepy) {
                  chosen = CREEPY_SIGN_TEXTS[Math.floor(Math.random() * CREEPY_SIGN_TEXTS.length)];
                } else {
                  let normIdx = Math.floor(Math.random() * NORMAL_SIGN_TEXTS.length);
                  if (normIdx === ai.lastNormalSignIdx && NORMAL_SIGN_TEXTS.length > 1) {
                    normIdx = (normIdx + 1) % NORMAL_SIGN_TEXTS.length;
                  }
                  ai.lastNormalSignIdx = normIdx;
                  chosen = NORMAL_SIGN_TEXTS[normIdx];
                }
                s.lines = chosen;
                s.isCreepy = isCreepy;
                ensureSignSurface(s);
                renderSignCanvas(s.ctx, s.tex, sharedSignImg, s.lines, isCreepy);
                ai.signTyped = true;
                ai.signPendingCreepy = isCreepy;
                ai.timer = 0;
                ai.pauseTimer = isCreepy ? 0.95 : 0.35;
              }
            } else {
              if (ai.signPendingCreepy) {
                aimHeadAt(_camLocal.x, _camLocal.y, _camLocal.z, 'deadzone', false);
              } else {
                aimHeadAt(s.x, s.y + 0.9 * b, s.z, 'deadzone', true);
              }
              if (ai.timer >= ai.pauseTimer) {
                ai.signCd = 14 + Math.random() * 10;
                if (ai.cabinCompleted && countUnbuilt() === 0) {
                  ai.mode = 'post_build_roam';
                  ai.path = null;
                  ai.timer = 0;
                  ai.actionCd = 1.2 + Math.random() * 1.4;
                } else {
                  routeNextBuildStep();
                }
              }
            }
          }
        } else if (ai.mode === 'to_sign_break') {
          const s = signs[ai.signIdx];
          if (!s || !s.placed) {
            ai.signCd = 6;
            if (ai.cabinCompleted && countUnbuilt() === 0) {
              ai.mode = 'post_build_roam';
              ai.path = null;
            } else {
              routeNextBuildStep();
            }
          } else {
            if (!ai.path) {
              ai.path = findPathToAdjacent(xToCell(ai.x), zToCell(ai.z), s.gx, s.gz, ai.x, ai.z);
              ai.pathIdx = 0;
              ai.stepStuckTimer = 0;
            }
            aimHeadAt(s.x, s.y + 0.85 * b, s.z, 'move', false);
            const status = followPath(1.02, true);
            if (status === 'arrived' || status === 'no_path') {
              ai.mode = 'breaking_sign';
              ai.path = null;
              ai.timer = 0;
              ai.chopPulse = 0;
              ai.signChops = 0;
              ai.actionCd = 0.26;
            }
          }
        } else if (ai.mode === 'breaking_sign') {
          const s = signs[ai.signIdx];
          if (!s || !s.placed) {
            ai.signCd = 8;
            if (ai.cabinCompleted && countUnbuilt() === 0) {
              ai.mode = 'post_build_roam';
              ai.path = null;
            } else {
              routeNextBuildStep();
            }
          } else {
            aimHeadAt(s.x, s.y + 0.85 * b, s.z, 'deadzone', false);
            ai.chopPulse += aiDt;
            if (ai.chopPulse >= ai.actionCd) {
              ai.chopPulse = 0;
              ai.swingAnim = 1;
              ai.signChops += 1;
              spawnParticles(s.x, s.y + 0.85 * b, s.z, 0xb98d56, 5, 1.15, 0.5);
              if (ai.signChops >= 2) {
                s.placed = false;
                s.group.visible = false;
                s.group.scale.setScalar(0.001);
                spawnParticles(s.x, s.y + 0.8 * b, s.z, 0xb98d56, 9, 1.4, 0.65);
                ai.signCd = 10 + Math.random() * 8;
                if (ai.cabinCompleted && countUnbuilt() === 0) {
                  ai.mode = 'post_build_roam';
                  ai.path = null;
                  ai.timer = 0;
                  ai.actionCd = 1.2 + Math.random() * 1.4;
                } else {
                  routeNextBuildStep();
                }
              }
            }
          }
        } else if (ai.mode === 'post_build_roam') {
          if (countUnbuilt() > 0 || pillar.count > 0) {
            ai.crouchTarget = 0;
            routeNextBuildStep();
          } else {
            const [tgx, tgz] = patrolSpots[ai.patrolIdx];
            if (!ai.path) {
              ai.path = findPathToCell(xToCell(ai.x), zToCell(ai.z), tgx, tgz, ai.x, ai.z, true);
              ai.pathIdx = 0;
              ai.stepStuckTimer = 0;
              ai.pauseTimer = 0.78 + Math.random() * 0.14;
            }
            const rx = cellToX(tgx);
            const rz = cellToZ(tgz);
            const walkSpd = ai.pauseTimer > 0.5 ? ai.pauseTimer : 0.84;
            const status = followPath(walkSpd, true);
            if (status === 'moving') {
              ai.crouchTarget = 0;
              aimHeadAt(rx, getSurfaceY(rx, rz) + 0.25, rz, 'move', false);
            } else {
              ai.timer += aiDt;
              if (ai.lookLandmarkIdx < lookLandmarks.length) {
                const lm = lookLandmarks[ai.lookLandmarkIdx];
                aimHeadAt(lm[0], lm[1], lm[2], 'deadzone', true);
              } else {
                aimHeadAt(_camLocal.x, _camLocal.y, _camLocal.z, 'deadzone', false);
              }
              if (ai.timer > 0.35 && ai.timer < 0.75 && ai.patrolIdx % 3 === 1) {
                ai.crouchTarget = 1;
              } else {
                ai.crouchTarget = 0;
              }
              if (ai.timer >= ai.actionCd || status === 'no_path') {
                ai.crouchTarget = 0;
                ai.timer = 0;
                ai.actionCd = 1.2 + Math.random() * 1.4;
                ai.path = null;
                if (!tryStartSignAction()) {
                  if (ai.greetCd <= 0) {
                    ai.mode = 'greet_user';
                    ai.greetHops = 0;
                    ai.greetSwung = false;
                  } else if (countGrownTrees() >= 4 && Math.random() < 0.3) {
                    ai.treeIdx = findNearestGrownTreeIdx();
                    ai.mode = 'to_tree';
                  } else {
                    ai.patrolIdx = (ai.patrolIdx + 1) % patrolSpots.length;
                  }
                }
              }
            }
          }
        }

        if (!didMovePath && playerRig.visible) {
          const damp = Math.exp(-12 * aiDt);
          ai.vx *= damp;
          ai.vz *= damp;
          if (Math.hypot(ai.vx, ai.vz) > 0.002) {
            tryMoveHorizontal(ai.vx * aiDt, ai.vz * aiDt);
          } else {
            ai.vx = 0;
            ai.vz = 0;
          }
        }

        ai.crouch += (ai.crouchTarget - ai.crouch) * Math.min(1, aiDt * 14);

        const horizSpeed = Math.hypot(ai.vx, ai.vz);
        if (horizSpeed > 0.04) {
          ai.walkCycle += ((horizSpeed * aiDt) / b) * 2.85;
          const speedWeight = Math.min(1, horizSpeed / 0.85);
          legSwing = Math.sin(ai.walkCycle) * 0.58 * speedWeight;
          rightArmSwing = legSwing * 0.85;
          leftArmSwing = -legSwing * 0.85;
          walkY = Math.abs(Math.cos(ai.walkCycle)) * 0.012 * speedWeight;
        } else {
          const breathe = Math.sin(idleTime * 2.1) * 0.035;
          rightArmSwing = breathe;
          leftArmSwing = -breathe;
        }

        const showSignItem = ai.mode === 'to_sign_place' || ai.mode === 'placing_sign';
        const showHeldBlock =
          !showSignItem &&
          (ai.mode === 'to_build' ||
            ai.mode === 'building' ||
            ai.mode === 'to_pillar' ||
            ai.mode === 'pillar_up');
        const showPickaxe =
          !showSignItem && !showHeldBlock && (ai.mode === 'to_cave' || ai.mode === 'exit_cave');
        axeGroup.visible = !showSignItem && !showHeldBlock && !showPickaxe;
        pickaxeGroup.visible = showPickaxe;
        heldBlock.visible = showHeldBlock;
        signItemGroup.visible = showSignItem;
      }

      playerRig.position.set(ai.x, ai.y, ai.z);
      playerRig.rotation.y = ai.yaw;

      computeAgentNodes(
        legSwing,
        rightArmSwing,
        leftArmSwing,
        walkY,
        ai.crouch,
        ai.swingAnim,
        _targetNodes
      );

      if (!rag.active) {
        for (let i = 0; i < nodes.length; i++) {
          nodes[i].pos.copy(_targetNodes[i]);
          nodes[i].prev.copy(_targetNodes[i]);
        }
        syncMeshesFromNodes();
        return;
      }

      const elapsed = idleTime - rag.startTime;
      const dt = Math.min(0.025, Math.max(0.008, idleTime - rag.lastTime));
      rag.lastTime = idleTime;

      const physicsDur = 2.15;
      const returnDur = 0.72;

      if (rag.phase === 'physics') {
        const gravStep = -9.5 * dt * dt;
        const cosYaw = Math.cos(ai.yaw);
        const sinYaw = Math.sin(ai.yaw);
        const boundX = (halfX - 0.35) * b;
        const boundZ = (halfZ - 0.35) * b;

        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          const vx = (n.pos.x - n.prev.x) * 0.985;
          const vy = (n.pos.y - n.prev.y) * 0.985;
          const vz = (n.pos.z - n.prev.z) * 0.985;
          n.prev.copy(n.pos);
          n.pos.x += vx;
          n.pos.y += vy + gravStep;
          n.pos.z += vz;
        }

        for (let iter = 0; iter < 6; iter++) {
          for (let c = 0; c < constraints.length; c++) {
            const { a, b: bIdx, len } = constraints[c];
            const na = nodes[a].pos;
            const nb = nodes[bIdx].pos;
            _diff.subVectors(nb, na);
            const d = _diff.length() || 0.0001;
            const corr = ((d - len) / d) * 0.5;
            na.addScaledVector(_diff, corr);
            nb.addScaledVector(_diff, -corr);
          }

          _mid.addVectors(nodes[0].pos, nodes[1].pos).multiplyScalar(0.5);
          _diff.subVectors(nodes[4].pos, _mid);
          const hd = _diff.length() || 0.0001;
          if (hd < minHeadHipDist) {
            nodes[4].pos.addScaledVector(_diff, (minHeadHipDist - hd) / hd);
          }

          for (let i = 0; i < nodes.length; i++) {
            const n = nodes[i];
            let wx = ai.x + n.pos.x * cosYaw + n.pos.z * sinYaw;
            let wz = ai.z - n.pos.x * sinYaw + n.pos.z * cosYaw;

            if (wx < -boundX || wx > boundX || wz < -boundZ || wz > boundZ) {
              const cwx = Math.max(-boundX, Math.min(boundX, wx));
              const cwz = Math.max(-boundZ, Math.min(boundZ, wz));
              const dwx = cwx - ai.x;
              const dwz = cwz - ai.z;
              n.pos.x = dwx * cosYaw - dwz * sinYaw;
              n.pos.z = dwx * sinYaw + dwz * cosYaw;
              wx = cwx;
              wz = cwz;
            }

            const localFloorY = getSurfaceY(wx, wz) - ai.y + n.radius;
            if (n.pos.y < localFloorY) {
              n.pos.y = localFloorY;
              n.prev.x = n.pos.x - (n.pos.x - n.prev.x) * 0.8;
              n.prev.z = n.pos.z - (n.pos.z - n.prev.z) * 0.8;
            }
          }
        }

        syncMeshesFromNodes();

        if (elapsed >= physicsDur) {
          rag.phase = 'return';
          const hipLocalX = (nodes[0].pos.x + nodes[1].pos.x) * 0.5;
          const hipLocalZ = (nodes[0].pos.z + nodes[1].pos.z) * 0.5;
          const hipWX = ai.x + hipLocalX * cosYaw + hipLocalZ * sinYaw;
          const hipWZ = ai.z - hipLocalX * sinYaw + hipLocalZ * cosYaw;
          const hgx = xToCell(hipWX);
          const hgz = zToCell(hipWZ);

          let landX = ai.x;
          let landZ = ai.z;
          if ((cellFlags[cellIdx(hgx, hgz)] & BIT_WATER) !== 0) {
            spawnParticles(
              hipWX,
              getSurfaceY(hipWX, hipWZ) + 0.08,
              hipWZ,
              0x5ec4f5,
              10,
              1.25,
              0.55
            );
            const shore = nearestWalkableCell(hgx, hgz);
            landX = cellToX(shore.gx);
            landZ = cellToZ(shore.gz);
          } else if (!isCellBlocked(hgx, hgz)) {
            landX = hipWX;
            landZ = hipWZ;
          }

          const dxW = landX - ai.x;
          const dzW = landZ - ai.z;
          const newFloorY = getSurfaceY(landX, landZ);
          const dyW = newFloorY - ai.y;
          const shiftLocalX = dxW * cosYaw - dzW * sinYaw;
          const shiftLocalZ = dxW * sinYaw + dzW * cosYaw;
          ai.x = landX;
          ai.z = landZ;
          ai.y = newFloorY;
          ai.vy = 0;
          ai.path = null;
          playerRig.position.set(ai.x, ai.y, ai.z);
          for (let i = 0; i < nodes.length; i++) {
            nodes[i].pos.x -= shiftLocalX;
            nodes[i].pos.y -= dyW;
            nodes[i].pos.z -= shiftLocalZ;
          }

          ai.headYaw = 0;
          ai.headPitch = 0;
          for (let i = 0; i < nodes.length; i++) {
            _returnStart[i].copy(nodes[i].pos);
          }
        }
      } else {
        const rt = (elapsed - physicsDur) / returnDur;
        if (rt >= 1) {
          rag.active = false;
          return;
        }
        const ease = rt < 0.5 ? 2 * rt * rt : 1 - Math.pow(-2 * rt + 2, 2) / 2;
        for (let i = 0; i < nodes.length; i++) {
          nodes[i].pos.lerpVectors(_returnStart[i], _targetNodes[i], ease);
          nodes[i].prev.copy(nodes[i].pos);
        }
        syncMeshesFromNodes();
      }
    },
  };
}

/**
 * Intricate, fine-detail metallic FPGA / CPU Diagnostic Board (VHDE)
 * Merged static sub-meshes & instanced interactive controls + 7SD/LED state batching
 * reduce 203 meshes (207 draw calls) down to 16 meshes (~19 draw calls) with 0 visual change.
 */
const SEVEN_SEG_MAP = {
  0: [1, 1, 1, 1, 1, 1, 0],
  1: [0, 1, 1, 0, 0, 0, 0],
  2: [1, 1, 0, 1, 1, 0, 1],
  3: [1, 1, 1, 1, 0, 0, 1],
  4: [0, 1, 1, 0, 0, 1, 1],
  5: [1, 0, 1, 1, 0, 1, 1],
  6: [1, 0, 1, 1, 1, 1, 1],
  7: [1, 1, 1, 0, 0, 0, 0],
  8: [1, 1, 1, 1, 1, 1, 1],
  9: [1, 1, 1, 1, 0, 1, 1],
  A: [1, 1, 1, 0, 1, 1, 1],
  B: [0, 0, 1, 1, 1, 1, 1],
  C: [1, 0, 0, 1, 1, 1, 0],
  D: [0, 1, 1, 1, 1, 0, 1],
  E: [1, 0, 0, 1, 1, 1, 1],
  F: [1, 0, 0, 0, 1, 1, 1],
};
const HEX_DIGITS = '0123456789ABCDEF';

function buildVHDECore() {
  const root = new THREE.Group();
  const board = new THREE.Group();
  const boardSphere = new THREE.Sphere(new THREE.Vector3(0, 0.08, 0), 1.85);

  const pcbMat = silverMat(0.46, 0.72, 0x13171e);
  const rimMat = silverMat(0.22, 0.94, 0x8d99ab);
  const traceMat = silverMat(0.16, 0.96, 0x9aa6b8);
  const icMat = silverMat(0.38, 0.75, 0x1d222b);
  const ihsMat = silverMat(0.15, 0.96, 0xdce3ee);
  const chromeMat = silverMat(0.08, 0.99, 0xf7faff);
  const darkHousingMat = silverMat(0.45, 0.65, 0x181c24);

  // 1. Main PCB + merged metallic perimeter bezel
  const pcbW = 2.6;
  const pcbD = 1.95;
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(pcbW, 0.06, pcbD), pcbMat);
  pcb.castShadow = true;
  freezeStaticMesh(pcb);
  board.add(pcb);

  const bezelHGeo = new THREE.BoxGeometry(pcbW + 0.02, 0.065, 0.018);
  const bezelVGeo = new THREE.BoxGeometry(0.018, 0.065, pcbD + 0.02);
  const mergedRimGeo = mergeStaticGeometries([
    { geo: bezelHGeo, matrix: new THREE.Matrix4().makeTranslation(0, 0, -pcbD / 2) },
    { geo: bezelHGeo, matrix: new THREE.Matrix4().makeTranslation(0, 0, pcbD / 2) },
    { geo: bezelVGeo, matrix: new THREE.Matrix4().makeTranslation(-pcbW / 2, 0, 0) },
    { geo: bezelVGeo, matrix: new THREE.Matrix4().makeTranslation(pcbW / 2, 0, 0) },
  ]);
  bezelHGeo.dispose();
  bezelVGeo.dispose();
  const mergedRim = new THREE.Mesh(mergedRimGeo, rimMat);
  freezeStaticMesh(mergedRim);
  board.add(mergedRim);

  // Collect all static chrome, trace, ic, ihs, and dark-housing parts for batching
  const chromeParts = [];
  const traceParts = [];
  const icParts = [];
  const ihsParts = [];
  const housingParts = [];
  const tmpGeos = [];
  const regTmp = (g) => {
    tmpGeos.push(g);
    return g;
  };

  // Corner mounting screws / standoffs
  const screwGeo = regTmp(new THREE.CylinderGeometry(0.048, 0.048, 0.08, 16));
  const screwRingGeo = regTmp(new THREE.TorusGeometry(0.062, 0.01, 8, 20));
  const screwCoords = [
    [-pcbW / 2 + 0.13, -pcbD / 2 + 0.13],
    [pcbW / 2 - 0.13, -pcbD / 2 + 0.13],
    [-pcbW / 2 + 0.13, pcbD / 2 - 0.13],
    [pcbW / 2 - 0.13, pcbD / 2 - 0.13],
  ];
  for (let i = 0; i < screwCoords.length; i++) {
    const [sx, sz] = screwCoords[i];
    chromeParts.push({
      geo: screwGeo,
      matrix: new THREE.Matrix4().makeTranslation(sx, 0.015, sz),
    });
    const rm = new THREE.Matrix4().makeRotationX(Math.PI / 2);
    rm.setPosition(sx, 0.032, sz);
    traceParts.push({ geo: screwRingGeo, matrix: rm });
  }

  // 2. Central 48-pin QFP FPGA / CPU Package (offset 0.05, 0.03, -0.02)
  const icX = 0.05;
  const icY = 0.03;
  const icZ = -0.02;
  icParts.push({
    geo: regTmp(new THREE.BoxGeometry(0.68, 0.055, 0.68)),
    matrix: new THREE.Matrix4().makeTranslation(icX, icY + 0.03, icZ),
  });
  ihsParts.push({
    geo: regTmp(new THREE.BoxGeometry(0.46, 0.03, 0.46)),
    matrix: new THREE.Matrix4().makeTranslation(icX, icY + 0.068, icZ),
  });
  chromeParts.push(
    {
      geo: regTmp(new THREE.BoxGeometry(0.18, 0.01, 0.18)),
      matrix: new THREE.Matrix4().makeTranslation(icX, icY + 0.085, icZ),
    },
    {
      geo: regTmp(new THREE.CylinderGeometry(0.018, 0.018, 0.01, 12)),
      matrix: new THREE.Matrix4().makeTranslation(icX - 0.27, icY + 0.06, icZ - 0.27),
    }
  );

  const pinHGeo = regTmp(new THREE.BoxGeometry(0.065, 0.014, 0.016));
  const pinVGeo = regTmp(new THREE.BoxGeometry(0.016, 0.014, 0.065));
  for (let i = 0; i < 12; i++) {
    const offset = -0.275 + i * 0.05;
    chromeParts.push(
      {
        geo: pinHGeo,
        matrix: new THREE.Matrix4().makeTranslation(icX - 0.37, icY + 0.012, icZ + offset),
      },
      {
        geo: pinHGeo,
        matrix: new THREE.Matrix4().makeTranslation(icX + 0.37, icY + 0.012, icZ + offset),
      },
      {
        geo: pinVGeo,
        matrix: new THREE.Matrix4().makeTranslation(icX + offset, icY + 0.012, icZ - 0.37),
      },
      {
        geo: pinVGeo,
        matrix: new THREE.Matrix4().makeTranslation(icX + offset, icY + 0.012, icZ + 0.37),
      }
    );
  }

  // 3. Fine PCB Bus Traces & Solder Vias
  const traceHGeo = regTmp(new THREE.BoxGeometry(0.46, 0.006, 0.009));
  const traceHLGeo = regTmp(new THREE.BoxGeometry(0.36, 0.006, 0.009));
  const traceVGeo = regTmp(new THREE.BoxGeometry(0.009, 0.006, 0.36));
  const viaGeo = regTmp(new THREE.CylinderGeometry(0.012, 0.012, 0.008, 8));
  for (let i = 0; i < 10; i++) {
    const zOff = -0.24 + i * 0.052;
    traceParts.push({
      geo: traceHGeo,
      matrix: new THREE.Matrix4().makeTranslation(0.67, 0.032, zOff),
    });
    chromeParts.push({
      geo: viaGeo,
      matrix: new THREE.Matrix4().makeTranslation(0.91, 0.033, zOff),
    });
    if (i < 6) {
      traceParts.push({
        geo: traceHLGeo,
        matrix: new THREE.Matrix4().makeTranslation(-0.54, 0.032, zOff + 0.12),
      });
    }
    const xOff = -0.22 + i * 0.052;
    traceParts.push({
      geo: traceVGeo,
      matrix: new THREE.Matrix4().makeTranslation(xOff, 0.032, 0.54),
    });
  }

  // 7. PMOD / I2C / SPI 2x6 Pin Headers + USB/JTAG + Aux IC + SMDs
  const pmodBodyGeo = regTmp(new THREE.BoxGeometry(0.12, 0.09, 0.42));
  const pmodPinGeo = regTmp(new THREE.BoxGeometry(0.06, 0.012, 0.012));
  const pmodXs = [-1.22, 1.22];
  for (let k = 0; k < pmodXs.length; k++) {
    const px = pmodXs[k];
    housingParts.push({
      geo: pmodBodyGeo,
      matrix: new THREE.Matrix4().makeTranslation(px, 0.075, -0.02),
    });
    for (let p = 0; p < 6; p++) {
      chromeParts.push({
        geo: pmodPinGeo,
        matrix: new THREE.Matrix4().makeTranslation(
          px + (px < 0 ? -0.05 : 0.05),
          0.075,
          -0.17 + p * 0.068
        ),
      });
    }
  }

  ihsParts.push({
    geo: regTmp(new THREE.BoxGeometry(0.28, 0.11, 0.24)),
    matrix: new THREE.Matrix4().makeTranslation(0.32, 0.085, -0.84),
  });
  icParts.push({
    geo: regTmp(new THREE.BoxGeometry(0.24, 0.04, 0.16)),
    matrix: new THREE.Matrix4().makeTranslation(0.74, 0.05, -0.62),
  });
  housingParts.push({
    geo: regTmp(new THREE.BoxGeometry(0.84, 0.055, 0.34)),
    matrix: new THREE.Matrix4().makeTranslation(-0.68, 0.058, -0.58),
  });

  const smdGeo = regTmp(new THREE.BoxGeometry(0.045, 0.02, 0.022));
  const smdCoords = [
    [-0.45, -0.25], [-0.45, -0.18], [-0.45, -0.11],
    [0.52, -0.45], [0.52, -0.38], [0.58, -0.45],
    [-0.85, 0.22], [-0.75, 0.22], [-0.65, 0.22],
    [0.58, 0.35], [0.66, 0.35], [0.74, 0.35],
  ];
  for (let i = 0; i < smdCoords.length; i++) {
    chromeParts.push({
      geo: smdGeo,
      matrix: new THREE.Matrix4().makeTranslation(smdCoords[i][0], 0.04, smdCoords[i][1]),
    });
  }

  // Merge static 10 switch housings + 5 D-pad bases directly into mergedHousingMesh
  const swHousingTmpGeo = regTmp(new THREE.BoxGeometry(0.075, 0.045, 0.15));
  for (let i = 0; i < 10; i++) {
    housingParts.push({
      geo: swHousingTmpGeo,
      matrix: new THREE.Matrix4().makeTranslation(-0.9 + i * 0.2, 0.052, 0.74),
    });
  }
  const dpadCenter = { x: 0.88, z: -0.02 };
  const dpadOffsets = [
    [0, 0],
    [0, -0.17],
    [0, 0.17],
    [-0.17, 0],
    [0.17, 0],
  ];
  const btnBaseTmpGeo = regTmp(new THREE.BoxGeometry(0.11, 0.032, 0.11));
  for (let idx = 0; idx < 5; idx++) {
    housingParts.push({
      geo: btnBaseTmpGeo,
      matrix: new THREE.Matrix4().makeTranslation(
        dpadCenter.x + dpadOffsets[idx][0],
        0.046,
        dpadCenter.z + dpadOffsets[idx][1]
      ),
    });
  }

  const mergedChromeMesh = freezeStaticMesh(
    new THREE.Mesh(mergeStaticGeometries(chromeParts), chromeMat)
  );
  const mergedTraceMesh = freezeStaticMesh(
    new THREE.Mesh(mergeStaticGeometries(traceParts), traceMat)
  );
  const mergedIcMesh = freezeStaticMesh(new THREE.Mesh(mergeStaticGeometries(icParts), icMat));
  mergedIcMesh.castShadow = true;
  const mergedIhsMesh = freezeStaticMesh(new THREE.Mesh(mergeStaticGeometries(ihsParts), ihsMat));
  mergedIhsMesh.castShadow = true;
  const mergedHousingMesh = freezeStaticMesh(
    new THREE.Mesh(mergeStaticGeometries(housingParts), darkHousingMat)
  );
  mergedHousingMesh.castShadow = true;
  mergedHousingMesh.userData = { vhdeType: 'housing' };

  for (let i = 0; i < tmpGeos.length; i++) tmpGeos[i].dispose();
  board.add(
    mergedChromeMesh,
    mergedTraceMesh,
    mergedIcMesh,
    mergedIhsMesh,
    mergedHousingMesh
  );

  // 4. Working 4-Digit 7-Segment Display (32 segments batched into 2 InstancedMeshes!)
  const segGlass = new THREE.Mesh(
    new THREE.BoxGeometry(0.8, 0.006, 0.3),
    silverMat(0.12, 0.85, 0x0b0e14)
  );
  segGlass.position.set(-0.68, 0.086, -0.58);
  freezeStaticMesh(segGlass);
  board.add(segGlass);

  const segOnMat = new THREE.MeshStandardMaterial({
    color: 0xe6f2ff,
    emissive: 0x7cb8ff,
    emissiveIntensity: 2.0,
    roughness: 0.15,
  });
  const segOffMat = new THREE.MeshStandardMaterial({
    color: 0x262c36,
    emissive: 0x000000,
    emissiveIntensity: 0,
    roughness: 0.5,
  });

  const unitSegGeo = new THREE.BoxGeometry(1, 0.006, 1);
  const TOTAL_SEGS = 32; // 4 digits * (7 bars + 1 decimal point)
  const segOnInst = new THREE.InstancedMesh(unitSegGeo, segOnMat, TOTAL_SEGS);
  const segOffInst = new THREE.InstancedMesh(unitSegGeo, segOffMat, TOTAL_SEGS);
  segOnInst.boundingSphere = boardSphere;
  segOffInst.boundingSphere = boardSphere;
  board.add(segOnInst, segOffInst);

  const segLayout = [
    [0.088, 0.017, 0, -0.095],
    [0.017, 0.084, 0.048, -0.048],
    [0.017, 0.084, 0.048, 0.048],
    [0.088, 0.017, 0, 0.095],
    [0.017, 0.084, -0.048, 0.048],
    [0.017, 0.084, -0.048, -0.048],
    [0.088, 0.017, 0, 0],
    [0.018, 0.018, 0.072, 0.095], // decimal point (slot 7)
  ];
  const precompSegMatrices = new Float32Array(TOTAL_SEGS * 16);
  for (let d = 0; d < 4; d++) {
    const dx = -0.68 - 0.285 + d * 0.19;
    const dy = 0.091;
    const dz = -0.58;
    for (let s = 0; s < 8; s++) {
      const [sw, sd, ox, oz] = segLayout[s];
      const o = (d * 8 + s) * 16;
      precompSegMatrices[o] = sw;
      precompSegMatrices[o + 5] = 1;
      precompSegMatrices[o + 10] = sd;
      precompSegMatrices[o + 12] = dx + ox;
      precompSegMatrices[o + 13] = dy;
      precompSegMatrices[o + 14] = dz + oz;
      precompSegMatrices[o + 15] = 1;
    }
  }

  // 5. 10 Slide Switch Levers + 10 Status LEDs (all instanced!)
  const swLeverGeo = new THREE.BoxGeometry(0.042, 0.065, 0.048);
  const swLeverInst = new THREE.InstancedMesh(swLeverGeo, chromeMat, 10);
  swLeverInst.boundingSphere = boardSphere;
  swLeverInst.userData = { vhdeType: 'switch' };
  board.add(swLeverInst);

  const switchesOn = new Uint8Array(10);
  for (let i = 0; i < 10; i++) {
    const sx = -0.9 + i * 0.2;
    const isOn = i % 3 === 0 ? 1 : 0;
    switchesOn[i] = isOn;
    writeUniformInstance(
      swLeverInst.instanceMatrix.array,
      i,
      sx,
      0.085,
      isOn ? 0.715 : 0.765,
      1
    );
  }
  swLeverInst.instanceMatrix.needsUpdate = true;

  const ledGeo = new THREE.BoxGeometry(0.04, 0.022, 0.024);
  const ledOnMat = new THREE.MeshStandardMaterial({
    color: 0xdbe9ff,
    emissive: 0x7fb5ff,
    emissiveIntensity: 1.85,
    roughness: 0.2,
  });
  const ledOffMat = new THREE.MeshStandardMaterial({
    color: 0xdbe9ff,
    emissive: 0x7fb5ff,
    emissiveIntensity: 0.12,
    roughness: 0.2,
  });
  const ledOnInst = new THREE.InstancedMesh(ledGeo, ledOnMat, 10);
  const ledOffInst = new THREE.InstancedMesh(ledGeo, ledOffMat, 10);
  ledOnInst.boundingSphere = boardSphere;
  ledOffInst.boundingSphere = boardSphere;
  board.add(ledOnInst, ledOffInst);

  const precompLedMatrices = new Float32Array(10 * 16);
  for (let i = 0; i < 10; i++) {
    writeUniformInstance(precompLedMatrices, i, -0.9 + i * 0.2, 0.042, 0.58, 1);
  }

  // 6. 5-Button Tactile D-Pad Caps (instanced!)
  const btnCapGeo = new THREE.CylinderGeometry(0.034, 0.034, 0.038, 16);
  const dpadCapInst = new THREE.InstancedMesh(btnCapGeo, chromeMat, 5);
  dpadCapInst.boundingSphere = boardSphere;
  dpadCapInst.userData = { vhdeType: 'dpad' };
  board.add(dpadCapInst);

  const dpadActions = ['reset', 'inc', 'dec', 'prev', 'next'];
  const dpadPressTimes = new Float64Array(5).fill(-10);
  const dpadDepressed = new Uint8Array(5);

  for (let idx = 0; idx < 5; idx++) {
    const bx = dpadCenter.x + dpadOffsets[idx][0];
    const bz = dpadCenter.z + dpadOffsets[idx][1];
    writeUniformInstance(dpadCapInst.instanceMatrix.array, idx, bx, 0.072, bz, 1);
  }
  dpadCapInst.instanceMatrix.needsUpdate = true;

  const interactiveMeshes = [swLeverInst, dpadCapInst, mergedHousingMesh];
  const _vhdeHitLocal = new THREE.Vector3();

  board.rotation.set(0.72, -0.28, 0.08);
  board.position.y = 1.25;
  root.add(board);

  const HEX_PRESETS = [0x00fa, 0x12c5, 0x3f80, 0xc0de, 0xa7f2, 0xdead, 0xbeef];
  const state = {
    manualMode: false,
    hexValue: 0x12c5,
    presetIdx: 1,
    lastDisplayed: -1,
    lastLedMask: -1,
    lastLedManual: false,
    lastInteractTime: -100,
  };

  const applyHexTo7SD = (val) => {
    const clamped = ((val % 0x10000) + 0x10000) % 0x10000;
    if (clamped === state.lastDisplayed) return;
    state.lastDisplayed = clamped;

    let nOn = 0;
    let nOff = 0;
    const onArr = segOnInst.instanceMatrix.array;
    const offArr = segOffInst.instanceMatrix.array;

    for (let dIdx = 0; dIdx < 4; dIdx++) {
      const nib = (clamped >>> ((3 - dIdx) * 4)) & 0xf;
      const pattern = SEVEN_SEG_MAP[HEX_DIGITS[nib]];
      for (let sIdx = 0; sIdx < 8; sIdx++) {
        const isLit = sIdx === 7 ? dIdx === 1 : pattern[sIdx] === 1;
        const srcOff = (dIdx * 8 + sIdx) * 16;
        if (isLit) {
          onArr.set(precompSegMatrices.subarray(srcOff, srcOff + 16), nOn * 16);
          nOn++;
        } else {
          offArr.set(precompSegMatrices.subarray(srcOff, srcOff + 16), nOff * 16);
          nOff++;
        }
      }
    }

    segOnInst.count = nOn;
    segOffInst.count = nOff;
    segOnInst.visible = nOn > 0;
    segOffInst.visible = nOff > 0;
    if (nOn > 0) segOnInst.instanceMatrix.needsUpdate = true;
    if (nOff > 0) segOffInst.instanceMatrix.needsUpdate = true;
  };

  const applyLedMask = (mask, isManual) => {
    if (mask === state.lastLedMask && isManual === state.lastLedManual) return;
    state.lastLedMask = mask;
    state.lastLedManual = isManual;
    ledOnMat.emissiveIntensity = isManual ? 2.0 : 1.85;

    let nOn = 0;
    let nOff = 0;
    const onArr = ledOnInst.instanceMatrix.array;
    const offArr = ledOffInst.instanceMatrix.array;
    for (let i = 0; i < 10; i++) {
      const bitOn = (mask >>> (9 - i)) & 1;
      const srcOff = i * 16;
      if (bitOn) {
        onArr.set(precompLedMatrices.subarray(srcOff, srcOff + 16), nOn * 16);
        nOn++;
      } else {
        offArr.set(precompLedMatrices.subarray(srcOff, srcOff + 16), nOff * 16);
        nOff++;
      }
    }
    ledOnInst.count = nOn;
    ledOffInst.count = nOff;
    ledOnInst.visible = nOn > 0;
    ledOffInst.visible = nOff > 0;
    if (nOn > 0) ledOnInst.instanceMatrix.needsUpdate = true;
    if (nOff > 0) ledOffInst.instanceMatrix.needsUpdate = true;
  };

  const syncSwitchValue = () => {
    let bits = 0;
    for (let i = 0; i < 10; i++) {
      if (switchesOn[i]) bits |= 1 << (9 - i);
    }
    state.hexValue = bits;
    state.manualMode = true;
  };

  return {
    root,
    interactiveMeshes,
    getManualResumeDelayMs: (idleTime) => {
      if (!state.manualMode) return 0;
      const since = idleTime - state.lastInteractTime;
      if (since >= 0.65 && since < 10 && Math.abs(board.position.y - 1.25) < 0.0004) {
        return Math.max(16, (10 - since) * 1000 + 8);
      }
      return 0;
    },
    handleInteract: (hit, now) => {
      let type = hit?.object?.userData?.vhdeType;
      let idx = hit?.instanceId;
      if (type === 'housing' && hit.point) {
        board.worldToLocal(_vhdeHitLocal.copy(hit.point));
        const lx = _vhdeHitLocal.x;
        const lz = _vhdeHitLocal.z;
        if (Math.abs(lz - 0.74) <= 0.085) {
          const cand = Math.round((lx + 0.9) / 0.2);
          if (cand >= 0 && cand < 10 && Math.abs(lx - (-0.9 + cand * 0.2)) <= 0.045) {
            type = 'switch';
            idx = cand;
          }
        }
        if (type === 'housing') {
          for (let b = 0; b < 5; b++) {
            if (
              Math.abs(lx - (dpadCenter.x + dpadOffsets[b][0])) <= 0.06 &&
              Math.abs(lz - (dpadCenter.z + dpadOffsets[b][1])) <= 0.06
            ) {
              type = 'dpad';
              idx = b;
              break;
            }
          }
        }
      }
      if ((type !== 'switch' && type !== 'dpad') || idx === undefined) return;
      state.manualMode = true;
      state.lastInteractTime = now;
      if (type === 'switch' && idx >= 0 && idx < 10) {
        switchesOn[idx] = switchesOn[idx] ? 0 : 1;
        writeUniformInstance(
          swLeverInst.instanceMatrix.array,
          idx,
          -0.9 + idx * 0.2,
          0.085,
          switchesOn[idx] ? 0.715 : 0.765,
          1
        );
        swLeverInst.instanceMatrix.needsUpdate = true;
        syncSwitchValue();
      } else if (type === 'dpad' && idx >= 0 && idx < 5) {
        dpadPressTimes[idx] = now;
        const action = dpadActions[idx];
        if (action === 'inc') state.hexValue = (state.hexValue + 1) & 0xffff;
        else if (action === 'dec') state.hexValue = (state.hexValue - 1) & 0xffff;
        else if (action === 'reset') state.hexValue = 0;
        else if (action === 'next') {
          state.presetIdx = (state.presetIdx + 1) % HEX_PRESETS.length;
          state.hexValue = HEX_PRESETS[state.presetIdx];
        } else if (action === 'prev') {
          state.presetIdx = (state.presetIdx - 1 + HEX_PRESETS.length) % HEX_PRESETS.length;
          state.hexValue = HEX_PRESETS[state.presetIdx];
        }
      }
    },
    setPose: (phase, idleTime) => {
      const sinceInteract = idleTime - state.lastInteractTime;
      if (sinceInteract < 10) {
        board.position.y += (1.25 - board.position.y) * 0.15;
      } else {
        const resumeBlend = Math.min(1, (sinceInteract - 10) / 1.5);
        const targetY = 1.25 + Math.sin(idleTime * 0.88) * 0.025 * resumeBlend;
        board.position.y += (targetY - board.position.y) * 0.15;
      }
      board.rotation.y = -0.28 + phase * 0.38;

      let capDirty = false;
      for (let idx = 0; idx < 5; idx++) {
        const elapsed = idleTime - dpadPressTimes[idx];
        const wantDown = elapsed >= 0 && elapsed < 0.16 ? 1 : 0;
        if (wantDown !== dpadDepressed[idx]) {
          dpadDepressed[idx] = wantDown;
          writeUniformInstance(
            dpadCapInst.instanceMatrix.array,
            idx,
            dpadCenter.x + dpadOffsets[idx][0],
            wantDown ? 0.058 : 0.072,
            dpadCenter.z + dpadOffsets[idx][1],
            1
          );
          capDirty = true;
        }
      }
      if (capDirty) dpadCapInst.instanceMatrix.needsUpdate = true;

      if (state.manualMode) {
        applyHexTo7SD(state.hexValue);
        applyLedMask(state.hexValue & 0x3ff, true);
      } else {
        const frameIdx = Math.floor(idleTime * 1.15 + Math.abs(phase) * 8) % HEX_PRESETS.length;
        applyHexTo7SD(HEX_PRESETS[frameIdx]);
        let waveMask = 0;
        for (let idx = 0; idx < 10; idx++) {
          if (Math.sin(idleTime * 3.2 - idx * 0.65) > 0.35) {
            waveMask |= 1 << (9 - idx);
          }
        }
        applyLedMask(waveMask, false);
      }
    },
  };
}

/**
 * Voxel Destruction: Rodin's "The Thinker" surface-voxel sculpture rendered via a single InstancedMesh.
 * Optimizations: zero-object typed-array grid decode, O(1) swap-pop active debris array,
 * direct column-major Float32Array matrix writes, 512x faster 3D Amanatides-Woo DDA raycasting,
 * and 0-FPS idle sleep when intact or settled.
 */
function buildVoxelExplosion(isMobile) {
  const root = new THREE.Group();
  const silver = silverMat(0.28, 0.88, 0xffffff);

  const resolution = isMobile ? 32 : 48;
  const targetHeight = 2.6;
  const { count, gridCoords, rowOffsets } = getThinkerVoxelGrid(resolution);
  const v = targetHeight / resolution;
  const half = resolution / 2;

  const cubeGeo = new THREE.BoxGeometry(v, v, v);
  const instancedMesh = new THREE.InstancedMesh(cubeGeo, silver, count);
  instancedMesh.castShadow = true;
  instancedMesh.receiveShadow = true;
  instancedMesh.frustumCulled = false;
  root.add(instancedMesh);

  const restX = new Float32Array(count);
  const restY = new Float32Array(count);
  const restZ = new Float32Array(count);
  const posX = new Float32Array(count);
  const posY = new Float32Array(count);
  const posZ = new Float32Array(count);
  const velX = new Float32Array(count);
  const velY = new Float32Array(count);
  const velZ = new Float32Array(count);
  const rotX = new Float32Array(count);
  const rotY = new Float32Array(count);
  const rotZ = new Float32Array(count);
  const vRotX = new Float32Array(count);
  const vRotY = new Float32Array(count);
  const vRotZ = new Float32Array(count);
  const exploded = new Uint8Array(count);
  const settled = new Uint8Array(count);
  const activeIndices = new Uint16Array(count);
  let activeCount = 0;
  let anyExploded = false;

  const floorY = v * 0.5;
  let lastPoseTime = 0;

  const matArr = instancedMesh.instanceMatrix.array;
  const colorArr = new Float32Array(count * 3);
  const tint = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const go = i * 3;
    const px = (gridCoords[go] - half + 0.5) * v;
    const py = (gridCoords[go + 1] + 0.5) * v;
    const pz = (gridCoords[go + 2] - half + 0.5) * v;

    restX[i] = px;
    restY[i] = py;
    restZ[i] = pz;
    posX[i] = px;
    posY[i] = py;
    posZ[i] = pz;

    writeUniformInstance(matArr, i, px, py, pz, 1);

    const heightShade = 0.62 + Math.min(1, py / 2.6) * 0.32;
    const radialDist = Math.hypot(px, pz);
    const ao = Math.min(1, 0.72 + radialDist * 0.35);
    const lum = Math.min(0.95, heightShade * ao);
    tint.setRGB(lum * 0.94, lum * 0.96, lum);
    colorArr[go] = tint.r;
    colorArr[go + 1] = tint.g;
    colorArr[go + 2] = tint.b;
  }
  instancedMesh.instanceColor = new THREE.InstancedBufferAttribute(colorArr, 3);
  instancedMesh.instanceMatrix.needsUpdate = true;

  const _ddaInvMat = new THREE.Matrix4();
  const _ddaRay = new THREE.Ray();

  return {
    root,
    instancedMesh,
    isAnimating: () => activeCount > 0,
    raycastIntact: (worldRay, outLocalHit) => {
      _ddaInvMat.copy(root.matrixWorld).invert();
      _ddaRay.copy(worldRay).applyMatrix4(_ddaInvMat);

      const invV = 1 / v;
      const ox = _ddaRay.origin.x * invV + half;
      const oy = _ddaRay.origin.y * invV;
      const oz = _ddaRay.origin.z * invV + half;
      const dx = _ddaRay.direction.x * invV;
      const dy = _ddaRay.direction.y * invV;
      const dz = _ddaRay.direction.z * invV;

      let tMin = 0;
      let tMax = Infinity;
      for (let a = 0; a < 3; a++) {
        const o = a === 0 ? ox : a === 1 ? oy : oz;
        const d = a === 0 ? dx : a === 1 ? dy : dz;
        if (Math.abs(d) < 1e-9) {
          if (o < 0 || o > resolution) return false;
        } else {
          let t1 = -o / d;
          let t2 = (resolution - o) / d;
          if (t1 > t2) {
            const tmp = t1;
            t1 = t2;
            t2 = tmp;
          }
          if (t1 > tMin) tMin = t1;
          if (t2 < tMax) tMax = t2;
          if (tMin > tMax) return false;
        }
      }

      let tCur = tMin;
      const tStart = tCur + 1e-5;
      let gx = Math.max(0, Math.min(resolution - 1, Math.floor(ox + dx * tStart)));
      let gy = Math.max(0, Math.min(resolution - 1, Math.floor(oy + dy * tStart)));
      let gz = Math.max(0, Math.min(resolution - 1, Math.floor(oz + dz * tStart)));

      const stepX = dx >= 0 ? 1 : -1;
      const stepY = dy >= 0 ? 1 : -1;
      const stepZ = dz >= 0 ? 1 : -1;

      const tDeltaX = Math.abs(dx) < 1e-9 ? Infinity : Math.abs(1 / dx);
      const tDeltaY = Math.abs(dy) < 1e-9 ? Infinity : Math.abs(1 / dy);
      const tDeltaZ = Math.abs(dz) < 1e-9 ? Infinity : Math.abs(1 / dz);

      let tMaxX = Math.abs(dx) < 1e-9 ? Infinity : ((dx >= 0 ? gx + 1 : gx) - ox) / dx;
      let tMaxY = Math.abs(dy) < 1e-9 ? Infinity : ((dy >= 0 ? gy + 1 : gy) - oy) / dy;
      let tMaxZ = Math.abs(dz) < 1e-9 ? Infinity : ((dz >= 0 ? gz + 1 : gz) - oz) / dz;

      const maxSteps = resolution * 3 + 4;
      for (let step = 0; step < maxSteps; step++) {
        const row = gx * resolution + gy;
        const rStart = rowOffsets[row];
        const rEnd = rowOffsets[row + 1];
        for (let k = rStart; k < rEnd; k++) {
          const zVal = gridCoords[k * 3 + 2];
          if (zVal === gz) {
            if (!exploded[k]) {
              outLocalHit.copy(_ddaRay.origin).addScaledVector(_ddaRay.direction, tCur);
              return true;
            }
            break;
          }
          if (zVal > gz) break;
        }

        if (tMaxX < tMaxY) {
          if (tMaxX < tMaxZ) {
            tCur = tMaxX;
            tMaxX += tDeltaX;
            gx += stepX;
            if (gx < 0 || gx >= resolution) break;
          } else {
            tCur = tMaxZ;
            tMaxZ += tDeltaZ;
            gz += stepZ;
            if (gz < 0 || gz >= resolution) break;
          }
        } else if (tMaxY < tMaxZ) {
          tCur = tMaxY;
          tMaxY += tDeltaY;
          gy += stepY;
          if (gy < 0 || gy >= resolution) break;
        } else {
          tCur = tMaxZ;
          tMaxZ += tDeltaZ;
          gz += stepZ;
          if (gz < 0 || gz >= resolution) break;
        }
      }
      return false;
    },
    triggerChunkExplosion: (hitLocalPos, now) => {
      const blastRadius = 0.28;
      const blastRadiusSq = blastRadius * blastRadius;
      const hx = hitLocalPos.x;
      const hy = hitLocalPos.y;
      const hz = hitLocalPos.z;
      let triggered = false;
      if (activeCount === 0) lastPoseTime = now;

      for (let i = 0; i < count; i++) {
        if (exploded[i]) continue;
        const dx = restX[i] - hx;
        if (dx > blastRadius || dx < -blastRadius) continue;
        const dy = restY[i] - hy;
        if (dy > blastRadius || dy < -blastRadius) continue;
        const dz = restZ[i] - hz;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq <= blastRadiusSq) {
          const d = Math.sqrt(dSq);
          exploded[i] = 1;
          settled[i] = 0;
          activeIndices[activeCount++] = i;
          posX[i] = restX[i];
          posY[i] = restY[i];
          posZ[i] = restZ[i];
          rotX[i] = 0;
          rotY[i] = 0;
          rotZ[i] = 0;

          let vx = dx;
          let vy = dy;
          let vz = dz;
          if (dSq < 0.0005) {
            vx = Math.sin(i * 1.7);
            vy = 0.6;
            vz = 0.8;
          }
          vx += Math.sin(i * 1.7) * 0.25;
          vy += Math.cos(i * 2.3) * 0.18 + 0.32;
          vz += Math.sin(i * 3.1) * 0.35 + (i % 3 === 0 ? 0.45 : 0.16);
          const len = Math.hypot(vx, vy, vz) || 1;
          const speed = 1.7 + (1 - d / blastRadius) * 2.1 + ((i * 13) % 7) * 0.18;

          velX[i] = (vx / len) * speed;
          velY[i] = (vy / len) * speed + 1.1;
          velZ[i] = (vz / len) * speed;
          vRotX[i] = Math.sin(i * 1.7) * 5.2;
          vRotY[i] = Math.cos(i * 2.3) * 5.8;
          vRotZ[i] = Math.sin(i * 3.1) * 4.6;
          triggered = true;
        }
      }

      if (triggered) anyExploded = true;
      return triggered;
    },
    resetOffsets: () => {
      if (!anyExploded) return;
      anyExploded = false;
      activeCount = 0;
      exploded.fill(0);
      settled.fill(0);
      for (let i = 0; i < count; i++) {
        posX[i] = restX[i];
        posY[i] = restY[i];
        posZ[i] = restZ[i];
        rotX[i] = 0;
        rotY[i] = 0;
        rotZ[i] = 0;
        writeUniformInstance(matArr, i, restX[i], restY[i], restZ[i], 1);
      }
      instancedMesh.instanceMatrix.needsUpdate = true;
    },
    setPose: (phase, idleTime) => {
      root.rotation.y = -1.25 + phase * 0.3;
      const dt = Math.min(0.033, Math.max(0.001, idleTime - lastPoseTime));
      lastPoseTime = idleTime;
      if (activeCount === 0) return;

      const gravity = 8.5;
      let k = 0;
      while (k < activeCount) {
        const i = activeIndices[k];

        velY[i] -= gravity * dt;
        posX[i] += velX[i] * dt;
        posY[i] += velY[i] * dt;
        posZ[i] += velZ[i] * dt;

        rotX[i] += vRotX[i] * dt;
        rotY[i] += vRotY[i] * dt;
        rotZ[i] += vRotZ[i] * dt;

        if (posY[i] <= floorY) {
          posY[i] = floorY;
          if (velY[i] < -0.45) {
            velY[i] = -velY[i] * 0.36;
            velX[i] *= 0.78;
            velZ[i] *= 0.78;
            vRotX[i] *= 0.7;
            vRotY[i] *= 0.7;
            vRotZ[i] *= 0.7;
          } else {
            velY[i] = 0;
            velX[i] *= 0.88;
            velZ[i] *= 0.88;
            vRotX[i] *= 0.84;
            vRotY[i] *= 0.84;
            vRotZ[i] *= 0.84;
            if (Math.hypot(velX[i], velZ[i]) < 0.06 && Math.abs(vRotX[i]) < 0.15) {
              settled[i] = 1;
            }
          }
        }

        // Direct XYZ intrinsic Euler -> column-major Matrix4 write (matches THREE.Object3D 'XYZ')
        const a = rotX[i];
        const bAng = rotY[i];
        const c = rotZ[i];
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const cb = Math.cos(bAng);
        const sb = Math.sin(bAng);
        const cc = Math.cos(c);
        const sc = Math.sin(c);

        const ce = ca * cc;
        const cf = ca * sc;
        const de = sa * cc;
        const df = sa * sc;

        const o = i * 16;
        matArr[o] = cb * cc;
        matArr[o + 1] = cf + de * sb;
        matArr[o + 2] = df - ce * sb;
        matArr[o + 3] = 0;
        matArr[o + 4] = -cb * sc;
        matArr[o + 5] = ce - df * sb;
        matArr[o + 6] = de + cf * sb;
        matArr[o + 7] = 0;
        matArr[o + 8] = sb;
        matArr[o + 9] = -sa * cb;
        matArr[o + 10] = ca * cb;
        matArr[o + 11] = 0;
        matArr[o + 12] = posX[i];
        matArr[o + 13] = posY[i];
        matArr[o + 14] = posZ[i];
        matArr[o + 15] = 1;

        if (settled[i]) {
          activeIndices[k] = activeIndices[--activeCount];
        } else {
          k++;
        }
      }

      instancedMesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/**
 * Procedural metallic 3D animal geometry builder: merges all rigid sub-parts of an animal
 * into ONE single indexed BufferGeometry (1 draw call per animal, cached by animal name!).
 */
const _animalEuler = new THREE.Euler();
const _animalQuat = new THREE.Quaternion();
const _animalPos = new THREE.Vector3();
const _animalScale = new THREE.Vector3();

function createAnimalGeometryFactory() {
  const prims = {
    dodec: new THREE.DodecahedronGeometry(1, 0),
    box: new THREE.BoxGeometry(1, 1, 1),
    cone4: new THREE.ConeGeometry(1, 1, 4),
    cone5: new THREE.ConeGeometry(1, 1, 5),
    cone6: new THREE.ConeGeometry(1, 1, 6),
    sphere: new THREE.SphereGeometry(1, 7, 7),
    fan: new THREE.CylinderGeometry(0.22, 0.05, 0.03, 7, 1, false, 0, Math.PI),
  };
  const cylCache = new Map();
  const mergedCache = new Map();

  const getCyl = (rTop, rBot, segs) => {
    const key = `${rTop.toFixed(4)}_${rBot.toFixed(4)}_${segs}`;
    let g = cylCache.get(key);
    if (!g) {
      g = new THREE.CylinderGeometry(rTop, rBot, 1, segs);
      cylCache.set(key, g);
    }
    return g;
  };

  const addPart = (parts, geo, px, py, pz, rx, ry, rz, sx, sy, sz, rootScale) => {
    _animalPos.set(px * rootScale, py * rootScale, pz * rootScale);
    _animalEuler.set(rx, ry, rz);
    _animalQuat.setFromEuler(_animalEuler);
    _animalScale.set(sx * rootScale, sy * rootScale, sz * rootScale);
    const matrix = new THREE.Matrix4().compose(_animalPos, _animalQuat, _animalScale);
    parts.push({ geo, matrix });
  };

  const getAnimalGeometry = (animalName) => {
    const found = findAnimal(animalName);
    const cacheKey = found ? found.name : '__default__';
    let cached = mergedCache.get(cacheKey);
    if (cached) return cached;

    const t = found?.traits || { arch: 'quadruped', ears: 'pointed', tail: 'long', scale: 0.9 };
    const rs = t.scale || 1;
    const bs = t.bodyScale || [1.2, 0.85, 0.85];
    const legScale = t.legScale ?? 1;
    const neckScale = t.neckScale ?? 1;
    const arch = t.arch || 'quadruped';
    const parts = [];

    if (arch === 'serpent') {
      for (let s = 0; s < 6; s++) {
        const r = 0.085 - s * 0.01;
        addPart(
          parts,
          prims.dodec,
          0.18 - s * 0.11,
          0.09 + (s === 0 ? 0.12 : 0),
          Math.sin(s * 1.1) * 0.09,
          0,
          0,
          0,
          r,
          r,
          r,
          rs
        );
      }
      addPart(parts, prims.dodec, 0.28, 0.25, 0, 0, 0, 0, 0.13, 0.08, 0.09, rs);
      if (t.hood) {
        addPart(parts, prims.box, 0.22, 0.22, 0, 0, 0, 0, 0.05, 0.16, 0.22, rs);
      }
    } else if (arch === 'aquatic') {
      const bodyY = 0.26;
      addPart(
        parts,
        prims.dodec,
        0,
        bodyY,
        0,
        0,
        0,
        0,
        0.2 * bs[0] * 1.15,
        0.2 * bs[1] * 0.85,
        0.2 * bs[2] * 0.85,
        rs
      );
      addPart(parts, prims.cone4, -0.24 * bs[0], bodyY, 0, 0, 0, Math.PI / 2, 0.1, 0.18, 0.1, rs);
      if (t.dorsal) {
        addPart(parts, prims.cone4, -0.02, bodyY + 0.2 * bs[1], 0, 0, 0, 0, 0.06, 0.18, 0.06, rs);
      }
      if (t.snout === 'long') {
        addPart(
          parts,
          prims.cone5,
          0.26 * bs[0],
          bodyY,
          0,
          0,
          0,
          -Math.PI / 2,
          0.045,
          0.16,
          0.045,
          rs
        );
      }
      if (t.horn === 'spiral') {
        addPart(
          parts,
          prims.cone6,
          0.38 * bs[0],
          bodyY + 0.03,
          0,
          0,
          0,
          -Math.PI / 2,
          0.025,
          0.34,
          0.025,
          rs
        );
      }
      if (t.tentacles) {
        const tentGeo = getCyl(0.024, 0.012, 5);
        for (let k = 0; k < 6; k++) {
          const ang = (k * Math.PI * 2) / 6;
          addPart(
            parts,
            tentGeo,
            Math.cos(ang) * 0.12,
            0.11,
            Math.sin(ang) * 0.12,
            Math.sin(ang) * 0.35,
            0,
            -Math.cos(ang) * 0.35,
            1,
            0.22,
            1,
            rs
          );
        }
      }
    } else if (arch === 'bird') {
      const legH = 0.18 * legScale;
      const bodyY = legH + 0.12;
      addPart(
        parts,
        prims.dodec,
        0,
        bodyY,
        0,
        0,
        0,
        0,
        0.16 * bs[0],
        0.16 * bs[1] * 0.9,
        0.16 * bs[2] * 0.85,
        rs
      );
      const legGeo = getCyl(0.02, 0.016, 5);
      addPart(parts, legGeo, 0, legH * 0.5, 0.06, 0, 0, 0, 1, legH, 1, rs);
      addPart(parts, legGeo, 0, legH * 0.5, -0.06, 0, 0, 0, 1, legH, 1, rs);

      const headY = bodyY + 0.12 + 0.1 * neckScale;
      const headX = 0.14 + (neckScale > 1.3 ? 0.06 : 0);
      if (neckScale > 1.1) {
        addPart(
          parts,
          getCyl(0.032, 0.042, 6),
          0.11,
          (bodyY + headY) * 0.5,
          0,
          0,
          0,
          -0.25,
          1,
          0.14 * neckScale,
          1,
          rs
        );
      }
      addPart(parts, prims.dodec, headX, headY, 0, 0, 0, 0, 0.095, 0.095, 0.095, rs);

      if (t.beak !== 'none') {
        const beakLen = t.beak === 'long' ? 0.18 : t.beak === 'flat' ? 0.12 : 0.09;
        addPart(
          parts,
          prims.cone4,
          headX + 0.09 + beakLen * 0.35,
          headY - 0.01,
          0,
          0,
          0,
          -Math.PI / 2,
          0.035,
          beakLen,
          0.035,
          rs
        );
      }

      const wingSpan = t.wings === 'wide' ? 0.28 : t.wings === 'short' ? 0.12 : 0.2;
      addPart(
        parts,
        prims.box,
        -0.02,
        bodyY + 0.04,
        -(0.12 + wingSpan * 0.42),
        0.25,
        0,
        0,
        0.18,
        0.025,
        wingSpan,
        rs
      );
      addPart(
        parts,
        prims.box,
        -0.02,
        bodyY + 0.04,
        0.12 + wingSpan * 0.42,
        -0.25,
        0,
        0,
        0.18,
        0.025,
        wingSpan,
        rs
      );

      if (t.crest) {
        addPart(parts, prims.cone4, headX - 0.01, headY + 0.1, 0, 0, 0, 0, 0.03, 0.1, 0.03, rs);
      }
      if (t.tail === 'fan') {
        addPart(parts, prims.fan, -0.2, bodyY + 0.1, 0, 0, Math.PI / 2, Math.PI / 2, 1, 1, 1, rs);
      }
    } else if (arch === 'biped') {
      addPart(
        parts,
        prims.dodec,
        0,
        0.28,
        0,
        0,
        0,
        0,
        0.18 * 0.95 * bs[0],
        0.18 * 1.25 * bs[1],
        0.18 * 0.9 * bs[2],
        rs
      );
      addPart(parts, prims.dodec, 0.05, 0.5, 0, 0, 0, 0, 0.12, 0.12, 0.12, rs);
      const legGeo = getCyl(0.038, 0.03, 6);
      addPart(parts, legGeo, 0, 0.1, 0.08, 0, 0, 0, 1, 0.2, 1, rs);
      addPart(parts, legGeo, 0, 0.1, -0.08, 0, 0, 0, 1, 0.2, 1, rs);
      if (t.tail === 'thick' || t.tail === 'long') {
        addPart(parts, getCyl(0.04, 0.018, 6), -0.18, 0.16, 0, 0, 0, 1.0, 1, 0.28, 1, rs);
      }
      if (t.ears === 'tall') {
        addPart(parts, prims.cone5, 0.04, 0.62, 0.07, 0, 0, 0, 0.035, 0.16, 0.035, rs);
        addPart(parts, prims.cone5, 0.04, 0.62, -0.07, 0, 0, 0, 0.035, 0.16, 0.035, rs);
      } else if (t.ears === 'round') {
        addPart(parts, prims.sphere, 0.04, 0.62, 0.07, 0, 0, 0, 0.045, 0.045, 0.045, rs);
        addPart(parts, prims.sphere, 0.04, 0.62, -0.07, 0, 0, 0, 0.045, 0.045, 0.045, rs);
      }
    } else {
      const legH = arch === 'turtle' ? 0.1 : 0.2 * legScale;
      const bodyY = legH + 0.12 * bs[1];
      addPart(parts, prims.dodec, 0, bodyY, 0, 0, 0, 0, 0.2 * bs[0], 0.2 * bs[1], 0.2 * bs[2], rs);

      if (t.shell === 'domed') {
        addPart(
          parts,
          prims.dodec,
          0,
          bodyY + 0.06,
          0,
          0,
          0,
          0,
          0.22 * 1.15,
          0.22 * 0.75,
          0.22 * 1.05,
          rs
        );
      } else if (t.shell === 'spiky') {
        for (let s = 0; s < 5; s++) {
          addPart(
            parts,
            prims.cone4,
            -0.12 + s * 0.06,
            bodyY + 0.18,
            (s % 2 === 0 ? 1 : -1) * 0.05,
            0,
            0,
            0,
            0.04,
            0.12,
            0.04,
            rs
          );
        }
      }
      if (t.hump) {
        addPart(parts, prims.dodec, 0.02, bodyY + 0.16, 0, 0, 0, 0, 0.13, 0.13, 0.13, rs);
      }

      const headX = 0.22 * bs[0] + (neckScale > 1.4 ? 0.06 : 0);
      const headY = bodyY + 0.1 + (neckScale - 1) * 0.18;
      if (neckScale > 1.2) {
        addPart(
          parts,
          getCyl(0.045, 0.06, 6),
          headX - 0.05,
          (bodyY + headY) * 0.5,
          0,
          0,
          0,
          -0.3,
          1,
          0.22 * neckScale,
          1,
          rs
        );
      }
      addPart(parts, prims.dodec, headX, headY, 0, 0, 0, 0, 0.13, 0.13, 0.13, rs);

      if (t.mane) {
        addPart(parts, prims.dodec, headX - 0.04, headY - 0.02, 0, 0, 0, 0, 0.17, 0.17, 0.17, rs);
      }

      if (t.ears === 'tall') {
        addPart(parts, prims.cone5, headX - 0.02, headY + 0.16, 0.06, 0, 0, 0, 0.036, 0.18, 0.036, rs);
        addPart(parts, prims.cone5, headX - 0.02, headY + 0.16, -0.06, 0, 0, 0, 0.036, 0.18, 0.036, rs);
      } else if (t.ears === 'pointed' || t.ears === 'tufted') {
        addPart(parts, prims.cone4, headX - 0.02, headY + 0.13, 0.065, 0, 0, 0, 0.04, 0.11, 0.04, rs);
        addPart(parts, prims.cone4, headX - 0.02, headY + 0.13, -0.065, 0, 0, 0, 0.04, 0.11, 0.04, rs);
      } else if (t.ears === 'flat') {
        addPart(parts, prims.box, headX - 0.04, headY, 0.14, 0, 0, 0, 0.03, 0.18, 0.12, rs);
        addPart(parts, prims.box, headX - 0.04, headY, -0.14, 0, 0, 0, 0.03, 0.18, 0.12, rs);
      } else if (t.ears !== 'none') {
        addPart(parts, prims.sphere, headX - 0.02, headY + 0.11, 0.075, 0, 0, 0, 0.045, 0.045, 0.045, rs);
        addPart(parts, prims.sphere, headX - 0.02, headY + 0.11, -0.075, 0, 0, 0, 0.045, 0.045, 0.045, rs);
      }

      if (t.trunk) {
        addPart(
          parts,
          getCyl(0.035, 0.022, 6),
          headX + 0.14,
          headY - 0.1,
          0,
          0,
          0,
          0.45,
          1,
          0.28,
          1,
          rs
        );
      } else if (t.snout === 'long' || t.snout === 'pointed' || t.snout === 'medium') {
        const len = t.snout === 'long' ? 0.2 : 0.12;
        addPart(
          parts,
          prims.cone5,
          headX + 0.1 + len * 0.25,
          headY - 0.02,
          0,
          0,
          0,
          -Math.PI / 2,
          0.055,
          len,
          0.055,
          rs
        );
      }

      if (t.horns) {
        const hLen = t.horns === 'wide' ? 0.2 : 0.14;
        addPart(parts, prims.cone5, headX, headY + 0.14, 0.07, 0.45, 0, 0, 0.028, hLen, 0.028, rs);
        addPart(parts, prims.cone5, headX, headY + 0.14, -0.07, -0.45, 0, 0, 0.028, hLen, 0.028, rs);
      } else if (t.horn === 'nose') {
        addPart(parts, prims.cone5, headX + 0.13, headY + 0.06, 0, 0, 0, -0.3, 0.035, 0.16, 0.035, rs);
      } else if (t.antlers) {
        const antGeo = getCyl(0.015, 0.02, 5);
        addPart(parts, antGeo, headX - 0.02, headY + 0.18, 0.07, 0.4, 0, 0, 1, 0.24, 1, rs);
        addPart(parts, antGeo, headX - 0.02, headY + 0.18, -0.07, -0.4, 0, 0, 1, 0.24, 1, rs);
      }

      if (t.tusks) {
        addPart(parts, prims.cone5, headX + 0.13, headY - 0.06, 0.05, 0, 0, -0.8, 0.018, 0.13, 0.018, rs);
        addPart(parts, prims.cone5, headX + 0.13, headY - 0.06, -0.05, 0, 0, -0.8, 0.018, 0.13, 0.018, rs);
      }

      if (t.tail && t.tail !== 'none') {
        const tailLen = t.tail === 'long' ? 0.26 : t.tail === 'bushy' ? 0.2 : 0.12;
        const tailR = t.tail === 'bushy' || t.tail === 'thick' ? 0.045 : 0.022;
        addPart(
          parts,
          getCyl(tailR, tailR * 0.5, 5),
          -0.2 * bs[0] - tailLen * 0.25,
          bodyY + 0.04,
          0,
          0,
          0,
          0.9,
          1,
          tailLen,
          1,
          rs
        );
      }

      const legGeo = getCyl(0.032, 0.025, 6);
      const lx = 0.13 * bs[0];
      const lz = 0.09 * bs[2];
      addPart(parts, legGeo, lx, legH * 0.5, lz, 0, 0, 0, 1, legH, 1, rs);
      addPart(parts, legGeo, lx, legH * 0.5, -lz, 0, 0, 0, 1, legH, 1, rs);
      addPart(parts, legGeo, -lx, legH * 0.5, lz, 0, 0, 0, 1, legH, 1, rs);
      addPart(parts, legGeo, -lx, legH * 0.5, -lz, 0, 0, 0, 1, legH, 1, rs);
    }

    cached = mergeStaticGeometries(parts, false);
    mergedCache.set(cacheKey, cached);
    return cached;
  };

  const getAllDisposables = () => {
    const out = [...Object.values(prims), ...cylCache.values(), ...mergedCache.values()];
    return out;
  };

  return { getAnimalGeometry, getAllDisposables };
}

function buildLoopZooRing() {
  const root = new THREE.Group();
  const silver = silverMat(0.18, 0.94, 0xdde4ef);
  const bright = silverMat(0.12, 0.97, 0xf0f4fa);
  const geoFactory = createAnimalGeometryFactory();

  const animals = [];
  const animalMeshes = [];
  let currentRadius = 1.05;
  let lastPoseTime = 0;

  const syncAnimals = (animalNames, now = 0) => {
    const wasEmpty = animals.length === 0;
    if (animalNames.length < animals.length) {
      for (let i = 0; i < animals.length; i++) root.remove(animals[i].animal);
      animals.length = 0;
      animalMeshes.length = 0;
    }

    for (let i = animals.length; i < animalNames.length; i++) {
      const name = animalNames[i];
      const mergedGeo = geoFactory.getAnimalGeometry(name);
      const animalMesh = new THREE.Mesh(mergedGeo, i % 2 === 0 ? silver : bright);
      animalMesh.castShadow = true;
      animalMesh.userData = { animalIndex: i };
      root.add(animalMesh);
      animalMeshes.push(animalMesh);

      const angle = (i * Math.PI * 2) / Math.max(1, animalNames.length) + 0.35;
      animals.push({
        animal: animalMesh,
        baseAngle: angle,
        pos: new THREE.Vector3(
          Math.cos(angle) * currentRadius,
          0,
          Math.sin(angle) * currentRadius
        ),
        yaw: -angle - Math.PI / 2,
        stridePhase: i * 1.2,
        jumpStart: now,
        jumpHeight: 0.72,
        onPath: false,
        pathDist: 0,
      });
    }

    if (wasEmpty && animals.length > 0) lastPoseTime = now;

    const n = animals.length;
    currentRadius = Math.min(2.1, 0.95 + Math.max(0, n - 4) * 0.1);
    for (let i = 0; i < n; i++) {
      animals[i].baseAngle = (i * Math.PI * 2) / n + 0.35;
    }
  };

  const arenaRing = new THREE.Mesh(
    new THREE.RingGeometry(4.15, 4.2, 72),
    new THREE.MeshBasicMaterial({
      color: 0xd8e2f0,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
    })
  );
  arenaRing.rotation.x = -Math.PI / 2;
  arenaRing.position.y = 0.012;
  freezeStaticMesh(arenaRing);
  root.add(arenaRing);

  const MAX_POINTS = 200;
  const sharedIndices = new Uint16Array((MAX_POINTS - 1) * 6);
  for (let i = 0; i < MAX_POINTS - 1; i++) {
    const v = i * 2;
    const idx = i * 6;
    sharedIndices[idx] = v;
    sharedIndices[idx + 1] = v + 1;
    sharedIndices[idx + 2] = v + 2;
    sharedIndices[idx + 3] = v + 1;
    sharedIndices[idx + 4] = v + 3;
    sharedIndices[idx + 5] = v + 2;
  }
  const indexAttr = new THREE.BufferAttribute(sharedIndices, 1);

  const createRibbon = (halfWidth, yPos, color, opacity) => {
    const positions = new Float32Array(MAX_POINTS * 2 * 3);
    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(positions, 3);
    geo.setAttribute('position', posAttr);
    geo.setIndex(indexAttr);
    geo.setDrawRange(0, 0);
    const rMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, rMat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    freezeStaticMesh(mesh);
    root.add(mesh);
    return { mesh, positions, geo, posAttr, halfWidth, yPos };
  };

  const glowRibbon = createRibbon(0.11, 0.022, 0xc8e0ff, 0.24);
  const coreRibbon = createRibbon(0.04, 0.028, 0xffffff, 0.95);
  const ribbons = [glowRibbon, coreRibbon];

  // Pre-allocated pool of floor points (zero allocations during 240Hz pointer drag!)
  const pathPointsPool = Array.from({ length: MAX_POINTS }, () => ({ x: 0, z: 0 }));
  let pathCount = 0;
  const cumLen = new Float32Array(MAX_POINTS + 1);
  let totalLen = 0;
  let hasCustomPath = false;

  const _sampledPos = new THREE.Vector3();
  const _sampledDir = new THREE.Vector3();

  const writeClampedPoint = (idx, x, z) => {
    const dist = Math.hypot(x, z);
    const maxR = 4.2;
    const pt = pathPointsPool[idx];
    if (dist > maxR && dist > 0.0001) {
      const s = maxR / dist;
      pt.x = x * s;
      pt.z = z * s;
    } else {
      pt.x = x;
      pt.z = z;
    }
    return pt;
  };

  const syncLineBuffer = (closeLoop = false) => {
    const n = pathCount;
    const totalVerts = closeLoop && n >= 2 && n < MAX_POINTS ? n + 1 : n;
    if (totalVerts < 2) {
      glowRibbon.geo.setDrawRange(0, 0);
      coreRibbon.geo.setDrawRange(0, 0);
      glowRibbon.mesh.visible = false;
      coreRibbon.mesh.visible = false;
      return;
    }

    for (let i = 0; i < totalVerts; i++) {
      const curr = pathPointsPool[i % n];
      const prev = i === 0 ? (closeLoop ? pathPointsPool[n - 1] : curr) : pathPointsPool[i - 1];
      const next =
        i === totalVerts - 1
          ? closeLoop
            ? pathPointsPool[1 % n]
            : curr
          : pathPointsPool[(i + 1) % n];

      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const len = Math.hypot(tx, tz);
      if (len > 0.0001) {
        tx /= len;
        tz /= len;
      } else {
        tx = 1;
        tz = 0;
      }
      const nx = -tz;
      const nz = tx;

      const base = i * 6;
      for (let rIdx = 0; rIdx < ribbons.length; rIdx++) {
        const { positions, halfWidth, yPos } = ribbons[rIdx];
        positions[base] = curr.x - nx * halfWidth;
        positions[base + 1] = yPos;
        positions[base + 2] = curr.z - nz * halfWidth;
        positions[base + 3] = curr.x + nx * halfWidth;
        positions[base + 4] = yPos;
        positions[base + 5] = curr.z + nz * halfWidth;
      }
    }

    const drawCount = (totalVerts - 1) * 6;
    for (let rIdx = 0; rIdx < ribbons.length; rIdx++) {
      ribbons[rIdx].posAttr.needsUpdate = true;
      ribbons[rIdx].geo.setDrawRange(0, drawCount);
      ribbons[rIdx].mesh.visible = true;
    }
  };

  // O(log N) binary-search arc-length path sampler
  const sampleClosedPath = (dist, outPos, outDir) => {
    const n = pathCount;
    if (n < 2 || totalLen <= 0.0001) {
      outPos.set(0, 0, 0);
      outDir.set(1, 0, 0);
      return;
    }
    const d = ((dist % totalLen) + totalLen) % totalLen;
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumLen[mid + 1] < d) lo = mid + 1;
      else hi = mid;
    }
    const segStart = cumLen[lo];
    const segEnd = cumLen[lo + 1];
    const p0 = pathPointsPool[lo];
    const p1 = pathPointsPool[(lo + 1) % n];
    const segLen = segEnd - segStart;
    const t = segLen > 0.0001 ? Math.max(0, Math.min(1, (d - segStart) / segLen)) : 0;
    outPos.set(p0.x + (p1.x - p0.x) * t, 0, p0.z + (p1.z - p0.z) * t);
    const dx = p1.x - p0.x;
    const dz = p1.z - p0.z;
    const len = Math.hypot(dx, dz);
    if (len > 0.0001) outDir.set(dx / len, 0, dz / len);
    else outDir.set(1, 0, 0);
  };

  const clearPath = () => {
    if (pathCount === 0 && !hasCustomPath) return;
    pathCount = 0;
    totalLen = 0;
    hasCustomPath = false;
    for (let i = 0; i < animals.length; i++) {
      animals[i].onPath = false;
      animals[i].pathDist = 0;
    }
    glowRibbon.geo.setDrawRange(0, 0);
    coreRibbon.geo.setDrawRange(0, 0);
    glowRibbon.mesh.visible = false;
    coreRibbon.mesh.visible = false;
  };

  const triggerJump = (now, clickedIdx = -1) => {
    for (let idx = 0; idx < animals.length; idx++) {
      animals[idx].jumpStart = now + (idx === clickedIdx ? 0 : idx * 0.07);
      animals[idx].jumpHeight = idx === clickedIdx ? 1.25 : 0.72;
    }
  };

  return {
    root,
    animalMeshes,
    getExtraDisposables: () => [silver, bright, ...geoFactory.getAllDisposables()],
    isAnimating: () => animals.length > 0,
    syncAnimals,
    beginPath: (localX, localZ) => {
      pathCount = 1;
      totalLen = 0;
      hasCustomPath = false;
      writeClampedPoint(0, localX, localZ);
      syncLineBuffer(false);
    },
    extendPath: (localX, localZ) => {
      if (pathCount === 0 || pathCount >= MAX_POINTS - 1) return;
      let cx = localX;
      let cz = localZ;
      const d0 = Math.hypot(cx, cz);
      if (d0 > 4.2 && d0 > 0.0001) {
        cx = (cx / d0) * 4.2;
        cz = (cz / d0) * 4.2;
      }
      const last = pathPointsPool[pathCount - 1];
      if (Math.hypot(cx - last.x, cz - last.z) >= 0.08) {
        const pt = pathPointsPool[pathCount++];
        pt.x = cx;
        pt.z = cz;
        syncLineBuffer(false);
      }
    },
    finishPath: (now, clickedIdx = -1) => {
      const n = pathCount;
      if (n < 4) {
        clearPath();
        triggerJump(now, clickedIdx);
        return;
      }
      cumLen[0] = 0;
      let acc = 0;
      for (let i = 0; i < n; i++) {
        const p0 = pathPointsPool[i];
        const p1 = pathPointsPool[(i + 1) % n];
        acc += Math.hypot(p1.x - p0.x, p1.z - p0.z);
        cumLen[i + 1] = acc;
      }
      if (acc <= 0.1) {
        clearPath();
        triggerJump(now, clickedIdx);
        return;
      }
      totalLen = acc;
      for (let i = 0; i < animals.length; i++) {
        animals[i].onPath = false;
        animals[i].pathDist = 0;
      }
      hasCustomPath = true;
      syncLineBuffer(true);
    },
    clearPath,
    triggerJump,
    setPose: (phase, idleTime) => {
      const dt = Math.min(0.05, Math.max(0.001, idleTime - lastPoseTime));
      lastPoseTime = idleTime;
      if (animals.length === 0) return;

      const followPath = hasCustomPath && Math.abs(phase) < 0.35;
      const orbitAngularSpeed = 1.65 / Math.max(0.5, currentRadius);
      const spin = phase * 2.4 + idleTime * orbitAngularSpeed;

      const steerTowardsYaw = (a, targetYaw, rate) => {
        let yawDiff = targetYaw - a.yaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        a.yaw += yawDiff * Math.min(1, dt * rate);
      };

      for (let idx = 0; idx < animals.length; idx++) {
        const a = animals[idx];
        let moveSpeed = 0;

        if (followPath) {
          if (a.onPath) {
            a.pathDist += 1.65 * dt;
            sampleClosedPath(a.pathDist, _sampledPos, _sampledDir);
            const blend = Math.min(1, dt * 14);
            const prevX = a.pos.x;
            const prevZ = a.pos.z;
            a.pos.x += (_sampledPos.x - a.pos.x) * blend;
            a.pos.z += (_sampledPos.z - a.pos.z) * blend;
            moveSpeed = Math.hypot(a.pos.x - prevX, a.pos.z - prevZ) / dt;
            steerTowardsYaw(a, Math.atan2(-_sampledDir.z, _sampledDir.x), 12);
          } else if (idx === 0 || (animals[idx - 1].onPath && animals[idx - 1].pathDist >= 0.78)) {
            const startPt = pathPointsPool[0];
            const dx = startPt.x - a.pos.x;
            const dz = startPt.z - a.pos.z;
            const dist = Math.hypot(dx, dz);
            if (dist <= 0.16) {
              a.onPath = true;
              a.pathDist = 0;
              sampleClosedPath(0, _sampledPos, _sampledDir);
              a.pos.copy(_sampledPos);
              steerTowardsYaw(a, Math.atan2(-_sampledDir.z, _sampledDir.x), 12);
            } else {
              const walkSpeed = 2.35;
              const step = Math.min(dist, walkSpeed * dt);
              a.pos.x += (dx / dist) * step;
              a.pos.z += (dz / dist) * step;
              moveSpeed = walkSpeed;
              steerTowardsYaw(a, Math.atan2(-dz, dx), 10);
            }
          } else {
            const ahead = animals[idx - 1].pos;
            const followDist = 0.78;
            const dx = ahead.x - a.pos.x;
            const dz = ahead.z - a.pos.z;
            const dist = Math.hypot(dx, dz);
            if (dist > followDist && dist > 0.0001) {
              const pull = Math.min(1.2, (dist - followDist) * 2.2);
              const walkSpeed = 2.2 * pull;
              const step = Math.min(dist - followDist, walkSpeed * dt);
              a.pos.x += (dx / dist) * step;
              a.pos.z += (dz / dist) * step;
              moveSpeed = walkSpeed;
              steerTowardsYaw(a, Math.atan2(-dz, dx), 10);
            }
          }
        } else {
          const angle = a.baseAngle + spin;
          const orbitX = Math.cos(angle) * currentRadius;
          const orbitZ = Math.sin(angle) * currentRadius;
          const dx = orbitX - a.pos.x;
          const dz = orbitZ - a.pos.z;
          const blend = Math.min(1, dt * 4.5);
          const prevX = a.pos.x;
          const prevZ = a.pos.z;
          a.pos.x += dx * blend;
          a.pos.z += dz * blend;
          moveSpeed = Math.hypot(a.pos.x - prevX, a.pos.z - prevZ) / dt;

          steerTowardsYaw(a, -angle - Math.PI / 2, 6);
        }

        a.stridePhase += (followPath ? moveSpeed : Math.max(moveSpeed, 1.35)) * dt * 4.2;
        const walkBounce =
          !followPath || moveSpeed > 0.05 ? Math.abs(Math.sin(a.stridePhase)) * 0.085 : 0;

        let jumpY = 0;
        let jumpPitch = 0;
        const jdt = idleTime - a.jumpStart;
        const dur = 0.62;
        if (jdt >= 0 && jdt < dur) {
          const t = jdt / dur;
          jumpY = Math.sin(t * Math.PI) * a.jumpHeight;
          jumpPitch = Math.sin(t * Math.PI * 2) * 0.28;
        }

        a.animal.position.set(a.pos.x, walkBounce + jumpY, a.pos.z);
        a.animal.rotation.set(0, a.yaw, jumpPitch);
      }
    },
  };
}

function disposeSceneResources(roots, extraItems = []) {
  const geometries = new Set();
  const materials = new Set();
  const skeletons = new Set();

  const textures = new Set();

  const collectMaterial = (m) => {
    if (!m || materials.has(m)) return;
    materials.add(m);
    if (m.map) textures.add(m.map);
    if (m.emissiveMap) textures.add(m.emissiveMap);
    if (m.roughnessMap) textures.add(m.roughnessMap);
    if (m.metalnessMap) textures.add(m.metalnessMap);
    if (m.alphaMap) textures.add(m.alphaMap);
    if (m.normalMap) textures.add(m.normalMap);
  };

  for (let r = 0; r < roots.length; r++) {
    roots[r].traverse((obj) => {
      if (obj.geometry) geometries.add(obj.geometry);
      if (obj.material) {
        if (Array.isArray(obj.material)) {
          for (let i = 0; i < obj.material.length; i++) collectMaterial(obj.material[i]);
        } else {
          collectMaterial(obj.material);
        }
      }
    });
  }

  for (let i = 0; i < extraItems.length; i++) {
    const item = extraItems[i];
    if (!item) continue;
    if (item.isBufferGeometry) geometries.add(item);
    else if (item.isMaterial) collectMaterial(item);
    else if (item.isTexture) textures.add(item);
    else if (item.bones && typeof item.dispose === 'function') skeletons.add(item);
  }

  skeletons.forEach((s) => s.dispose());

  textures.forEach((t) => t.dispose());
  materials.forEach((m) => m.dispose());
  geometries.forEach((g) => g.dispose());
}

const STATUE_SLOTS = [
  { center: 0.2, targetX: 2.15, enterFrom: 14 },
  { center: 0.4, targetX: -2.15, enterFrom: -14 },
  { center: 0.6, targetX: 2.15, enterFrom: 14 },
  { center: 0.8, targetX: -2.15, enterFrom: -14 },
];

function StageCanvas({ scrollProgress, subscribeScroll, getScroll, loopZooAnimals = [], onNeuroZoomChange }) {
  const containerRef = useRef(null);
  const progressRef = useRef(getScroll ? getScroll() : (scrollProgress ?? 0));
  const loopZooRef = useRef(loopZooAnimals);
  const onNeuroZoomRef = useRef(onNeuroZoomChange);
  const syncLoopZooRef = useRef(null);
  const scheduleRenderRef = useRef(null);
  if (!subscribeScroll) {
    progressRef.current = scrollProgress ?? 0;
  }
  loopZooRef.current = loopZooAnimals;
  onNeuroZoomRef.current = onNeuroZoomChange;

  useEffect(() => {
    if (subscribeScroll) {
      if (getScroll) {
        progressRef.current = getScroll();
        if (scheduleRenderRef.current) {
          scheduleRenderRef.current();
        }
      }
      return subscribeScroll((nextProgress) => {
        progressRef.current = nextProgress;
        if (scheduleRenderRef.current) {
          scheduleRenderRef.current();
        }
      });
    }
    if (scheduleRenderRef.current) {
      scheduleRenderRef.current();
    }
    return undefined;
  }, [subscribeScroll, getScroll, scrollProgress]);

  useEffect(() => {
    if (syncLoopZooRef.current) {
      syncLoopZooRef.current(loopZooAnimals);
    }
    if (scheduleRenderRef.current) {
      scheduleRenderRef.current();
    }
  }, [loopZooAnimals]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = window.innerWidth;
    const height = window.innerHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060709);
    scene.fog = new THREE.FogExp2(0x060709, 0.05);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    let isMobile = width < 900;
    const applyCameraWithPitch = (pitchOffset = 0, zoomFactor = 1, zoomWeight = 0) => {
      const baseCamY = isMobile ? 2.4 : 2.35;
      const baseCamZ = isMobile ? 10.2 : 7.6;
      const baseLookY = isMobile ? 0.2 : 1.05;
      const effZoom = 1 + (zoomFactor - 1) * zoomWeight;
      const zoomInT = Math.max(0, Math.min(1, (1 - effZoom) / 0.55));
      const targetCenterX = isMobile ? 0 : STATUE_SLOTS[0].targetX;
      const lookX = targetCenterX * zoomInT;
      const camX = targetCenterX * zoomInT;
      const lookY = baseLookY + ((isMobile ? 0.65 : 0.88) - baseLookY) * zoomInT;
      const dy0 = baseCamY - baseLookY;
      const radius = Math.hypot(dy0, baseCamZ) * effZoom;
      const effElev = Math.atan2(dy0, baseCamZ) + pitchOffset;
      camera.position.set(camX, lookY + Math.sin(effElev) * radius, Math.cos(effElev) * radius);
      camera.lookAt(lookX, lookY, 0);
    };
    const applyCameraLayout = (w) => {
      isMobile = w < 900;
      applyCameraWithPitch(0, 1, 0);
    };
    applyCameraLayout(width);

    const isIOS =
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isMobile,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isIOS ? 1 : Math.min(window.devicePixelRatio, isMobile ? 1.25 : 1.5));
    renderer.shadowMap.enabled = !isMobile;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = isIOS ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    container.appendChild(renderer.domElement);

    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0b0d12,
      metalness: 0.75,
      roughness: 0.34,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = true;
    freezeStaticMesh(floor);
    scene.add(floor);

    const grid = new THREE.GridHelper(40, 48, 0x2b323d, 0x151921);
    grid.position.y = 0.004;
    grid.material.opacity = 0.3;
    grid.material.transparent = true;
    freezeStaticMesh(grid);
    scene.add(grid);

    const spotLight = new THREE.SpotLight(0xffffff, 95, 24, Math.PI / 6.2, 0.55, 1.4);
    spotLight.position.set(0, 8.0, 3.4);
    spotLight.castShadow = true;
    spotLight.shadow.mapSize.set(512, 512);
    spotLight.shadow.bias = -0.0005;
    spotLight.shadow.normalBias = 0.025;
    scene.add(spotLight, spotLight.target);

    const rimLight = new THREE.DirectionalLight(0x9fb8db, 1.75);
    rimLight.position.set(-5, 4, -5);
    const ambient = new THREE.AmbientLight(0xd8e2f0, 0.38);
    scene.add(rimLight, ambient);

    const statues = [
      buildNeuroCraftPlayer(),
      buildVHDECore(),
      buildVoxelExplosion(isMobile),
      buildLoopZooRing(),
    ];
    statues[3].syncAnimals(loopZooRef.current, 0);

    // Warm up main + shadow-depth shader programs, shadow FBO, VBOs, and textures
    // via a 1x1-pixel scissored render before detaching off-screen statues.
    // (renderer.compile alone skips shadow-map depth shaders and GPU buffer/texture uploads,
    // which otherwise stall the very first swipe down on battery/low-power P-states.)
    for (let i = 0; i < statues.length; i++) scene.add(statues[i].root);
    renderer.compile(scene, camera);
    renderer.setScissorTest(true);
    renderer.setViewport(0, 0, 1, 1);
    renderer.setScissor(0, 0, 1, 1);
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, width, height);
    const statueMounted = [true, true, true, true];
    for (let i = 0; i < statues.length; i++) {
      scene.remove(statues[i].root);
      statues[i].root.visible = false;
      statueMounted[i] = false;
    }

    let rafId = null;
    let wakeTimeoutId = null;
    let voxelStartTime = null;
    let activeStatueIdx = -1;
    const clock = new THREE.Clock();

    syncLoopZooRef.current = (names) => {
      statues[3].syncAnimals(names, clock.getElapsedTime());
    };

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const dragHitPoint = new THREE.Vector3();
    const worldPos = new THREE.Vector3();
    let isDrawingLoop = false;
    let loopClickedIdx = -1;
    let neuroPitch = 0;
    let neuroPitchTarget = 0;
    let neuroZoom = 1;
    let neuroZoomTarget = 1;
    let lastReportedZoomFade = 0;
    let gestureStartZoom = 1;
    let pinchStartDist = 0;
    let pinchStartZoom = 1;
    const neuroPointer = {
      down: false,
      dragging: false,
      startX: 0,
      startY: 0,
      lastX: 0,
      lastY: 0,
    };

    // Cached canvas rect avoids synchronous getBoundingClientRect() reflow during pointermove
    let rectLeft = 0;
    let rectTop = 0;
    let rectWidth = Math.max(1, width);
    let rectHeight = Math.max(1, height);
    const refreshCanvasRect = () => {
      const r = renderer.domElement.getBoundingClientRect();
      rectLeft = r.left;
      rectTop = r.top;
      rectWidth = Math.max(1, r.width);
      rectHeight = Math.max(1, r.height);
    };
    refreshCanvasRect();

    const renderFrame = () => {
      rafId = null;
      if (document.hidden) return;
      if (wakeTimeoutId !== null) {
        clearTimeout(wakeTimeoutId);
        wakeTimeoutId = null;
      }

      const p = progressRef.current;
      const idleTime = clock.getElapsedTime();
      let activeSpotX = 0;
      let activeWeight = 0;
      let needsContinuousFrames = false;
      let minDelayedWakeMs = 0;
      let bestIdx = -1;
      let neuroWeight = 0;
      const halfWindow = 0.105;

      for (let i = 0; i < statues.length; i++) {
        const statue = statues[i];
        const slot = STATUE_SLOTS[i];
        const dist = p - slot.center;
        const absDist = Math.abs(dist);

        if (absDist > halfWindow * 1.35) {
          if (statueMounted[i]) {
            statueMounted[i] = false;
            statue.root.visible = false;
            scene.remove(statue.root);
            if (i === 0) {
              statue.resetOrbit();
              neuroPitch = 0;
              neuroPitchTarget = 0;
              neuroZoom = 1;
              neuroZoomTarget = 1;
            } else if (i === 2) {
              voxelStartTime = null;
              statue.resetOffsets();
            } else if (i === 3) {
              statue.clearPath();
            }
          }
          continue;
        }

        if (!statueMounted[i]) {
          statueMounted[i] = true;
          statue.root.visible = true;
          scene.add(statue.root);
        }

        const norm = dist / halfWindow;
        const slideOffset = Math.sign(norm) * Math.pow(Math.abs(norm), 2.1);
        const targetX = isMobile ? 0 : slot.targetX;
        const x = targetX + slideOffset * (slot.enterFrom - targetX) * -1;
        statue.root.position.x = x;
        statue.root.position.y = isMobile ? (i === 3 ? 0.85 : i === 0 ? 0.45 : 0) : 0;
        statue.root.position.z = -Math.abs(slideOffset) * 1.8;
        statue.root.scale.setScalar(isMobile ? (i === 3 ? 0.78 : i === 0 ? 0.68 : 1) : 1);

        const entryPhase = Math.max(-1, Math.min(0, norm * 1.35));
        let settleProgress = 0;
        if (i === 2) {
          if (voxelStartTime === null) voxelStartTime = idleTime;
          settleProgress = Math.min(1, (idleTime - voxelStartTime) / 10);
        }
        statue.setPose(entryPhase, idleTime, settleProgress, camera.position);

        if (i === 0) {
          needsContinuousFrames = true;
        } else if (i === 1) {
          const delayMs = statue.getManualResumeDelayMs(idleTime);
          if (delayMs > 0) {
            minDelayedWakeMs = minDelayedWakeMs > 0 ? Math.min(minDelayedWakeMs, delayMs) : delayMs;
          } else {
            needsContinuousFrames = true;
          }
        } else if (i === 2) {
          if (statue.isAnimating()) needsContinuousFrames = true;
        } else if (i === 3) {
          if (statue.isAnimating() || isDrawingLoop) needsContinuousFrames = true;
        }

        const weight = Math.max(0, 1 - absDist / halfWindow);
        if (i === 0) neuroWeight = weight;
        if (weight > activeWeight) {
          activeWeight = weight;
          activeSpotX = x;
          bestIdx = i;
        }
      }

      activeStatueIdx = activeWeight > 0.35 ? bestIdx : -1;
      if (activeStatueIdx !== 0) {
        neuroPitchTarget *= 0.9;
        neuroZoomTarget += (1 - neuroZoomTarget) * 0.12;
      }
      const pitchDelta = neuroPitchTarget - neuroPitch;
      const zoomDelta = neuroZoomTarget - neuroZoom;
      neuroPitch += pitchDelta * 0.18;
      neuroZoom += zoomDelta * 0.22;
      applyCameraWithPitch(neuroPitch * neuroWeight, neuroZoom, neuroWeight);

      const effZoomNow = 1 + (neuroZoom - 1) * neuroWeight;
      const rawFade = Math.max(0, Math.min(1, (0.94 - effZoomNow) / 0.3));
      const zoomFade = rawFade < 0.005 ? 0 : rawFade > 0.995 ? 1 : rawFade;
      if (
        Math.abs(zoomFade - lastReportedZoomFade) > 0.004 ||
        ((zoomFade === 0 || zoomFade === 1) && zoomFade !== lastReportedZoomFade)
      ) {
        lastReportedZoomFade = zoomFade;
        if (onNeuroZoomRef.current) onNeuroZoomRef.current(zoomFade);
      }

      const spotDelta = activeSpotX - spotLight.position.x;
      spotLight.position.x += spotDelta * 0.14;
      let targetZ = 0;
      if (activeStatueIdx === 0 && statues[0].getFocusWorldPos) {
        statues[0].getFocusWorldPos(worldPos);
        targetZ = worldPos.z;
      }
      const spotZDelta = targetZ - spotLight.target.position.z;
      spotLight.target.position.x = spotLight.position.x;
      spotLight.target.position.y = 1.0;
      spotLight.target.position.z += spotZDelta * 0.16;
      const spotMax = bestIdx === 0 ? 48 : 82;
      spotLight.intensity = (bestIdx === 0 ? 14 : 18) + activeWeight * spotMax;

      renderer.render(scene, camera);

      const cameraSettling =
        Math.abs(spotDelta) > 0.001 ||
        Math.abs(spotZDelta) > 0.001 ||
        (neuroWeight > 0.001 && (Math.abs(pitchDelta) > 0.0005 || Math.abs(zoomDelta) > 0.0005));

      if (needsContinuousFrames || cameraSettling) {
        rafId = requestAnimationFrame(renderFrame);
      } else if (minDelayedWakeMs > 0) {
        wakeTimeoutId = setTimeout(() => {
          wakeTimeoutId = null;
          scheduleRender();
        }, minDelayedWakeMs);
      }
    };

    const scheduleRender = () => {
      if (rafId === null && !document.hidden) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };
    scheduleRenderRef.current = scheduleRender;
    scheduleRender();

    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      } else {
        scheduleRender();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const updatePointerNdc = (e) => {
      pointerNdc.x = ((e.clientX - rectLeft) / rectWidth) * 2 - 1;
      pointerNdc.y = -((e.clientY - rectTop) / rectHeight) * 2 + 1;
    };

    const runNeuroCraftClick = (e) => {
      const now = clock.getElapsedTime();
      updatePointerNdc(e);
      raycaster.setFromCamera(pointerNdc, camera);
      if (statues[0].playerRig.visible) {
        const limbHits = raycaster.intersectObjects(statues[0].playerParts, true);
        if (limbHits.length > 0) {
          const hit = limbHits[0];
          let part = hit.object.userData?.part || 'torso';
          if (hit.object.userData?.isSkinnedChar && hit.faceIndex !== undefined) {
            const limbIdx = Math.min(5, (hit.faceIndex / 12) | 0);
            part = hit.object.userData.limbNames[limbIdx] || 'torso';
          }
          worldPos.copy(hit.point);
          statues[0].playerRig.worldToLocal(worldPos);
          statues[0].triggerRagdoll(now, part, worldPos.x);
          scheduleRender();
          return;
        }
        const proxyLocalX = statues[0].hitPlayerProxy(raycaster.ray);
        if (proxyLocalX !== null) {
          statues[0].triggerRagdoll(now, 'torso', proxyLocalX);
          scheduleRender();
          return;
        }
      }

      const cabinHits = raycaster.intersectObjects(statues[0].cabinMeshes, false);
      for (let i = 0; i < cabinHits.length; i++) {
        const h = cabinHits[i];
        const lookup = h.object.userData?.cabinLookup;
        if (lookup && h.instanceId !== undefined) {
          const cabinIdx = lookup[h.instanceId];
          if (cabinIdx >= 0 && statues[0].breakCabinBlock(cabinIdx)) {
            scheduleRender();
            return;
          }
        }
      }

      const signHits = raycaster.intersectObjects(statues[0].signMeshes, false);
      for (let i = 0; i < signHits.length; i++) {
        const obj = signHits[i].object;
        if (obj.parent && obj.parent.visible && statues[0].breakSign(obj)) {
          scheduleRender();
          return;
        }
      }

      const terrainHits = raycaster.intersectObjects(statues[0].terrainMeshes, false);
      if (terrainHits.length > 0) {
        worldPos.copy(terrainHits[0].point);
        statues[0].root.worldToLocal(worldPos);
        statues[0].dropTNT(worldPos, now);
        scheduleRender();
      }
    };

    const handlePointerDown = (e) => {
      if (activeStatueIdx === -1) return;
      const now = clock.getElapsedTime();
      refreshCanvasRect();
      updatePointerNdc(e);

      if (activeStatueIdx === 0) {
        neuroPointer.down = true;
        neuroPointer.dragging = false;
        neuroPointer.startX = e.clientX;
        neuroPointer.startY = e.clientY;
        neuroPointer.lastX = e.clientX;
        neuroPointer.lastY = e.clientY;
        renderer.domElement.style.touchAction = 'none';
      } else if (activeStatueIdx === 1) {
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(statues[1].interactiveMeshes, false);
        if (hits.length > 0) {
          statues[1].handleInteract(hits[0], now);
          scheduleRender();
        }
      } else if (activeStatueIdx === 2) {
        raycaster.setFromCamera(pointerNdc, camera);
        if (statues[2].raycastIntact(raycaster.ray, worldPos)) {
          statues[2].triggerChunkExplosion(worldPos, now);
          scheduleRender();
        }
      } else if (activeStatueIdx === 3) {
        raycaster.setFromCamera(pointerNdc, camera);
        loopClickedIdx = -1;
        if (statues[3].animalMeshes.length > 0) {
          const hits = raycaster.intersectObjects(statues[3].animalMeshes, false);
          if (hits.length > 0 && hits[0].object.userData?.animalIndex !== undefined) {
            loopClickedIdx = hits[0].object.userData.animalIndex;
          }
        }
        floorPlane.constant = isMobile ? -0.85 : 0;
        if (raycaster.ray.intersectPlane(floorPlane, dragHitPoint)) {
          statues[3].root.worldToLocal(dragHitPoint);
          isDrawingLoop = true;
          statues[3].beginPath(dragHitPoint.x, dragHitPoint.z);
          renderer.domElement.style.cursor = 'crosshair';
          renderer.domElement.style.touchAction = 'none';
          scheduleRender();
        }
      }
    };

    const handlePointerMove = (e) => {
      if (neuroPointer.down && activeStatueIdx === 0) {
        const dx = e.clientX - neuroPointer.lastX;
        const dy = e.clientY - neuroPointer.lastY;
        const moved = Math.hypot(
          e.clientX - neuroPointer.startX,
          e.clientY - neuroPointer.startY
        );
        if (!neuroPointer.dragging && moved >= 6) {
          neuroPointer.dragging = true;
          statues[0].setOrbitDragging(true);
          renderer.domElement.style.cursor = 'grabbing';
        }
        if (neuroPointer.dragging) {
          statues[0].orbitBy(dx);
          const maxPitch = isMobile ? 0.45 : 0.58;
          neuroPitchTarget = Math.max(-0.08, Math.min(maxPitch, neuroPitchTarget + dy * 0.005));
          neuroPointer.lastX = e.clientX;
          neuroPointer.lastY = e.clientY;
          scheduleRender();
        }
      } else if (isDrawingLoop && activeStatueIdx === 3) {
        updatePointerNdc(e);
        raycaster.setFromCamera(pointerNdc, camera);
        floorPlane.constant = isMobile ? -0.85 : 0;
        if (raycaster.ray.intersectPlane(floorPlane, dragHitPoint)) {
          statues[3].root.worldToLocal(dragHitPoint);
          statues[3].extendPath(dragHitPoint.x, dragHitPoint.z);
          scheduleRender();
        }
      }
    };

    const handlePointerUp = (e) => {
      renderer.domElement.style.touchAction = 'pan-y';
      if (neuroPointer.down) {
        const wasDragging = neuroPointer.dragging;
        neuroPointer.down = false;
        neuroPointer.dragging = false;
        statues[0].setOrbitDragging(false);
        renderer.domElement.style.cursor = 'pointer';
        if (!wasDragging && e && e.type !== 'pointercancel' && activeStatueIdx === 0) {
          runNeuroCraftClick(e);
        }
        scheduleRender();
      }
      if (isDrawingLoop) {
        isDrawingLoop = false;
        statues[3].finishPath(clock.getElapsedTime(), loopClickedIdx);
        loopClickedIdx = -1;
        renderer.domElement.style.cursor = 'pointer';
        scheduleRender();
      }
    };

    const handleWheel = (e) => {
      if (activeStatueIdx === 0 && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        neuroZoomTarget = Math.max(
          0.35,
          Math.min(1.25, neuroZoomTarget * Math.exp(e.deltaY * 0.006))
        );
        scheduleRender();
      }
    };

    const handleGestureStart = (e) => {
      if (activeStatueIdx === 0) {
        e.preventDefault();
        gestureStartZoom = neuroZoomTarget;
      }
    };

    const handleGestureChange = (e) => {
      if (activeStatueIdx === 0) {
        e.preventDefault();
        neuroZoomTarget = Math.max(
          0.35,
          Math.min(1.25, gestureStartZoom / Math.max(0.25, e.scale))
        );
        scheduleRender();
      }
    };

    const getTouchPinchDist = (touches) =>
      Math.hypot(
        touches[0].clientX - touches[1].clientX,
        touches[0].clientY - touches[1].clientY
      );

    const handleTouchStart = (e) => {
      if (activeStatueIdx === 0 && e.touches.length === 2) {
        e.preventDefault();
        neuroPointer.down = false;
        neuroPointer.dragging = false;
        statues[0].setOrbitDragging(false);
        pinchStartDist = Math.max(10, getTouchPinchDist(e.touches));
        pinchStartZoom = neuroZoomTarget;
      }
    };

    const handleTouchMove = (e) => {
      if (activeStatueIdx === 0 && e.touches.length === 2) {
        e.preventDefault();
        if (pinchStartDist > 0) {
          const dist = Math.max(10, getTouchPinchDist(e.touches));
          neuroZoomTarget = Math.max(
            0.35,
            Math.min(1.25, pinchStartZoom * (pinchStartDist / dist))
          );
          scheduleRender();
        }
      }
    };

    const handleTouchEnd = (e) => {
      if (e.touches.length < 2) {
        pinchStartDist = 0;
      }
    };

    renderer.domElement.style.cursor = 'pointer';
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('touchstart', handleTouchStart, { passive: false });
    renderer.domElement.addEventListener('touchmove', handleTouchMove, { passive: false });
    renderer.domElement.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });
    window.addEventListener('pointercancel', handlePointerUp, { passive: true });
    window.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('gesturestart', handleGestureStart, { passive: false });
    window.addEventListener('gesturechange', handleGestureChange, { passive: false });
    window.addEventListener('gestureend', handleGestureChange, { passive: false });

    const handleResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      applyCameraLayout(w);
      renderer.setPixelRatio(isIOS ? 1 : Math.min(window.devicePixelRatio, isMobile ? 1.25 : 1.5));
      renderer.shadowMap.enabled = !isMobile;
      renderer.setSize(w, h);
      refreshCanvasRect();
      scheduleRender();
    };

    window.addEventListener('resize', handleResize);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (wakeTimeoutId !== null) clearTimeout(wakeTimeoutId);
      scheduleRenderRef.current = null;
      syncLoopZooRef.current = null;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('touchstart', handleTouchStart);
      renderer.domElement.removeEventListener('touchmove', handleTouchMove);
      renderer.domElement.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('gesturestart', handleGestureStart);
      window.removeEventListener('gesturechange', handleGestureChange);
      window.removeEventListener('gestureend', handleGestureChange);
      window.removeEventListener('resize', handleResize);

      if (spotLight.shadow.map) {
        spotLight.shadow.map.dispose();
      }
      disposeSceneResources(
        [scene, statues[0].root, statues[1].root, statues[2].root, statues[3].root],
        [
          ...(statues[0].extraDisposables || []),
          ...(statues[3].getExtraDisposables ? statues[3].getExtraDisposables() : []),
        ]
      );
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={containerRef} className="stage-canvas-layer" aria-hidden="true" />;
}

export default React.memo(StageCanvas);
