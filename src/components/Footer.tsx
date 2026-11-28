import React, { useState } from "react";
import type { AppPage } from "../App";
import type { SubPageId } from "../data/pagesData";
import type { PageTranslation } from "../data/translations";

interface FooterProps {
  onNavigate: (page: AppPage) => void;
  t: PageTranslation;
  onCycleLanguage: () => void;
}

export const Footer: React.FC<FooterProps> = ({
  onNavigate,
  t,
  onCycleLanguage,
}) => {
  const [email, setEmail] = useState("");
  const [feedback, setFeedback] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    const cleanEmail = email.trim();
    fetch("/api/newsletter", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: cleanEmail }),
    }).catch(() => {});
    setFeedback(`${t.footer.subscribedPrefix} ${cleanEmail} ${t.footer.subscribedSuffix}`);
    setEmail("");
  };

  const columns: {
    heading: string;
    links: { label: string; page: SubPageId }[];
  }[] = [
    {
      heading: t.footer.columns.platforms,
      links: [
        { label: t.footer.columns.pwa, page: "pwa-radar" },
        { label: t.footer.columns.sms, page: "offline-sms" },
        { label: t.footer.columns.native, page: "mobile-app" },
      ],
    },
    {
      heading: t.footer.columns.about,
      links: [
        { label: t.footer.columns.mission, page: "mission" },
        { label: t.footer.columns.pilots, page: "pilot-studies" },
        { label: t.footer.columns.partners, page: "partners" },
      ],
    },
    {
      heading: t.footer.columns.resources,
      links: [
        { label: t.footer.columns.techDocs, page: "docs" },
        { label: t.footer.columns.metrics, page: "metrics" },
        { label: t.footer.columns.compliance, page: "compliance" },
      ],
    },
  ];

  return (
    <footer className="footer-shell" id="documentation">
      <div className="container">
        <div className="footer-card">
          <div className="footer-top">
            <div className="footer-brand-col">
              <a href="#top" className="footer-brand">
                <span className="footer-brand-badge" aria-hidden="true">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                    <path
                      d="M12 2.5C7.8 2.5 4.5 6.1 4.5 10.6C4.5 16.4 10.4 20.6 12 21.5C13.6 20.6 19.5 16.4 19.5 10.6C19.5 6.1 16.2 2.5 12 2.5Z"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    />
                    <path
                      d="M7.5 11.5H9.8L11.1 8.5L13.1 14.5L14.4 11.5H16.5"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <span className="footer-brand-name">Magani</span>
              </a>
              <p className="footer-tagline">{t.footer.tagline}</p>
              <form className="footer-email-form" onSubmit={handleSubmit}>
                <label htmlFor="footer-email" className="sr-only">
                  {t.footer.emailPlaceholder}
                </label>
                <input
                  type="email"
                  id="footer-email"
                  name="email"
                  placeholder={t.footer.emailPlaceholder}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
                <button type="submit" className="email-submit-btn" aria-label="Submit email">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                    <path
                      d="M5 12H19M19 12L13 6M19 12L13 18"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              </form>
              <p className="form-feedback" aria-live="polite">
                {feedback}
              </p>
            </div>

            <div className="footer-links-grid">
              {columns.map((col) => (
                <div className="footer-col" key={col.heading}>
                  <h4>{col.heading}</h4>
                  <ul>
                    {col.links.map((link) => (
                      <li key={link.label}>
                        <button
                          type="button"
                          className="footer-link-btn"
                          onClick={() => onNavigate(link.page)}
                        >
                          {link.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          <div className="footer-bottom">
            <p className="footer-copyright">{t.footer.copyright}</p>
            <button
              type="button"
              className="lang-pill"
              onClick={onCycleLanguage}
              aria-label="Language selector"
              title="Switch language (English / Kiswahili / Hausa)"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5" />
                <path
                  d="M3.6 9H20.4M3.6 15H20.4M12 3C14.5 5.6 15.8 8.7 15.8 12C15.8 15.3 14.5 18.4 12 21C9.5 18.4 8.2 15.3 8.2 12C8.2 8.7 9.5 5.6 12 3Z"
                  stroke="currentColor"
                  strokeWidth="1.4"
                />
              </svg>
              <span>{t.langLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};
