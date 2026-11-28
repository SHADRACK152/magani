import React, { useState } from "react";
import type { AppPage } from "../App";
import type { PageTranslation } from "../data/translations";

interface NavbarProps {
  onNavigate: (page: AppPage) => void;
  t: PageTranslation;
  onGoToAuth: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ onNavigate, t, onGoToAuth }) => {
  const [menuOpen, setMenuOpen] = useState(false);

  const closeMenu = () => setMenuOpen(false);

  return (
    <nav className="navbar container" aria-label="Primary Navigation">
      <a href="#top" className="brand" aria-label="Magani Home">
        <span className="brand-icon" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <path
              d="M12 2.5C7.8 2.5 4.5 6.1 4.5 10.6C4.5 16.4 10.4 20.6 12 21.5C13.6 20.6 19.5 16.4 19.5 10.6C19.5 6.1 16.2 2.5 12 2.5Z"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <path
              d="M7.5 11.5H9.8L11.1 8.5L13.1 14.5L14.4 11.5H16.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <span className="brand-name">Magani</span>
      </a>

      <button
        className="mobile-menu-btn"
        type="button"
        aria-label="Toggle navigation menu"
        aria-expanded={menuOpen}
        aria-controls="nav-links"
        onClick={() => setMenuOpen((prev) => !prev)}
      >
        <span />
        <span />
      </button>

      <div className={`nav-right ${menuOpen ? "is-open" : ""}`} id="nav-links">
        <ul className="nav-links">
          <li>
            <a href="#how-it-works" onClick={closeMenu}>
              {t.nav.howItWorks}
            </a>
          </li>
          <li>
            <a href="#features" onClick={closeMenu}>
              {t.nav.features}
            </a>
          </li>
          <li>
            <a href="#impact" onClick={closeMenu}>
              {t.nav.impact}
            </a>
          </li>
          <li>
            <a
              href="#/docs"
              onClick={(e) => {
                e.preventDefault();
                closeMenu();
                onNavigate("docs");
              }}
            >
              {t.nav.documentation}
            </a>
          </li>
        </ul>
        <button
          className="btn-outline-pill"
          type="button"
          onClick={() => {
            closeMenu();
            onGoToAuth();
          }}
        >
          Sign In
        </button>
      </div>
    </nav>
  );
};
