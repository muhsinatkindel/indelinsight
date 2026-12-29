import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { postAuth } from "../authApi.js";
import "./login.css";

const SHOWCASE_SLIDES = [
  {
    src: "/images/login.png",
    alt: "INDEL Insight workspace",
    label: "Workspace",
    icon: "dashboard",
  },
  {
    src: "/images/gold.gif",
    alt: "Gold loan showcase",
    label: "Gold Loan",
    icon: "monetization_on",
  },
  {
    src: "/images/3.png",
    alt: "INDEL Insight overview",
    label: "Overview",
    icon: "analytics",
  },
];

export default function Login() {
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ email: "", password: "" });
  const [activeSlide, setActiveSlide] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);

  useEffect(() => {
    if (carouselPaused) return undefined;
    const timerId = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % SHOWCASE_SLIDES.length);
    }, 2000);
    return () => window.clearInterval(timerId);
  }, [carouselPaused]);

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
    <div className="login-ref-page">
      <div className="login-ref-card">
        <main className="login-ref-left">
          <div className="login-ref-form-wrap">
            <div className="login-ref-brand">
              <img
                src="/images/insight_logo.png"
                alt="INDEL Insight"
                className="login-ref-logo"
              />
              {/* <span className="login-ref-portal-pill">Corporate Portal</span> */}
            </div>

            <div className="login-ref-title-accent" aria-hidden="true" />
            <h1 className="login-ref-title">Welcome to INDEL Insight</h1>
            <p className="login-ref-subtitle">
              Enter your corporate credentials to access your workspace
            </p>

            <form className="login-ref-form" onSubmit={handleSubmit}>
              {error && (
                <div className="login-ref-error" role="alert">
                  <span className="material-symbols-outlined" aria-hidden="true">
                    error
                  </span>
                  <span>{error}</span>
                </div>
              )}

              <div className="login-ref-field">
                <label htmlFor="login-email">
                  Email Address <span className="login-ref-required">*</span>
                </label>
                <div className="login-ref-input-wrap">
                  <span
                    className="material-symbols-outlined login-ref-field-icon"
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
                    placeholder="name@indelmoney.com"
                    required
                  />
                </div>
              </div>

              <div className="login-ref-field">
                <label htmlFor="login-password">
                  Password <span className="login-ref-required">*</span>
                </label>
                <div className="login-ref-input-wrap">
                  <span
                    className="material-symbols-outlined login-ref-field-icon"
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
                    placeholder="Enter your password"
                    required
                  />
                  <button
                    type="button"
                    className="login-ref-toggle"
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

              <div className="login-ref-meta">
                <label className="login-ref-remember">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(event) => setRemember(event.target.checked)}
                  />
                  <span>Remember me</span>
                </label>
                <Link to="/forgot-password" className="login-ref-forgot">
                  Forgot password?
                </Link>
              </div>

              <button
                type="submit"
                className="login-ref-submit"
                disabled={loading}
              >
                <span>{loading ? "Signing in..." : "Sign In"}</span>

              </button>
            </form>

            {/* <p className="login-ref-help">
              Need help?{" "}
              <span className="login-ref-help-link">Contact IT Support</span>
            </p> */}

            <footer className="login-ref-footer">
              {/* <span className="material-symbols-outlined" aria-hidden="true">
                verified_user
              </span> */}
              <span>© 2026 Indel Insight | Designed And Developed By INDEL IT</span>
            </footer>
          </div>
        </main>

        <aside className="login-ref-right">
          <svg
            className="login-ref-curve"
            viewBox="0 0 180 700"
            preserveAspectRatio="none"
            focusable="false"
          >
            <defs>
              <linearGradient id="loginCurveRibbon" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="rgba(96, 165, 250, 0.42)" />
                <stop offset="50%" stopColor="rgba(56, 189, 248, 0.28)" />
                <stop offset="100%" stopColor="rgba(223, 177, 62, 0.34)" />
              </linearGradient>
            </defs>
            <path
              d="M0,0 L120,0 C-18,190 -18,510 120,700 L0,700 Z"
              fill="#ffffff"
            />
            <path
              d="M120,0 C-18,190 -18,510 120,700 L158,700 C20,510 20,190 158,0 Z"
              fill="url(#loginCurveRibbon)"
            />
          </svg>

          <div className="login-ref-aurora is-one" aria-hidden="true" />
          <div className="login-ref-aurora is-two" aria-hidden="true" />
          <div className="login-ref-ring" aria-hidden="true" />

          <div className="login-ref-visual-inner">
            <div className="login-ref-showcase">
              <span className="login-ref-float-icon is-left" aria-hidden="true">
                <span className="material-symbols-outlined">trending_up</span>
              </span>
              <span className="login-ref-float-icon is-right" aria-hidden="true">
                <span className="material-symbols-outlined">balance</span>
              </span>

              <div
                className="login-ref-photo-frame"
                onMouseEnter={() => setCarouselPaused(true)}
                onMouseLeave={() => setCarouselPaused(false)}
              >
                {SHOWCASE_SLIDES.map((slide, index) => (
                  <img
                    key={slide.src}
                    src={slide.src}
                    alt={slide.alt}
                    className={`login-ref-photo login-ref-carousel-slide ${
                      index === activeSlide ? "is-active" : ""
                    }`}
                  />
                ))}
                <div
                  className="login-ref-carousel-dots"
                  role="tablist"
                  aria-label="Login showcase slides"
                >
                  {SHOWCASE_SLIDES.map((slide, index) => (
                    <button
                      key={slide.src}
                      type="button"
                      role="tab"
                      aria-selected={index === activeSlide}
                      aria-label={`Show slide ${index + 1}`}
                      className={`login-ref-carousel-dot ${
                        index === activeSlide ? "is-active" : ""
                      }`}
                      onClick={() => setActiveSlide(index)}
                    />
                  ))}
                </div>
                <span
                  key={`${activeSlide}-${carouselPaused ? "paused" : "play"}`}
                  className={`login-ref-carousel-progress ${
                    carouselPaused ? "is-paused" : ""
                  }`}
                  aria-hidden="true"
                />
              </div>
            </div>

            <div className="login-ref-slide-pills" role="tablist" aria-label="Showcase sections">
              {SHOWCASE_SLIDES.map((slide, index) => (
                <button
                  key={slide.src}
                  type="button"
                  role="tab"
                  aria-selected={index === activeSlide}
                  className={`login-ref-slide-pill ${
                    index === activeSlide ? "is-active" : ""
                  }`}
                  onClick={() => setActiveSlide(index)}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    {slide.icon}
                  </span>
                  <span>{slide.label}</span>
                </button>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
