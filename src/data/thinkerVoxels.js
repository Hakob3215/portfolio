// Surface-only voxel coordinates for Rodin's "The Thinker" (Scan The World, CC0)
// Exp-Golomb 3D run-length Base-92 bitstreams for 32 (1,768 voxels) & 48 (4,094 voxels)

const PACKED = {
  32: [3, "65]1o=ofteSoGXp+Nz.bw#?j:g*4Pdp%4Q7S2khI_h_hs$G:=T:Tt85q[6gFb@1;)PB/C%t$/;Svg2_(#aLETKUz1^8ithDc-D6SP<UEi.A)zT/jX[8B,Aqt/iV9VAdaFZOTknE=RvJyo'>UJ8|CFbF=;_XGx(IYS0Nld,1SQBON.Vz=(o:>uiWV-210pVQWO3-qaeOd)X[h.ZnJ=2OQ&+d:{'hZ.@;_PAxJ8Ut!G>Gl9-[L?9O^d5c?0)8B0U5D<<TI;_`#E%]=rAtBpdTL?4ns$X.^k32)m9}aOAM[q0i?#_uDWk/ZQiqdi?=EG>:]GOK):v<n%,/k&crdC38zndPA;x]FXk#5dB(3V-ZQwFv.'^N@Ba_EtonE?jTL+x]F}bEd5pOcE%(*3JjPsGKA#b@G'.Q[m%|)w>5De&E!~'O%B.PQD>4].@Cj-v)yvABa_El<Oof3MkRL3w4TYRcwL=)J`JDhyEQl)-[)]GZ3.],L|hd.CD`{F(#U7)B.yIpgyFlU81N@Ca*Llh]gi0_P-Ekd.^YZpdi[59V<Xt&e+hzA+j?mO?6+fD.h%++):t2`,GC;MRSzE%X(#>FSci7*f]+?X^.@;_XAxJaGRAb4DBit`m=_5Dx0LGor(Q7@1<^lO?G4$nRD5Sex>tsS^mx:4YE7i<FW.^s-gN5>(/%EEY6zNm^`LWd13bCtotTJ~UCUL@HyDf.42PLQ&'TV&1lB-2<T++a'IsKnp78JnG/23XQ3v)v:mRkRR#pe2Bfk5T/pTbjXVaB(D(8aEAN,#3z^gQ!H6B6BkG-U2/B<D.LX])YM=z0/22CJKJ$>k(BT?PSydpcYs-w&<WssZ.jQm9}8F:!9F:F:F:ufYvT%RSPUg+s[:FP%c#am;ifNZRrQ~H)6O5"],
  48: [4, "PNwG_Yg!a/KC^P_$tei!uw2!cP%R,>Vh>9DVW>f2<+kzL-x8@'`Io&kOK._Q14|h~luD<`yWw3`r<i?(_dgBD2`nHRbQ5j}Fpmi3c>0=_U*BhQ*VPr~lClD<9VrOZ'zV#5%mt3dVUiF3d93W:(Q2)<:C;h7YI7v[ikI/alNLJ+;>qrsfh9-BX?}@F.KT5U6gp<i'@A?)p@r]@/Oi6>7G(A8l|9~.!x@t..)*SiC?W`'QVb+2UniRQ*r]1jzfLfwR8-+y@v7NhybSK7rL82]L;9VBz2#i^Z0%dq+,3]yr@WuSd?]BT)p?dA?MW@}h$@0a$V'_.:e_uU~Q!-4w[M5z(iI_KY>6~Z[6(o#:^ZgA:V`>aM5uwNaOH)r9q)2z~vnQb(;Cyvf0q6F9<e%Y<ej[4en[,eY_XjY_PjEb}oEbuo1eDuH1uJ#1b?K^D@(.C@<0r('80{Tb'H-E<Drj0_r^jL:w+UQVeK%s@FLh'HXT[#m%a?cW,@Rb}a|/i8#&,B#o/?xE[?X,D;3y.?CLk.+vt>+v/U*dY<XtPwZZp.+.~.K^$@0a<m;;,VBiO?fT*wKG=o=WexB7gyyUm{h{-{EM1{xPv1qGL@%*/Gc0Rm2R(A8lqluY!$'2wv[9Pp-[|jkd'b^$,t3O3LfC8pzV*y/^%e6ti6*icS.II:y!,A#cs#Fi|9fT$8(YQB%dq4KM4e}=cyD]$$W{-{EM1{xPv1vL!nq,`;_Q{@^08Ep;=>QO0vPy}'Y,:xw8ap`e~2QqiyPw|rvi%nr_UbFNGrIW!41zx>E[yS3+1xKGwm_;HY5$Oda[!$72FI/^rV%`bB%pPX3+b[m7uk:fZ8qP@?'U,@:Kjg~t55FHko6deK%sXo[p5eEMjy<zQxuu*oqb^H=pPX@ERl!]QBE27M060dy@Pd4]!$W_FI#Rz=he,oSY=Zy)Sb*Jw%tC(DJr&5:GN?t^/tEGQ@Q25pRc#J%sXo`e=N)NjyPw|r%uhopb^H)s$j#W9ILVQB%d8H*lzmG;^7v;12-R-z6cRgO]DC`B8vqzjy'ij(pH8xJf8UQ+!X2dqh;EN&?+PTB1[FxFI<&ecKKvLd/c~2~C}f;zQxvijV%`vI=p,ji0N_cfAlAV4`#-K&MM>[YbvUr_vU)]O[=Y%bzhxvc[kwXtKV%CkrtORLf8e{4cTg?TT)7V*mVa/Cvae]uB=4:GsD318E/[.:SK9MY{0{wPl&~tzm%`%C(ege7{d`Y$#AQ@3lhmtJE,,;-p`9YB8vCY[C'8m`VJrxsIrxVJQx*x%4+xnw.ld.6TFvZi%CqIPiJit0j;5U#o-?+1,BSF^>9%Hj~W,KW^xSo.V&?+E@D^LmBiqluY>dJp;x[^nA`B8vPy~lQ_l=c1`U[`qjz6!pd7axbUi?V0^gucq=/Nere[q(q]ZlA]!n$^}m$^Do#^ipJ3>qcXb9/?h9Ox,>`K,>}J,>aKs:xmt>/C/m<[i>{K]D3A:D)haFSIa/jCRm_3#@NiP?<[R)t1FI#Rz=>R$*wnql49LVoauU`0&e?T6fRUkJC^b??Re@cf@;cXl>H9?Qg>'0,^`Z%^{S<Y@=uLTL+MLcOGhrO[rU~_rUIYtU-*[UD7(m47{Cp:K1,@dGOyaA'N&wlWJM;z@K'w'1SFRms0%@9laU$C*tV$Gz4Rr>#FuvsSu_,^'u$oK6(x/@tEK)(@fX,QpJoiCVLTU]]e6l&>H?uTq;e>XBI){?d?=)~J/3/7k11[0Gk:;?yQ$33]Ml7l~mKiYlLi'&jxkf>,M;yHqrM/}v.i/mMJR?#`'H}F2Q*Eo&p0|.'<cru[37sqA<#nHF(FOR(*;_RP2uE)X`47J-+{:3;l7+n0G]`^a%A4(V(qCYN>oa(q-bgFj1n_7o[[lg2b^apHHY)zgMV,/,LPK1LPx6q`<+aW>_X/Y^c,p4dG(n8_]71_1LN:e/O@w5B^V&KHjkXHJoLavE)xXr82~hdIPh$zowhI70|]x8X]XQ6:4.q)jjq)L+H:B1!OGJc*0O=#xkYWaKpHap>eWMzDclB]'?1)iJh^~Fp>vm92Cx3GoPZ)>0FiF!3I1{cSK7zW_mEYeI=WIg7LOdRE7[Kb[:Kr00%@iZ,z}h%^%?AY]7;Mi5'wlZ0+[l&^v;GXTy&V{XDZu#cfAl9H;D~luP!V&[kE8.7JKX^GgJ$6SX&@D2#V`;C[T39%62N0-?3vmKD%p,%Ion!O)%xnO?U4u%eN9&_]9ZFs6?N->'SNS#],F!~2a/'!"],
};

let B92 = null;
const CACHE = new Map();

export function getThinkerVoxelGrid(resolution = 48) {
  const res = PACKED[resolution] ? resolution : 48;
  let hit = CACHE.get(res);
  if (hit) return hit;

  if (!B92) {
    B92 = new Uint8Array(128);
    let n = 0;
    B92[33] = n++;
    for (let c = 35; c <= 91; c++) B92[c] = n++;
    for (let c = 93; c <= 126; c++) B92[c] = n++;
  }

  const [kG, str] = PACKED[res];
  let buf = 0;
  let bits = 0;
  let pos = 0;

  const read = (n) => {
    while (bits < n) {
      buf |= (B92[str.charCodeAt(pos++)] + B92[str.charCodeAt(pos++)] * 92) << bits;
      bits += 13;
    }
    const v = buf & ((1 << n) - 1);
    buf >>>= n;
    bits -= n;
    return v;
  };

  const readEG = (k) => {
    let fl = 0;
    while (read(1) === 0) fl++;
    const q = (fl > 0 ? read(fl) : 0) | (1 << fl);
    return ((q - 1) << k) | (k > 0 ? read(k) : 0);
  };

  const count = read(14);
  const runs = read(12);
  const gridCoords = new Uint8Array(count * 3);
  const totalRows = res * res;
  const rowOffsets = new Uint16Array(totalRows + 1);

  let prevEnd = 0;
  let idx = 0;
  let curRow = 0;

  for (let r = 0; r < runs; r++) {
    const gap = readEG(kG);
    const len = readEG(0) + 1;
    const start = r === 0 ? gap : prevEnd + gap + 1;
    prevEnd = start + len;

    for (let j = 0; j < len; j++) {
      const lin = start + j;
      const gz = lin % res;
      const row = (lin / res) | 0;
      while (curRow < row) rowOffsets[++curRow] = idx;
      const o = idx * 3;
      gridCoords[o] = (row / res) | 0;
      gridCoords[o + 1] = row % res;
      gridCoords[o + 2] = gz;
      idx++;
    }
  }
  while (curRow < totalRows) rowOffsets[++curRow] = idx;

  hit = { resolution: res, count, gridCoords, rowOffsets };
  CACHE.set(res, hit);
  return hit;
}

export function getThinkerVoxelLayout(resolution = 48, targetHeight = 2.6) {
  const { resolution: res, count, gridCoords } = getThinkerVoxelGrid(resolution);
  const v = targetHeight / res;
  const half = res / 2;
  const layout = new Array(count);
  for (let i = 0; i < count; i++) {
    const o = i * 3;
    layout[i] = {
      x: (gridCoords[o] - half + 0.5) * v,
      y: (gridCoords[o + 1] + 0.5) * v,
      z: (gridCoords[o + 2] - half + 0.5) * v,
    };
  }
  return { v, count, layout };
}
