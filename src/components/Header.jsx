import React, { useCallback } from 'react';
import resumePdf from '../assets/Hakob_Atajyan_R.pdf';

const NAV_ITEMS = [
  { label: 'NeuroCraft', progress: 0.2, sceneIdx: 1 },
  { label: 'VHDE', progress: 0.4, sceneIdx: 2 },
  { label: 'Voxel Sim', progress: 0.6, sceneIdx: 3 },
  { label: 'LoopZoo', progress: 0.8, sceneIdx: 4 },
  { label: 'Background', progress: 1.0, sceneIdx: 5 },
];

const MOBILE_DOTS = [
  { label: 'Intro', progress: 0, sceneIdx: 0 },
  ...NAV_ITEMS,
];

const Header = React.memo(function Header({
  onNavigate,
  currentSceneIndex,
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

      <div className="mobile-nav-controls" role="navigation" aria-label="Scene navigation">
        {MOBILE_DOTS.map((dot) => (
          <button
            key={dot.sceneIdx}
            type="button"
            className={currentSceneIndex === dot.sceneIdx ? 'mobile-stage-dot is-active' : 'mobile-stage-dot'}
            data-progress={dot.progress}
            onClick={handleNavClick}
            aria-label={`Go to ${dot.label}`}
            aria-current={currentSceneIndex === dot.sceneIdx ? 'step' : undefined}
          />
        ))}
      </div>

      <a href={resumePdf} target="_blank" rel="noopener noreferrer" className="nav-cta">
        Resume
      </a>
    </header>
  );
});

export default Header;
