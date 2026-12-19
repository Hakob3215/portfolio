import React, { useCallback } from 'react';
import resumePdf from '../assets/Hakob_Atajyan_R.pdf';

const NAV_ITEMS = [
  { label: 'NeuroCraft', progress: 0.2, sceneIdx: 1 },
  { label: 'VHDE', progress: 0.4, sceneIdx: 2 },
  { label: 'Voxel Sim', progress: 0.6, sceneIdx: 3 },
  { label: 'LoopZoo', progress: 0.8, sceneIdx: 4 },
  { label: 'Background', progress: 1.0, sceneIdx: 5 },
];

const Header = React.memo(function Header({
  onNavigate,
  currentSceneIndex,
  totalScenes,
  onPrev,
  onNext,
}) {
  const handleNavClick = useCallback(
    (e) => {
      const progress = Number(e.currentTarget.dataset.progress);
      if (!Number.isNaN(progress)) {
        onNavigate(progress);
      }
    },
    [onNavigate]
  );

  return (
    <header className="site-header">
      <button
        type="button"
        className="nav-brand chrome-subtle nav-btn desktop-only"
        data-progress="0"
        onClick={handleNavClick}
      >
        Hakob Atajyan
      </button>
      <button
        type="button"
        className="nav-btn mobile-only"
        data-progress="0"
        onClick={handleNavClick}
      >
        Top
      </button>

      <nav className="nav-links" aria-label="Primary">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.label}
            type="button"
            className={currentSceneIndex === item.sceneIdx ? 'nav-btn is-active' : 'nav-btn'}
            data-progress={item.progress}
            onClick={handleNavClick}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div className="mobile-nav-controls">
        <button
          type="button"
          className="nav-btn"
          disabled={currentSceneIndex === 0}
          onClick={onPrev}
        >
          &larr; Prev
        </button>
        <span className="mobile-stage-counter">
          {currentSceneIndex + 1} / {totalScenes}
        </span>
        <button
          type="button"
          className="nav-btn"
          disabled={currentSceneIndex === totalScenes - 1}
          onClick={onNext}
        >
          Next &rarr;
        </button>
      </div>

      <a href={resumePdf} target="_blank" rel="noopener noreferrer" className="nav-cta">
        Resume
      </a>
    </header>
  );
});

export default Header;
