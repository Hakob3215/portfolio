import React, { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Header from './components/Header';
import { findAnimal } from './data/animals';
import resumePdf from './assets/Hakob_Atajyan_R.pdf';
import './App.css';

const StageCanvas = lazy(() => import('./components/StageCanvas'));

const GITHUB_ICON = (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z" />
  </svg>
);

const LINKEDIN_ICON = (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
  </svg>
);

const ARROW_UP_ICON = (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M12 19V5" />
    <path d="m5 12 7-7 7 7" />
  </svg>
);

const PROJECT_SCENES = [
  {
    id: 'neurocraft',
    center: 0.2,
    side: 'left',
    slideSign: -1,
    title: 'NeuroCraft: Autonomous Minecraft Agent',
    date: 'Nov 2026',
    tech: ['TypeScript', 'Node.js', 'Python', 'PyTorch'],
    link: 'https://github.com/Hakob3215/NeuroCraft',
    linkLabel: 'View on GitHub',
    isGithub: true,
    hint: 'Interactive · Click or drag the diorama',
    description: [
      'Built an autonomous Minecraft agent pairing a small language model (SLM) for task planning with a PyTorch neural network for real-time 20 Hz motor and camera control.',
      'Implemented UDP LAN discovery, a deterministic reflex loop for combat and hazards, and a sandboxed tool runner that dynamically generates and loads new skills at runtime.'
    ]
  },
  {
    id: 'vhde',
    center: 0.4,
    side: 'right',
    slideSign: 1,
    title: 'Virtual Hardware Diagnostic Engine',
    date: 'Aug 2026',
    tech: ['C', 'Python', 'I2C/SPI Protocols', 'POSIX'],
    hint: 'Interactive · Click the buttons or switches',
    description: [
      'Built a C hardware emulator simulating a 32-bit register map with bitwise masking, status flags, and volatile memory registers to emulate I2C/SPI peripheral devices.',
      'Implemented a packed binary telemetry protocol using structs, CRC checksum validation, and an O(1) circular ring buffer for real-time error logging.',
      'Wrote a Python test harness and CLI tool to run automated sensor calibration sweeps, inject register faults, and verify bus integrity.'
    ]
  },
  {
    id: 'voxel',
    center: 0.6,
    side: 'left',
    slideSign: -1,
    title: 'Voxel Destruction Simulator',
    date: 'Sep 2025 – Dec 2025',
    tech: ['JavaScript', 'Three.js', 'WebGL'],
    link: 'https://hakob3215.github.io/DestructionSimulator/',
    linkLabel: 'Launch Live Demo',
    isGithub: false,
    hint: 'Interactive · Click the model',
    description: [
      'Built a custom web physics engine simulating rigid body dynamics, gravity, and radial impulses to model real-time structural collapse without external libraries.',
      'Achieved 60 FPS rendering of 10,000+ voxels via Geometry Instancing and a dynamic state-swapping algorithm converting static geometry to interactive debris upon impact.',
      'Optimized collision detection to O(1) using a spatial hashing system with coordinate-mapped lookups during high-density explosion events.'
    ]
  },
  {
    id: 'loopzoo',
    center: 0.8,
    side: 'right',
    slideSign: 1,
    title: 'LoopZoo',
    date: 'Apr 2025 – Jun 2025',
    tech: ['Node.js', 'React', 'Express', 'MongoDB', 'Socket.IO'],
    link: 'https://loopzoo.net',
    linkLabel: 'Visit Live Deployment',
    isGithub: false,
    hint: 'Interactive · Draw on the floor',
    description: [
      'Built a real-time multiplayer platform achieving sub-100ms sync latency using Node.js, Socket.IO, and WebRTC peer-to-peer streaming.',
      'Developed P2P Video and Audio Streaming capabilities, optimizing signaling pathways for low-latency communication between concurrent players.',
      'Deployed a room-based matchmaking system on Google App Engine (GCP) with MongoDB state management and Express REST APIs.'
    ]
  }
];

const SKILLS_LIST = [
  'C/C++',
  'Python',
  'Verilog',
  'TypeScript',
  'PyTorch',
  'Three.js',
  'WebGL',
  'React',
  'Node.js',
  'Xilinx Vivado',
  'Linux',
  'GCP',
];

const SCENE_STOPS = [0, 0.2, 0.4, 0.6, 0.8, 1.0];
const SNAP_STOP_ELEMENTS = SCENE_STOPS.map((stop) => (
  <div key={stop} className="snap-stop" aria-hidden="true" />
));

const HALF_WINDOW = 0.105;
const PROMOTE_WINDOW = 0.142; // 0.105 * 1.35: pre-promotes GPU layer before opacity > 0
const INFO_HALF_WINDOW = 0.14;

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

// Uniform stops [0, 0.2, ..., 1.0]: exact O(1) nearest-stop match (strict '<' tie-breaking)
function getNearestSceneIndex(p) {
  return Math.min(5, Math.max(0, Math.ceil(p * 5 - 0.5)));
}

function roundPx(v) {
  const r = Math.round(v * 100) / 100;
  return r === 0 ? 0 : r;
}

function makeOverlayCache() {
  return { visible: null, opacity: -1, transform: '', pe: null, willChange: null };
}

function syncOverlay(el, cache, rawOpacity, transformStr, pointerAuto, shouldPromote) {
  if (!el) return;

  if (cache.willChange !== shouldPromote) {
    cache.willChange = shouldPromote;
    el.style.willChange = shouldPromote ? 'opacity, transform' : 'auto';
  }

  const op =
    rawOpacity <= 0 ? 0 : rawOpacity >= 1 ? 1 : Math.round(rawOpacity * 1000) / 1000;

  if (op === 0) {
    if (cache.visible !== false) {
      cache.visible = false;
      cache.opacity = 0;
      cache.pe = false;
      el.style.opacity = '0';
      el.style.pointerEvents = 'none';
      el.style.visibility = 'hidden';
    }
    return;
  }

  if (cache.visible !== true) {
    cache.visible = true;
    el.style.visibility = 'visible';
  }
  if (cache.opacity !== op) {
    cache.opacity = op;
    el.style.opacity = String(op);
  }
  if (cache.transform !== transformStr) {
    cache.transform = transformStr;
    el.style.transform = transformStr;
  }
  if (cache.pe !== pointerAuto) {
    cache.pe = pointerAuto;
    el.style.pointerEvents = pointerAuto ? 'auto' : 'none';
  }
}

// Lazy-loaded WebGL canvas subscribed directly to scrollProgressRef (0 React renders per scroll frame)
const StageCanvasBridge = React.memo(function StageCanvasBridge({
  subscribeScroll,
  getScroll,
  loopZooAnimals,
  onNeuroZoomChange,
}) {
  return (
    <Suspense fallback={null}>
      <StageCanvas
        subscribeScroll={subscribeScroll}
        getScroll={getScroll}
        loopZooAnimals={loopZooAnimals}
        onNeuroZoomChange={onNeuroZoomChange}
      />
    </Suspense>
  );
});

const ConnectedHeader = React.memo(function ConnectedHeader({
  subscribeScene,
  getScene,
  onNavigate,
}) {
  const [currentSceneIndex, setCurrentSceneIndex] = useState(getScene);

  useEffect(() => {
    setCurrentSceneIndex(getScene());
    return subscribeScene(setCurrentSceneIndex);
  }, [subscribeScene, getScene]);

  return (
    <Header
      onNavigate={onNavigate}
      currentSceneIndex={currentSceneIndex}
    />
  );
});

const StageControls = React.memo(function StageControls({
  subscribeScene,
  getScene,
  onPrev,
  onNext,
  onJumpToIndex,
}) {
  const [currentSceneIndex, setCurrentSceneIndex] = useState(getScene);

  useEffect(() => {
    setCurrentSceneIndex(getScene());
    return subscribeScene(setCurrentSceneIndex);
  }, [subscribeScene, getScene]);

  const handleDotClick = useCallback(
    (e) => {
      const idx = Number(e.currentTarget.dataset.idx);
      if (!Number.isNaN(idx)) onJumpToIndex(idx);
    },
    [onJumpToIndex]
  );

  return (
    <div className="stage-controls">
      <button
        type="button"
        className="stage-nav-btn"
        disabled={currentSceneIndex === 0}
        onClick={onPrev}
      >
        &larr; Prev
      </button>
      <span className="stage-dots" aria-hidden="true">
        {SCENE_STOPS.map((stop, idx) => (
          <button
            key={stop}
            type="button"
            className={idx === currentSceneIndex ? 'stage-dot is-active' : 'stage-dot'}
            data-idx={idx}
            onClick={handleDotClick}
          />
        ))}
      </span>
      <button
        type="button"
        className="stage-nav-btn"
        disabled={currentSceneIndex === SCENE_STOPS.length - 1}
        onClick={onNext}
      >
        Next &rarr;
      </button>
    </div>
  );
});

const HeroOverlay = React.memo(function HeroOverlay({ overlayRef, onExploreProjects }) {
  return (
    <div ref={overlayRef} className="stage-overlay stage-hero">
      <h1 className="hero-title chrome-text">Hakob Atajyan</h1>
      <p className="hero-subtitle">
        UCLA M.S. &amp; B.S. Computer Science (GPA 3.88) &middot; Graduate Teaching Assistant
        for CS M152A Digital Design Lab
      </p>
      <div className="hero-actions">
        <button type="button" className="btn-silver" onClick={onExploreProjects}>
          Projects &darr;
        </button>
        <a href={resumePdf} target="_blank" rel="noopener noreferrer" className="btn-glass">
          Resume (PDF)
        </a>
        <a
          href="https://github.com/Hakob3215"
          target="_blank"
          rel="noopener noreferrer"
          className="btn-glass"
        >
          {GITHUB_ICON}
          GitHub
        </a>
        <a
          href="https://www.linkedin.com/in/hakob-atajyan"
          target="_blank"
          rel="noopener noreferrer"
          className="btn-glass"
        >
          {LINKEDIN_ICON}
          LinkedIn
        </a>
      </div>
      <div className="scroll-hint">Scroll to explore</div>
    </div>
  );
});

const ProjectOverlays = React.memo(function ProjectOverlays({ projectRefs }) {
  return PROJECT_SCENES.map((proj, idx) => (
    <div
      key={proj.id}
      ref={(el) => {
        projectRefs.current[idx] = el;
      }}
      className={`stage-overlay stage-project stage-project--${proj.side}`}
    >
      <span className="project-date">{proj.date}</span>
      <h2 className="project-title chrome-text">{proj.title}</h2>
      <div className="project-tech-pills">
        {proj.tech.map((t) => (
          <span key={t} className="tech-pill">
            {t}
          </span>
        ))}
      </div>
      <ul className="project-bullets">
        {proj.description.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
      {proj.link && (
        <a
          href={proj.link}
          target="_blank"
          rel="noopener noreferrer"
          className="project-link"
        >
          {proj.isGithub && GITHUB_ICON}
          {proj.linkLabel} &rarr;
        </a>
      )}
      {proj.hint && <p className="interaction-hint">{proj.hint}</p>}
    </div>
  ));
});

// Owns input & feedback state so keystrokes never re-render App, Header, or StageCanvas
const ZooStageForm = React.memo(function ZooStageForm({ loopZooAnimals, onAddAnimal }) {
  const [zooInput, setZooInput] = useState('');
  const [zooFeedback, setZooFeedback] = useState('');

  const lastZooAnimal = loopZooAnimals[loopZooAnimals.length - 1] || null;
  const requiredZooLetter = lastZooAnimal ? lastZooAnimal[lastZooAnimal.length - 1] : null;
  const isFirstLetterWrong = Boolean(
    requiredZooLetter && zooInput.length > 0 && zooInput[0].toLowerCase() !== requiredZooLetter
  );

  const handleZooChange = useCallback((e) => {
    setZooInput(e.target.value);
    setZooFeedback((prev) => (prev ? '' : prev));
  }, []);

  const handleZooSubmit = useCallback(
    (e) => {
      e.preventDefault();
      const trimmed = zooInput.trim();
      if (!trimmed) return;
      if (requiredZooLetter && trimmed[0].toLowerCase() !== requiredZooLetter) {
        setZooFeedback(`Must start with "${requiredZooLetter.toUpperCase()}"`);
        return;
      }
      const found = findAnimal(trimmed);
      if (!found) {
        setZooFeedback(`"${trimmed}" isn't in the zoo catalog`);
        return;
      }
      if (loopZooAnimals.includes(found.name)) {
        setZooFeedback(`${found.name} is already in the circle!`);
        return;
      }
      onAddAnimal(found.name);
      setZooInput('');
      setZooFeedback('');
    },
    [zooInput, requiredZooLetter, loopZooAnimals, onAddAnimal]
  );

  return (
    <>
      <form className="zoo-form" onSubmit={handleZooSubmit}>
        <div className="zoo-input-wrap">
          <div className="zoo-input-mirror" aria-hidden="true">
            {zooInput.length > 0 ? (
              <>
                <span className={isFirstLetterWrong ? 'is-wrong-letter' : undefined}>
                  {zooInput[0]}
                </span>
                <span>{zooInput.slice(1)}</span>
              </>
            ) : (
              <span className="zoo-placeholder">
                {requiredZooLetter
                  ? `Type an animal (${requiredZooLetter.toUpperCase()}...)`
                  : 'Type an animal name'}
              </span>
            )}
          </div>
          <input
            type="text"
            className="zoo-input"
            value={zooInput}
            onChange={handleZooChange}
            aria-label="Type an animal name"
            autoComplete="off"
            spellCheck="false"
          />
          <button
            type="submit"
            className="zoo-submit-circle"
            aria-label="Spawn animal"
            disabled={!zooInput.trim()}
          >
            {ARROW_UP_ICON}
          </button>
        </div>
      </form>
      {zooFeedback && <div className="zoo-feedback">{zooFeedback}</div>}
    </>
  );
});

const InfoOverlay = React.memo(function InfoOverlay({ overlayRef }) {
  return (
    <div ref={overlayRef} className="stage-overlay stage-info">
      <div className="stage-info-grid">
        <div className="stage-info-col">
          <div className="section-eyebrow">Education</div>
          <h3 className="chrome-subtle">UCLA</h3>
          <p className="info-muted info-location">
            Los Angeles, CA &middot; Computer Science
          </p>
          <p className="info-line">M.S. Computer Science &middot; Expected Jun 2028</p>
          <p className="info-line">B.S. Computer Science &middot; Jun 2026</p>
          <p className="info-muted">GPA 3.88 &middot; Dean&rsquo;s List (5x)</p>
        </div>

        <div className="stage-info-col">
          <div className="section-eyebrow">Experience</div>
          <h3 className="chrome-subtle">Graduate Teaching Assistant</h3>
          <p className="info-line">UCLA CS M152A (Digital Design Lab) &middot; Sep 2026 – Present</p>
          <p className="info-muted">Verilog HDL, RTL simulation, Artix-7 FPGA synthesis in Vivado</p>
          <p className="info-line info-line--spaced">
            ANS Construction &middot; Expense Management (2026)
          </p>
          <p className="info-muted">
            Drafted CAD floor plans and site height maps for construction projects
          </p>
        </div>

        <div className="stage-info-col">
          <div className="section-eyebrow">Technical Skills</div>
          <div className="pill-wrap">
            {SKILLS_LIST.map((skill) => (
              <span key={skill} className="tech-pill">
                {skill}
              </span>
            ))}
          </div>
          <div className="footer-links">
            <a href="mailto:hakobatajyan@gmail.com">hakobatajyan@gmail.com</a>
            <a href="https://github.com/Hakob3215" target="_blank" rel="noopener noreferrer">
              {GITHUB_ICON}
              GitHub
            </a>
            <a
              href="https://www.linkedin.com/in/hakob-atajyan"
              target="_blank"
              rel="noopener noreferrer"
            >
              {LINKEDIN_ICON}
              LinkedIn
            </a>
          </div>
        </div>
      </div>
    </div>
  );
});

function App() {
  const [loopZooAnimals, setLoopZooAnimals] = useState([]);

  // Continuous scroll & zoom state live in refs; zero App re-renders per scroll/zoom frame
  const scrollProgressRef = useRef(0);
  const neuroZoomFadeRef = useRef(0);
  const currentSceneIdxRef = useRef(0);
  const targetSceneIdxRef = useRef(0);
  const maxScrollRef = useRef(0);
  const animRafRef = useRef(null);
  const isProgrammaticRef = useRef(false);
  const snapDisabledRef = useRef(false);
  const interruptAttachedRef = useRef(false);
  const backToTopVisibleRef = useRef(false);

  // Micro-subscriptions for StageCanvasBridge (continuous) & Header/StageControls (discrete 0..5)
  const scrollListenersRef = useRef(new Set());
  const sceneListenersRef = useRef(new Set());

  // Direct DOM refs & per-overlay dirty caches
  const heroRef = useRef(null);
  const projectRefs = useRef([]);
  const zooHeaderRef = useRef(null);
  const infoRef = useRef(null);
  const backToTopRef = useRef(null);
  const overlayCacheRef = useRef({
    hero: makeOverlayCache(),
    projects: [
      makeOverlayCache(),
      makeOverlayCache(),
      makeOverlayCache(),
      makeOverlayCache(),
    ],
    zoo: makeOverlayCache(),
    info: makeOverlayCache(),
  });

  const getScroll = useCallback(() => scrollProgressRef.current, []);
  const subscribeScroll = useCallback((fn) => {
    const set = scrollListenersRef.current;
    set.add(fn);
    return () => {
      set.delete(fn);
    };
  }, []);

  const getScene = useCallback(() => currentSceneIdxRef.current, []);
  const subscribeScene = useCallback((fn) => {
    const set = sceneListenersRef.current;
    set.add(fn);
    return () => {
      set.delete(fn);
    };
  }, []);

  const updateNeuroOverlay = useCallback((p, zoomFade) => {
    const proj = PROJECT_SCENES[0];
    const dist = p - proj.center;
    const absDist = Math.abs(dist);
    const shouldPromote = absDist < PROMOTE_WINDOW;

    if (absDist >= HALF_WINDOW) {
      syncOverlay(projectRefs.current[0], overlayCacheRef.current.projects[0], 0, '', false, shouldPromote);
      return;
    }

    const baseOpacity = Math.max(0, Math.min(1, 1 - Math.pow(absDist / HALF_WINDOW, 2.2)));
    const norm = dist / HALF_WINDOW;
    const cardOpacity = baseOpacity * (1 - zoomFade);
    const cardTranslateX = roundPx(norm * 60 - zoomFade * 90);
    syncOverlay(
      projectRefs.current[0],
      overlayCacheRef.current.projects[0],
      cardOpacity,
      `translate3d(${cardTranslateX}px, 0, 0)`,
      cardOpacity > 0.25,
      shouldPromote
    );
  }, []);

  const applyAllOverlays = useCallback(
    (p, zoomFade) => {
      const caches = overlayCacheRef.current;

      // Scene 0: Hero (0.00 -> 0.12)
      const heroPromote = p < 0.16;
      if (p >= 0.12) {
        syncOverlay(heroRef.current, caches.hero, 0, '', false, heroPromote);
      } else {
        const heroOpacity = Math.max(0, Math.min(1, 1 - p / 0.12));
        const heroY = roundPx(-p * 220);
        syncOverlay(
          heroRef.current,
          caches.hero,
          heroOpacity,
          `translate3d(0, ${heroY}px, 0)`,
          heroOpacity > 0.2,
          heroPromote
        );
      }

      // Scene 1: NeuroCraft (with zoomFade)
      updateNeuroOverlay(p, zoomFade);

      // Scenes 2-4: VHDE, Voxel, LoopZoo (+ shared metrics for LoopZoo stage header)
      for (let i = 1; i < PROJECT_SCENES.length; i++) {
        const proj = PROJECT_SCENES[i];
        const dist = p - proj.center;
        const absDist = Math.abs(dist);
        const shouldPromote = absDist < PROMOTE_WINDOW;

        if (absDist >= HALF_WINDOW) {
          syncOverlay(projectRefs.current[i], caches.projects[i], 0, '', false, shouldPromote);
          if (i === 3) {
            syncOverlay(zooHeaderRef.current, caches.zoo, 0, '', false, shouldPromote);
          }
          continue;
        }

        const opacity = Math.max(0, Math.min(1, 1 - Math.pow(absDist / HALF_WINDOW, 2.2)));
        const norm = dist / HALF_WINDOW;
        const translateX = roundPx(norm * proj.slideSign * -60);
        const pe = opacity > 0.25;
        syncOverlay(
          projectRefs.current[i],
          caches.projects[i],
          opacity,
          `translate3d(${translateX}px, 0, 0)`,
          pe,
          shouldPromote
        );

        if (i === 3) {
          const zooX = roundPx(norm * 60);
          syncOverlay(
            zooHeaderRef.current,
            caches.zoo,
            opacity,
            `translate3d(calc(-50% + ${zooX}px), 0, 0)`,
            pe,
            shouldPromote
          );
        }
      }

      // Scene 5: Background / Info (0.86 -> 1.00)
      const infoPromote = p > 0.8;
      if (p <= 1.0 - INFO_HALF_WINDOW) {
        syncOverlay(infoRef.current, caches.info, 0, '', false, infoPromote);
      } else if (p >= 0.98) {
        syncOverlay(infoRef.current, caches.info, 1, 'translate3d(0, 0px, 0)', true, infoPromote);
      } else {
        const dist = p - 1.0;
        const absDist = -dist;
        const opacity = Math.max(0, Math.min(1, 1 - Math.pow(absDist / INFO_HALF_WINDOW, 2.2)));
        const norm = dist / INFO_HALF_WINDOW;
        const infoY = roundPx(norm * -40);
        syncOverlay(
          infoRef.current,
          caches.info,
          opacity,
          `translate3d(0, ${infoY}px, 0)`,
          opacity > 0.25,
          infoPromote
        );
      }

      // Floating Back-to-Top button visibility toggle
      const showTop = p > 0.1;
      if (backToTopRef.current && backToTopVisibleRef.current !== showTop) {
        backToTopVisibleRef.current = showTop;
        backToTopRef.current.classList.toggle('is-visible', showTop);
      }
    },
    [updateNeuroOverlay]
  );

  const pushProgress = useCallback(
    (p, force = false) => {
      if (!force && Math.abs(p - scrollProgressRef.current) < 1e-6) return;
      scrollProgressRef.current = p;

      applyAllOverlays(p, neuroZoomFadeRef.current);

      const nextSceneIdx = getNearestSceneIndex(p);
      if (!isProgrammaticRef.current) {
        targetSceneIdxRef.current = nextSceneIdx;
      }
      if (nextSceneIdx !== currentSceneIdxRef.current) {
        currentSceneIdxRef.current = nextSceneIdx;
        sceneListenersRef.current.forEach((fn) => fn(nextSceneIdx));
      }

      scrollListenersRef.current.forEach((fn) => fn(p));
    },
    [applyAllOverlays]
  );

  // Zero-render NeuroCraft zoom handler: mutates only the NeuroCraft card DOM node
  const handleNeuroZoomChange = useCallback(
    (zoomFade) => {
      neuroZoomFadeRef.current = zoomFade;
      updateNeuroOverlay(scrollProgressRef.current, zoomFade);
    },
    [updateNeuroOverlay]
  );

  // Lazy-attached user interrupt listener: 0 wheel/touchstart overhead while idle/browsing
  const onUserInputRef = useRef(null);

  const detachInterruptListeners = useCallback(() => {
    if (!interruptAttachedRef.current || !onUserInputRef.current) return;
    interruptAttachedRef.current = false;
    window.removeEventListener('wheel', onUserInputRef.current);
    window.removeEventListener('touchstart', onUserInputRef.current);
  }, []);

  const cancelAutoScroll = useCallback(() => {
    if (animRafRef.current !== null) {
      cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }
    if (snapDisabledRef.current) {
      document.documentElement.style.scrollSnapType = '';
      snapDisabledRef.current = false;
    }
    detachInterruptListeners();
    isProgrammaticRef.current = false;
  }, [detachInterruptListeners]);

  onUserInputRef.current = (e) => {
    if (!isProgrammaticRef.current) return;
    if (e.type === 'wheel' && Math.abs(e.deltaY) < 6) return;
    cancelAutoScroll();
  };

  const attachInterruptListeners = useCallback(() => {
    if (interruptAttachedRef.current || !onUserInputRef.current) return;
    interruptAttachedRef.current = true;
    window.addEventListener('wheel', onUserInputRef.current, { passive: true });
    window.addEventListener('touchstart', onUserInputRef.current, { passive: true });
  }, []);

  const scrollToProgress = useCallback(
    (targetProgress, duration = 650) => {
      cancelAutoScroll();

      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      maxScrollRef.current = maxScroll;

      if (maxScroll <= 0 || window.innerWidth <= 900) {
        // Mobile locked-scroll mode: animate scrollProgress directly without
        // touchstart-interrupt freezing halfway between scenes
        const startP = scrollProgressRef.current;
        const distP = targetProgress - startP;
        if (Math.abs(distP) < 0.002) return;
        isProgrammaticRef.current = true;
        const startTime = performance.now();
        const stepProgress = (now) => {
          const t = Math.min(1, (now - startTime) / duration);
          pushProgress(startP + distP * easeInOutCubic(t));
          if (t < 1) {
            animRafRef.current = requestAnimationFrame(stepProgress);
          } else {
            animRafRef.current = null;
            isProgrammaticRef.current = false;
          }
        };
        animRafRef.current = requestAnimationFrame(stepProgress);
        return;
      }

      const startY = window.scrollY;
      const targetY = targetProgress * maxScroll;
      const distance = targetY - startY;
      if (Math.abs(distance) < 2) return;

      isProgrammaticRef.current = true;
      // Disable native snap during programmatic animation so it glides smoothly
      document.documentElement.style.scrollSnapType = 'none';
      snapDisabledRef.current = true;
      attachInterruptListeners();
      const startTime = performance.now();

      const step = (now) => {
        const t = Math.min(1, (now - startTime) / duration);
        const nextY = startY + distance * easeInOutCubic(t);
        window.scrollTo({
          top: nextY,
          behavior: 'instant',
        });
        pushProgress(Math.max(0, Math.min(1, nextY / maxScroll)));
        if (t < 1) {
          animRafRef.current = requestAnimationFrame(step);
        } else {
          animRafRef.current = null;
          document.documentElement.style.scrollSnapType = '';
          snapDisabledRef.current = false;
          detachInterruptListeners();
          isProgrammaticRef.current = false;
        }
      };

      animRafRef.current = requestAnimationFrame(step);
    },
    [attachInterruptListeners, cancelAutoScroll, detachInterruptListeners, pushProgress]
  );

  // Sync initial overlay state before first browser paint (handles scroll restoration seamlessly)
  useLayoutEffect(() => {
    const caches = overlayCacheRef.current;
    caches.hero = makeOverlayCache();
    caches.projects = [
      makeOverlayCache(),
      makeOverlayCache(),
      makeOverlayCache(),
      makeOverlayCache(),
    ];
    caches.zoo = makeOverlayCache();
    caches.info = makeOverlayCache();
    backToTopVisibleRef.current = false;

    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    maxScrollRef.current = maxScroll;
    const initialP = maxScroll > 0 ? Math.max(0, Math.min(1, window.scrollY / maxScroll)) : scrollProgressRef.current;
    pushProgress(initialP, true);
  }, [pushProgress]);

  useEffect(() => {
    let scrollRaf = null;

    const readScroll = () => {
      scrollRaf = null;
      const maxScroll = maxScrollRef.current;
      if (maxScroll <= 0 || window.innerWidth <= 900) return;
      const p = Math.max(0, Math.min(1, window.scrollY / maxScroll));
      pushProgress(p);
    };

    const onScroll = () => {
      if (scrollRaf !== null) return;
      scrollRaf = requestAnimationFrame(readScroll);
    };

    const onResize = () => {
      maxScrollRef.current = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );
      onScroll();
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });

    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(onResize);
      ro.observe(document.documentElement);
    }

    return () => {
      if (scrollRaf !== null) cancelAnimationFrame(scrollRaf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (ro) ro.disconnect();
      cancelAutoScroll();
    };
  }, [cancelAutoScroll, pushProgress]);

  const stepScene = useCallback(
    (delta) => {
      const nextIdx = Math.max(
        0,
        Math.min(SCENE_STOPS.length - 1, targetSceneIdxRef.current + delta)
      );
      targetSceneIdxRef.current = nextIdx;
      scrollToProgress(SCENE_STOPS[nextIdx], 650);
    },
    [scrollToProgress]
  );

  // Keyboard navigation (ArrowDown/ArrowRight/PageDown & ArrowUp/ArrowLeft/PageUp)
  useEffect(() => {
    const onKeyDown = (e) => {
      const target = e.target;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        stepScene(1);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        stepScene(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepScene]);

  // Mobile vertical swipe navigation (matches laptop vertical scroll-snap feel)
  useEffect(() => {
    let swipeActive = false;
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let scrollBox = null;
    let startScrollTop = 0;

    const onTouchStart = (e) => {
      if (window.innerWidth > 900 || e.touches.length !== 1) {
        swipeActive = false;
        return;
      }
      const target = e.target;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.closest?.('.site-header, .zoo-input-wrap'))
      ) {
        swipeActive = false;
        return;
      }
      // Preserve single-finger 3D drag/draw on NeuroCraft (scene 1) & LoopZoo (scene 4) canvas
      const sceneIdx = currentSceneIdxRef.current;
      if (target && target.tagName === 'CANVAS' && (sceneIdx === 1 || sceneIdx === 4)) {
        swipeActive = false;
        return;
      }

      const touch = e.touches[0];
      swipeActive = true;
      startX = touch.clientX;
      startY = touch.clientY;
      startTime = performance.now();

      const candidate = target?.closest?.('.stage-project, .stage-info') || null;
      if (candidate && candidate.scrollHeight > candidate.clientHeight + 2) {
        scrollBox = candidate;
        startScrollTop = candidate.scrollTop;
      } else {
        scrollBox = null;
        startScrollTop = 0;
      }
    };

    const onTouchMove = (e) => {
      if (swipeActive && e.touches.length > 1) {
        swipeActive = false;
      }
    };

    const onTouchEnd = (e) => {
      if (!swipeActive || e.changedTouches.length === 0) return;
      swipeActive = false;

      const touch = e.changedTouches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      const elapsed = performance.now() - startTime;

      if (elapsed > 900 || Math.abs(dy) < 40 || Math.abs(dy) < Math.abs(dx) * 1.2) {
        return;
      }

      if (scrollBox) {
        if (dy < 0) {
          // Swiping up -> next scene only if already at bottom of scrollable text
          const atBottom = startScrollTop + scrollBox.clientHeight >= scrollBox.scrollHeight - 6;
          if (!atBottom) return;
        } else {
          // Swiping down -> prev scene only if already at top of scrollable text
          if (startScrollTop > 6) return;
        }
      }

      stepScene(dy < 0 ? 1 : -1);
    };

    const onTouchCancel = () => {
      swipeActive = false;
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchCancel, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [stepScene]);

  const handleHeaderNavigate = useCallback(
    (prog) => {
      const idx = SCENE_STOPS.indexOf(prog);
      if (idx !== -1) targetSceneIdxRef.current = idx;
      scrollToProgress(prog, 700);
    },
    [scrollToProgress]
  );

  const handlePrev = useCallback(() => stepScene(-1), [stepScene]);
  const handleNext = useCallback(() => stepScene(1), [stepScene]);

  const handleJumpToIndex = useCallback(
    (idx) => {
      targetSceneIdxRef.current = idx;
      scrollToProgress(SCENE_STOPS[idx]);
    },
    [scrollToProgress]
  );

  const handleExploreProjects = useCallback(() => {
    targetSceneIdxRef.current = 1;
    scrollToProgress(0.2);
  }, [scrollToProgress]);

  const handleBackToTop = useCallback(() => {
    targetSceneIdxRef.current = 0;
    scrollToProgress(0, 1400);
  }, [scrollToProgress]);

  const handleAddZooAnimal = useCallback((name) => {
    setLoopZooAnimals((prev) => [...prev, name]);
  }, []);

  return (
    <div className="App">
      <ConnectedHeader
        subscribeScene={subscribeScene}
        getScene={getScene}
        onNavigate={handleHeaderNavigate}
      />

      {/* Native CSS scroll-snap track driving the single stage */}
      <div className="scroll-track">
        {SNAP_STOP_ELEMENTS}
        <div className="stage-viewport">
          <StageCanvasBridge
            subscribeScroll={subscribeScroll}
            getScroll={getScroll}
            loopZooAnimals={loopZooAnimals}
            onNeuroZoomChange={handleNeuroZoomChange}
          />

          {/* Scene 0: Hero */}
          <HeroOverlay overlayRef={heroRef} onExploreProjects={handleExploreProjects} />

          {/* Scenes 1-4: Alternating Project Text Opposite the 3D Statue */}
          <ProjectOverlays projectRefs={projectRefs} />

          {/* LoopZoo AI-Chat-Style Input Above the 3D Arena */}
          <div ref={zooHeaderRef} className="stage-overlay zoo-stage-header">
            <ZooStageForm loopZooAnimals={loopZooAnimals} onAddAnimal={handleAddZooAnimal} />
          </div>

          {/* Scene 5: Education, Experience & Skills */}
          <InfoOverlay overlayRef={infoRef} />

          {/* Gentle Stage Navigation Controls */}
          <StageControls
            subscribeScene={subscribeScene}
            getScene={getScene}
            onPrev={handlePrev}
            onNext={handleNext}
            onJumpToIndex={handleJumpToIndex}
          />

          {/* Floating Back to Top Button */}
          <button
            ref={backToTopRef}
            type="button"
            className="back-to-top-btn"
            onClick={handleBackToTop}
            aria-label="Back to top"
          >
            &uarr; Top
          </button>
        </div>
      </div>
    </div>
  );
}

export default App;
