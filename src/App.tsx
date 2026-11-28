import React, { useEffect, useState } from "react";
import { EarthyBanner } from "./components/EarthyBanner";
import { EvidenceSection } from "./components/EvidenceSection";
import { FocusSection } from "./components/FocusSection";
import { Footer } from "./components/Footer";
import { HeroSection } from "./components/HeroSection";
import { ImpactSection } from "./components/ImpactSection";
import { MaganiModal } from "./components/MaganiModal";
import { ProductSection } from "./components/ProductSection";
import { WorkflowSection } from "./components/WorkflowSection";
import { AuthPage } from "./pages/AuthPage";
import { ClinicDashboard } from "./pages/ClinicDashboard";
import { InfoPage } from "./pages/InfoPage";
import { SupervisorDashboard } from "./pages/SupervisorDashboard";
import { SupplierDashboard } from "./pages/SupplierDashboard";
import { INFO_PAGES, type SubPageId } from "./data/pagesData";
import {
  clearSession,
  loadSession,
  saveSession,
  type MaganiSession,
} from "./data/sessionStore";
import { MaganiProvider } from "./data/sharedStore";
import type { DashboardRoleView } from "./components/RoleSwitcherBar";
import { TRANSLATIONS } from "./data/translations";
import type { LanguageCode, ModalKind } from "./types";

const LANG_ORDER: LanguageCode[] = ["en", "sw", "ha"];

export type AppPage =
  | "landing"
  | "auth"
  | "dashboard"
  | "supplier-dashboard"
  | "supervisor-dashboard"
  | SubPageId;

function getPageFromHash(): AppPage {
  const hash = window.location.hash.replace(/^#\/?/, "");
  if (hash === "auth") return "auth";
  if (hash === "dashboard") return "dashboard";
  if (hash === "supplier-dashboard") return "supplier-dashboard";
  if (hash === "supervisor-dashboard") return "supervisor-dashboard";
  if (hash in INFO_PAGES) return hash as SubPageId;
  return "landing";
}

function dashboardForSession(session: MaganiSession): AppPage {
  if (session.organizationType === "supplier") return "supplier-dashboard";
  if (session.organizationType === "supervisor") return "supervisor-dashboard";
  return "dashboard";
}

export const App: React.FC = () => {
  const [page, setPage] = useState<AppPage>(() => getPageFromHash());
  const [activeModal, setActiveModal] = useState<ModalKind>(null);
  const [session, setSession] = useState<MaganiSession | null>(() => loadSession());
  const [lang, setLang] = useState<LanguageCode>(() => {
    const saved = localStorage.getItem("magani-lang") as LanguageCode | null;
    return saved && LANG_ORDER.includes(saved) ? saved : "en";
  });

  const t = TRANSLATIONS[lang];

  const navigate = (nextPage: AppPage) => {
    setPage(nextPage);
    if (nextPage === "landing") {
      if (window.location.hash.startsWith("#/")) {
        window.history.pushState(null, "", window.location.pathname);
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      window.location.hash = `#/${nextPage}`;
    }
  };

  useEffect(() => {
    const onHashChange = () => setPage(getPageFromHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const handleCycleLanguage = () => {
    const next = LANG_ORDER[(LANG_ORDER.indexOf(lang) + 1) % LANG_ORDER.length];
    setLang(next);
    localStorage.setItem("magani-lang", next);
  };

  const handleLoginSuccess = (newSession: MaganiSession) => {
    saveSession(newSession);
    setSession(newSession);
    navigate(dashboardForSession(newSession));
  };

  const handleSignOut = () => {
    clearSession();
    setSession(null);
    navigate("auth");
  };

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (page !== "landing") return;
    const elements = document.querySelectorAll<HTMLElement>(".reveal");
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [page]);

  const handleSwitchRole = (role: DashboardRoleView) => {
    if (role === "supplier") navigate("supplier-dashboard");
    else if (role === "supervisor") navigate("supervisor-dashboard");
    else navigate("dashboard");
  };

  if (page === "auth") {
    return (
      <MaganiProvider>
        <AuthPage
          onBack={() => navigate("landing")}
          onLoginSuccess={handleLoginSuccess}
        />
        <MaganiModal modal={activeModal} onClose={() => setActiveModal(null)} />
      </MaganiProvider>
    );
  }

  if (page === "dashboard") {
    return (
      <MaganiProvider>
        <ClinicDashboard
          session={session}
          onBackHome={() => navigate("landing")}
          onSignOut={handleSignOut}
          onSwitchRole={handleSwitchRole}
        />
      </MaganiProvider>
    );
  }

  if (page === "supplier-dashboard") {
    return (
      <MaganiProvider>
        <SupplierDashboard
          session={session}
          onBackHome={() => navigate("landing")}
          onSignOut={handleSignOut}
          onSwitchRole={handleSwitchRole}
        />
      </MaganiProvider>
    );
  }

  if (page === "supervisor-dashboard") {
    return (
      <MaganiProvider>
        <SupervisorDashboard
          session={session}
          onBackHome={() => navigate("landing")}
          onSignOut={handleSignOut}
          onSwitchRole={handleSwitchRole}
        />
      </MaganiProvider>
    );
  }

  if (page !== "landing") {
    return (
      <>
        <InfoPage
          pageId={page}
          onBackHome={() => navigate("landing")}
          onGoToAuth={() => navigate("auth")}
        />
        <Footer onNavigate={navigate} t={t} onCycleLanguage={handleCycleLanguage} />
      </>
    );
  }

  return (
    <>
      <HeroSection
        onNavigate={navigate}
        t={t}
        onGoToAuth={() => navigate("auth")}
      />
      <main>
        <FocusSection onNavigate={navigate} t={t} />
        <ProductSection onNavigate={navigate} t={t} />
        <EvidenceSection t={t} />
        <WorkflowSection onNavigate={navigate} t={t} />
        <ImpactSection t={t} />
        <EarthyBanner t={t} />
      </main>
      <Footer onNavigate={navigate} t={t} onCycleLanguage={handleCycleLanguage} />
      <MaganiModal modal={activeModal} onClose={() => setActiveModal(null)} />
    </>
  );
};

export default App;
