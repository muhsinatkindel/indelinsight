import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { postAuth } from "../authApi.js";
import { AppFooter } from "./auth-chrome.jsx";
import "./login.css";

export default function Login() {
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ email: "", password: "" });

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      await postAuth("login", { ...form, remember });
      navigate("/dashboard", { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-geo-page">
      <div className="login-geo-card">
        <main className="login-geo-form-pane">
          <div className="login-geo-form-inner">
            <div className="login-geo-brand">
              <img
                src="/images/insight_logo.png"
                alt="INDEL Insight"
                className="login-geo-logo"
              />
              <span className="login-geo-eyebrow">Corporate Portal</span>
            </div>

            <h1 className="login-geo-title">Welcome back!</h1>
            <p className="login-geo-subtitle">
              Sign in with your corporate credentials to access your INDEL
              Insight workspace.
            </p>

            <form className="login-geo-form" onSubmit={handleSubmit}>
              {error && (
                <div className="login-geo-error" role="alert">
                  <span className="material-symbols-outlined" aria-hidden="true">
                    error
                  </span>
                  <span>{error}</span>
                </div>
              )}

              <div className="login-geo-field">
                <label htmlFor="login-email">
                  Email <span className="login-geo-required">*</span>
                </label>
                <div className="login-geo-input-wrap">
                  <span
                    className="material-symbols-outlined login-geo-field-icon"
                    aria-hidden="true"
                  >
                    mail
                  </span>
                  <input
                    id="login-email"
                    type="email"
                    name="email"
                    autoComplete="email"
                    value={form.email}
                    onChange={handleChange}
                    placeholder="Enter your mail address"
                    required
                  />
                </div>
              </div>

              <div className="login-geo-field">
                <label htmlFor="login-password">
                  Password <span className="login-geo-required">*</span>
                </label>
                <div className="login-geo-input-wrap">
                  <span
                    className="material-symbols-outlined login-geo-field-icon"
                    aria-hidden="true"
                  >
                    lock
                  </span>
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    name="password"
                    autoComplete="current-password"
                    value={form.password}
                    onChange={handleChange}
                    placeholder="Enter password"
                    required
                  />
                  <button
                    type="button"
                    className="login-geo-toggle"
                    onClick={() => setShowPassword((shown) => !shown)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    <span
                      className="material-symbols-outlined"
                      aria-hidden="true"
                    >
                      {showPassword ? "visibility_off" : "visibility"}
                    </span>
                  </button>
                </div>
              </div>

              <div className="login-geo-meta">
                <label className="login-geo-remember">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(event) => setRemember(event.target.checked)}
                  />
                  <span>Remember me</span>
                </label>
                <Link to="/forgot-password" className="login-geo-forgot">
                  Forgot password?
                </Link>
              </div>

              <button
                type="submit"
                className="login-geo-submit"
                disabled={loading}
              >
                <span>{loading ? "Logging in..." : "Log In"}</span>
                {!loading && (
                  <span
                    className="material-symbols-outlined login-geo-submit-icon"
                    aria-hidden="true"
                  >
                    arrow_forward
                  </span>
                )}
              </button>
            </form>

            <div className="login-geo-trust">
              <span className="material-symbols-outlined" aria-hidden="true">
                verified_user
              </span>
              <span>© 2026 Indel Insight | Designed And Developed By INDEL IT</span>
            </div>
          </div>
        </main>

        <aside className="login-geo-visual-pane" aria-hidden="true">
          <img
            src="/images/login.png"
            alt=""
            className="login-geo-artwork"
          />
          <div className="login-geo-visual-scrim" />
        </aside>
      </div>
      <AppFooter />
    </div>
  );
}
