import React, { useRef, useState } from "react";
import {
  Settings,
  Wrench,
  ThumbsUp,
  Zap,
  Eye,
  EyeOff,
  Building,
  Bike,
  CheckCircle,
  AlertCircle,
  Package,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import { SeasonalLogo, ChristmasLights } from "../components/SeasonalLogo";
import "../styles/login.css";

export function LoginPage({ onLoginSuccess }) {
  const { login } = useAuth();
  const [mode, setMode] = useState("login"); // "login" | "register"
  const [role, setRole] = useState("partenaire"); // "partenaire" | "livreur"
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [form, setForm] = useState({
    identifier: "",
    password: "",
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    city: "Douala",
    company: "",
  });

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError("");
    setSuccess("");
    setLoading(true);

    if (mode === "register") {
      const cleanPhone = (form.phone || '').replace(/\D/g, '');
      if (cleanPhone.length !== 9) {
        setError("Le numéro de téléphone doit comporter exactement 9 chiffres sans lettres.");
        setLoading(false);
        submittingRef.current = false;
        return;
      }

      const hasLetter = /[a-zA-Z]/.test(form.password || '');
      const hasDigit = /[0-9]/.test(form.password || '');
      if (!form.password || form.password.length < 8 || !hasLetter || !hasDigit) {
        setError("Le mot de passe doit comporter au moins 8 caractères et être composé d'au moins une lettre et un chiffre.");
        setLoading(false);
        submittingRef.current = false;
        return;
      }

      try {
        if (role === "partenaire") {
          await api.post("/auth/inscription-partenaire", {
            nom: `${form.firstName} ${form.lastName}`.trim(),
            email: form.email,
            mot_de_passe: form.password,
            telephone: cleanPhone,
            ville: form.city,
            raison_sociale: form.company || `${form.firstName} Enterprise`,
          });
        } else {
          await api.post("/auth/inscription-livreur", {
            nom: `${form.firstName} ${form.lastName}`.trim(),
            email: form.email,
            mot_de_passe: form.password,
            telephone: cleanPhone,
            type_vehicule: "moto",
          });
        }
        setSuccess("Inscription réussie ! Votre demande a été transmise à l'administration.");
        setMode("login");
      } catch (err) {
        setError(err.response?.data?.message || "Erreur lors de l'inscription. Veuillez vérifier vos informations.");
      } finally {
        setLoading(false);
        submittingRef.current = false;
      }
      return;
    }

    // Login mode
    try {
      const res = await login(form.identifier, form.password);
      const userRole = res.user?.role || "partenaire";
      onLoginSuccess(userRole);
    } catch (err) {
      if (err.response?.data?.message) {
        setError(err.response.data.message);
      } else {
        setError("Impossible de se connecter au serveur. Vérifiez votre connexion réseau.");
      }
    } finally {
      setLoading(false);
      submittingRef.current = false;
    }
  };

  return (
    <div className="login-page-root">
      <div className="login-canvas">
        {/* Left Side: Brand & Feature Presentation */}
        <section className="login-left-features">
          <div className="login-brand-hero">
            <div className="login-brand-halo">
              <SeasonalLogo alt="Danni Express" />
            </div>
            <h1>DANNI EXPRESS</h1>
            <p>Vous confiez, nous livrons.</p>
          </div>
        </section>

        {/* Right Side: Clean White Floating Auth Card */}
        <section className="login-right-card-container">
          <div className="compact-mobile-brand">
              <SeasonalLogo alt="Danni Express" />
            <div><strong>DANNI EXPRESS</strong><span>Vous confiez, nous livrons.</span></div>
          </div>
          <div className="auth-card">
            {/* Form Title */}
            <div className="auth-card-header">
              <h2>{mode === "login" ? "Connectez-vous !" : "Créer un compte"}</h2>
            </div>

            {/* Error or Success Alert */}
            {error && (
              <div className="auth-alert error">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}
            {success && (
              <div className="auth-alert success">
                <CheckCircle size={16} />
                <span>{success}</span>
              </div>
            )}

            {/* Profile Chooser for Registration */}
            {mode === "register" && (
              <div className="register-role-tabs">
                <button
                  type="button"
                  className={`role-tab ${role === "partenaire" ? "active" : ""}`}
                  onClick={() => setRole("partenaire")}
                >
                  <Building size={16} /> Partenaire
                </button>
                <button
                  type="button"
                  className={`role-tab ${role === "livreur" ? "active" : ""}`}
                  onClick={() => setRole("livreur")}
                >
                  <Bike size={16} /> Livreur
                </button>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="auth-form">
              {mode === "register" && (
                <div className="form-grid-2">
                  <div className="input-group">
                    <label htmlFor="firstName">Prénom</label>
                    <input
                      id="firstName"
                      name="firstName"
                      type="text"
                      placeholder="Prénom"
                      value={form.firstName}
                      onChange={handleChange}
                      required
                    />
                  </div>
                  <div className="input-group">
                    <label htmlFor="lastName">Nom</label>
                    <input
                      id="lastName"
                      name="lastName"
                      type="text"
                      placeholder="Nom"
                      value={form.lastName}
                      onChange={handleChange}
                      required
                    />
                  </div>
                </div>
              )}

              {mode === "register" ? (
                <>
                  <div className="input-group">
                    <label htmlFor="email">Adresse email</label>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      placeholder="votre.email@exemple.cm"
                      value={form.email}
                      onChange={handleChange}
                      required
                    />
                  </div>
                  <div className="form-grid-2">
                    <div className="input-group">
                      <label htmlFor="phone">Téléphone (9 chiffres)</label>
                      <input
                        id="phone"
                        name="phone"
                        type="tel"
                        inputMode="numeric"
                        pattern="[0-9]{9}"
                        maxLength={9}
                        placeholder="Ex: 6XXXXXXXX"
                        value={form.phone}
                        onChange={(e) => {
                          const val = e.target.value.replace(/\D/g, '').slice(0, 9);
                          setForm((prev) => ({ ...prev, phone: val }));
                        }}
                        required
                      />
                    </div>
                    <div className="input-group">
                      <label htmlFor="city">Ville</label>
                      <input
                        id="city"
                        name="city"
                        type="text"
                        placeholder="Douala"
                        value={form.city}
                        onChange={handleChange}
                        required
                      />
                    </div>
                  </div>
                  {role === "partenaire" && (
                    <div className="input-group">
                      <label htmlFor="company">Nom de la structure / Marque</label>
                      <input
                        id="company"
                        name="company"
                        type="text"
                        placeholder="Ex: Danni Commerce ou Nom commercial"
                        value={form.company}
                        onChange={handleChange}
                        required
                      />
                    </div>
                  )}
                </>
              ) : (
                <div className="input-group">
                  <label htmlFor="identifier">Adresse email ou identifiant</label>
                  <input
                    id="identifier"
                    name="identifier"
                    type="text"
                    placeholder="votre.email@exemple.cm"
                    value={form.identifier}
                    onChange={handleChange}
                    required
                  />
                </div>
              )}

              <div className="input-group">
                <div className="input-label-row">
                  <label htmlFor="password">Mot de passe</label>
                  {mode === "login" && (
                    <a href="#forgot" onClick={(e) => e.preventDefault()} className="forgot-password-link">
                      Mot de passe oublié ?
                    </a>
                  )}
                </div>
                <div className="password-input-wrapper">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="••••••••"
                    value={form.password}
                    onChange={handleChange}
                    required
                  />
                  <button
                    type="button"
                    className="eye-toggle-btn"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label="Afficher le mot de passe"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {mode === "login" && (
                <div className="remember-row">
                  <label className="checkbox-container">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                    />
                    <span className="checkmark"></span>
                    <span className="checkbox-text">Se souvenir de moi</span>
                  </label>
                </div>
              )}

              <button type="submit" className="primary-signin-btn" disabled={loading}>
                {loading
                  ? "Vérification..."
                  : mode === "login"
                  ? "Se connecter"
                  : "S'inscrire"}
              </button>

              <div className="switch-mode-row">
                {mode === "login" ? (
                  <span>
                    Vous n'avez pas encore de compte ?{" "}
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => {
                        setMode("register");
                        setError("");
                        setSuccess("");
                      }}
                    >
                      S'inscrire
                    </button>
                  </span>
                ) : (
                  <span>
                    Vous avez déjà un compte ?{" "}
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => {
                        setMode("login");
                        setError("");
                        setSuccess("");
                      }}
                    >
                      Se connecter
                    </button>
                  </span>
                )}
              </div>
            </form>
          </div>
        </section>
      </div>
      {loading && (
        <div className="login-loading-screen" role="status" aria-live="polite">
          <ChristmasLights />
          <div className="login-loading-card">
            <div className="login-loading-animation">
              <span className="login-loading-orbit" />
              <SeasonalLogo alt="" />
              <span className="login-loading-parcel"><Package size={21} /></span>
            </div>
            <strong>{mode === "login" ? "Connexion en cours" : "Inscription en cours"}</strong>
            <p>{mode === "login" ? "Nous préparons votre espace Danni Express…" : "Nous transmettons votre demande en toute sécurité…"}</p>
            <div className="login-loading-progress"><span /></div>
          </div>
        </div>
      )}
    </div>
  );
}
