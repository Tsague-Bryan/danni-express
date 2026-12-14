import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { SocketProvider } from "./context/SocketContext";
import { LoginPage } from "./pages/LoginPage";
import { AdminDashboard } from "./pages/AdminDashboard";
import { DispatchDashboard } from "./pages/DispatchDashboard";
import { DriverDashboard } from "./pages/DriverDashboard";
import { PartnerDashboard } from "./pages/PartnerDashboard";
import { PartnerOrders } from "./pages/PartnerOrders";
import { PartnerStock } from "./pages/PartnerStock";
import { MagasinierDashboard } from "./pages/MagasinierDashboard";
import { DashboardErrorBoundary } from "./components/DashboardErrorBoundary";
import { AppDialogHost } from "./services/appDialog";
import { SeasonalLogo, ChristmasLights } from "./components/SeasonalLogo";

// Import All Styles
import "./styles/login.css";
import "./styles/styles.css";
import "./styles/dashboard-mobile-tools.css";
import "./styles/readability.css";
import "./styles/shared-topbar.css";
import "./styles/theme.css";
import "./styles/seasonal-brand.css";
import "./styles/kpi-icons.css";
import "./styles/profile-menu.css";
import "./styles/large-type.css";
import "./styles/driver-theme.css";
import "./styles/driver-mobile-nav.css";
import "./styles/partner-stock.css";
import "./styles/shared-sidebar.css";
import "./styles/dashboard-mobile-tools.css";
import "./styles/magasinier-dashboard.css";

function AppContent() {
  const { user, loading, logout } = useAuth();
  const [view, setView] = useState(() => sessionStorage.getItem("danni-current-view") || "auth");
  const lastHistoryView = useRef(null);
  const restoringHistoryView = useRef(false);

  useEffect(() => {
    const handleAppHistory = (event) => {
      const previousView = event.state?.danniAppView;
      if (previousView && previousView !== view) {
        restoringHistoryView.current = true;
        sessionStorage.setItem("danni-current-view", previousView);
        setView(previousView);
      }
    };
    window.addEventListener("popstate", handleAppHistory);
    return () => window.removeEventListener("popstate", handleAppHistory);
  }, [view]);

  useEffect(() => {
    const state = window.history.state || {};
    if (lastHistoryView.current === null) {
      window.history.replaceState({ ...state, danniAppView: view }, "", window.location.href);
      lastHistoryView.current = view;
      return;
    }
    if (lastHistoryView.current === view) return;
    lastHistoryView.current = view;
    if (restoringHistoryView.current) {
      restoringHistoryView.current = false;
      return;
    }
    window.history.pushState({ ...state, danniAppView: view }, "", window.location.href);
  }, [view]);

  const getUserTheme = (u) => {
    if (u?.id) {
      const userTheme = localStorage.getItem(`danni-theme-user-${u.id}`);
      if (userTheme) return userTheme;
    }
    return localStorage.getItem("danni-theme") || "light";
  };

  const [theme, setTheme] = useState(() => {
    const savedUser = localStorage.getItem("danni-user");
    if (savedUser) {
      try {
        const u = JSON.parse(savedUser);
        return getUserTheme(u);
      } catch (e) {}
    }
    return localStorage.getItem("danni-theme") || "light";
  });

  // Synchroniser le thème individuel propre à chaque utilisateur à la connexion
  useEffect(() => {
    if (user?.id) {
      const individualTheme = localStorage.getItem(`danni-theme-user-${user.id}`) || "light";
      setTheme(individualTheme);
    }
  }, [user?.id]);

  const toggleTheme = () =>
    setTheme((current) => {
      const next = current === "light" ? "dark" : "light";
      if (user?.id) {
        localStorage.setItem(`danni-theme-user-${user.id}`, next);
      }
      return next;
    });

  // Restaurer et persister la session au rechargement de la page (F5 / Actualiser)
  useEffect(() => {
    if (loading) return;

    if (!user) {
      setView("auth");
      sessionStorage.removeItem("danni-current-view");
    } else {
      const savedView = sessionStorage.getItem("danni-current-view");
      const roleViews = {
        admin: ["admin-dashboard"],
        magasinier: ["magasinier-dashboard"],
        livreur: ["driver-dashboard"],
        dispatch: ["dispatch-dashboard"],
      };
      const partnerViews = ["partner-dashboard", "partner-orders", "partner-stock"];

      let targetView = "auth";
      if (user.role === "admin") {
        targetView = roleViews.admin.includes(savedView) ? savedView : "admin-dashboard";
      } else if (user.role === "magasinier") {
        targetView = roleViews.magasinier.includes(savedView) ? savedView : "magasinier-dashboard";
      } else if (user.role === "livreur") {
        targetView = roleViews.livreur.includes(savedView) ? savedView : "driver-dashboard";
      } else if (user.role === "dispatch") {
        targetView = roleViews.dispatch.includes(savedView) ? savedView : "dispatch-dashboard";
      } else {
        // Partenaire
        targetView = partnerViews.includes(savedView) ? savedView : "partner-dashboard";
      }

      setView(targetView);
      sessionStorage.setItem("danni-current-view", targetView);
    }
  }, [user, loading]);

  const changeView = (nextView) => {
    setView(nextView);
    if (nextView && nextView !== "auth") {
      sessionStorage.setItem("danni-current-view", nextView);
    } else {
      sessionStorage.removeItem("danni-current-view");
    }
  };

  const handleLogout = async () => {
    await logout();
    changeView("auth");
  };

  const handleLoginSuccess = (role) => {
    let nextView = "partner-dashboard";
    if (role === "admin") nextView = "admin-dashboard";
    else if (role === "magasinier") nextView = "magasinier-dashboard";
    else if (role === "livreur") nextView = "driver-dashboard";
    else if (role === "dispatch") nextView = "dispatch-dashboard";
    else nextView = "partner-dashboard";

    changeView(nextView);
  };

  const navigatePartner = (destination) =>
    changeView(
      destination === "dashboard"
        ? "partner-dashboard"
        : destination === "orders"
        ? "partner-orders"
        : destination === "stock"
        ? "partner-stock"
        : view
    );

  const withBoundary = (dashboardComponent) => (
    <DashboardErrorBoundary view={view} onExit={() => changeView("auth")}>
      {dashboardComponent}
    </DashboardErrorBoundary>
  );

  // Écran d'attente fluide pendant la validation de la session au rechargement
  if (loading) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#0f172a",
          color: "#f8fafc",
          fontFamily: "Manrope, sans-serif",
        }}
      >
        <ChristmasLights />
        <div style={{ textAlign: "center" }}>
          <SeasonalLogo alt="Danni Express" style={{ width: 56, height: 56, marginBottom: 16 }} />
          <h3 style={{ margin: "0 0 6px 0", fontSize: 18, fontWeight: 700 }}>
            Danni Express
          </h3>
          <p style={{ color: "#94a3b8", fontSize: 13, margin: 0 }}>
            Restauration de votre session en cours…
          </p>
        </div>
      </div>
    );
  }

  if (view.startsWith("partner-"))
    return withBoundary(
      <div className={`partner-theme theme-${theme}`}>
        <PartnerDashboard
          initialTab={
            view === "partner-orders"
              ? "orders"
              : view === "partner-stock"
              ? "stock"
              : "dashboard"
          }
          onLogout={handleLogout}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      </div>
    );

  if (view === "admin-dashboard")
    return withBoundary(
      <div className={`theme-${theme}`}>
        <AdminDashboard
          theme={theme}
          toggleTheme={toggleTheme}
          onLogout={handleLogout}
        />
      </div>
    );

  if (view === "dispatch-dashboard")
    return withBoundary(
      <div className={`theme-${theme}`}>
        <DispatchDashboard
          theme={theme}
          toggleTheme={toggleTheme}
          onLogout={handleLogout}
        />
      </div>
    );

  if (view === "driver-dashboard")
    return withBoundary(
      <div className={`theme-${theme}`}>
        <DriverDashboard
          theme={theme}
          toggleTheme={toggleTheme}
          onLogout={handleLogout}
        />
      </div>
    );

  if (view === "magasinier-dashboard")
    return withBoundary(
      <div className={`theme-${theme}`}>
        <MagasinierDashboard
          theme={theme}
          toggleTheme={toggleTheme}
          onLogout={handleLogout}
        />
      </div>
    );

  return <LoginPage onLoginSuccess={handleLoginSuccess} />;
}

export function App() {
  return (
    <AppDialogHost>
      <AuthProvider>
        <SocketProvider>
          <AppContent />
        </SocketProvider>
      </AuthProvider>
    </AppDialogHost>
  );
}

const root = createRoot(document.getElementById("root"));
root.render(<App />);
