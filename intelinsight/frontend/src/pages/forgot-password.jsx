import React, { useState } from "react";
import { Link } from "react-router-dom";
import { postAuth } from "../authApi.js";
import "./login.css";
import "./forgot-password.css";

export default function ForgotPassword() {
  const [step, setStep] = useState("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);

  const submitRequest = async (event) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await postAuth("password-reset/request", { email });
      setMessage(result.message);
      setStep("otp");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  };

  const submitOtp = async (event) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await postAuth("password-reset/verify", { email, otp });
      setResetToken(result.resetToken);
      setMessage("");
      setStep("password");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  };

  const resendOtp = async () => {
    setError("");
    setResending(true);
    try {
      const result = await postAuth("password-reset/request", { email });
      setOtp("");
      setMessage(result.message);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setResending(false);
    }
  };

  const submitPassword = async (event) => {
    event.preventDefault();
    setError("");
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const result = await postAuth("password-reset/complete", {
        email,
        resetToken,
        password,
        confirmPassword,
      });
      setMessage(result.message);
      setStep("complete");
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
              <span className="login-ref-portal-pill">Corporate Portal</span>
            </div>

            {error && (
              <div className="login-ref-error forgot-ref-error" role="alert">
                <span className="material-symbols-outlined" aria-hidden="true">
                  error
                </span>
                <span>{error}</span>
              </div>
            )}

            {step === "email" && (
              <>
                <h1 className="login-ref-title forgot-ref-title">
                  Reset your password
                </h1>
                <p className="login-ref-subtitle">
                  Enter your corporate Mail ID and we’ll send you a verification code.
                </p>
                <form className="login-ref-form" onSubmit={submitRequest}>
                  <div className="login-ref-field">
                    <label htmlFor="reset-email">
                      Mail ID <span className="login-ref-required">*</span>
                    </label>
                    <div className="login-ref-input-wrap">
                      <span
                        className="material-symbols-outlined login-ref-field-icon"
                        aria-hidden="true"
                      >
                        mail
                      </span>
                      <input
                        id="reset-email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="name@indelmoney.com"
                        required
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="login-ref-submit"
                    disabled={loading}
                  >
                    <span>
                      {loading ? "Sending code..." : "Send verification code"}
                    </span>

                  </button>
                </form>
              </>
            )}

            {step === "otp" && (
              <>
                <h1 className="login-ref-title forgot-ref-title">
                  Verify your email
                </h1>
                <p className="login-ref-subtitle forgot-ref-subtitle">
                  {message ||
                    `If an active account exists for ${email}, a verification code has been sent.`}
                </p>
                <form className="login-ref-form" onSubmit={submitOtp}>
                  <div className="login-ref-field">
                    <label htmlFor="reset-otp">
                      Six-digit verification code{" "}
                      <span className="login-ref-required">*</span>
                    </label>
                    <div className="login-ref-input-wrap">
                      <span
                        className="material-symbols-outlined login-ref-field-icon"
                        aria-hidden="true"
                      >
                        pin
                      </span>
                      <input
                        id="reset-otp"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        value={otp}
                        onChange={(event) =>
                          setOtp(event.target.value.replace(/\D/g, ""))
                        }
                        placeholder="Enter 6-digit code"
                        required
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="login-ref-submit"
                    disabled={loading}
                  >
                    <span>{loading ? "Verifying..." : "Verify code"}</span>

                  </button>
                </form>
                <div className="forgot-ref-secondary-row">
                  <span>Didn’t receive the code?</span>
                  <button
                    className="forgot-ref-secondary"
                    type="button"
                    onClick={resendOtp}
                    disabled={loading || resending}
                  >
                    {resending ? "Sending code..." : "Resend code"}
                  </button>
                </div>
              </>
            )}

            {step === "password" && (
              <>
                <h1 className="login-ref-title forgot-ref-title">
                  Create a new password
                </h1>
                <p className="login-ref-subtitle">
                  Your email is verified. Choose a new password to continue.
                </p>
                <form className="login-ref-form" onSubmit={submitPassword}>
                  <div className="login-ref-field">
                    <label htmlFor="new-password">
                      New password <span className="login-ref-required">*</span>
                    </label>
                    <div className="login-ref-input-wrap">
                      <span
                        className="material-symbols-outlined login-ref-field-icon"
                        aria-hidden="true"
                      >
                        lock
                      </span>
                      <input
                        id="new-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        minLength={8}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder="Enter new password"
                        required
                      />
                      <button
                        className="login-ref-toggle"
                        type="button"
                        onClick={() => setShowPassword((shown) => !shown)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          {showPassword ? "visibility_off" : "visibility"}
                        </span>
                      </button>
                    </div>
                    <span className="forgot-ref-hint">
                      Use at least 8 characters.
                    </span>
                  </div>

                  <div className="login-ref-field">
                    <label htmlFor="confirm-new-password">
                      Confirm password{" "}
                      <span className="login-ref-required">*</span>
                    </label>
                    <div className="login-ref-input-wrap">
                      <span
                        className="material-symbols-outlined login-ref-field-icon"
                        aria-hidden="true"
                      >
                        lock
                      </span>
                      <input
                        id="confirm-new-password"
                        type={showConfirmPassword ? "text" : "password"}
                        autoComplete="new-password"
                        minLength={8}
                        value={confirmPassword}
                        onChange={(event) =>
                          setConfirmPassword(event.target.value)
                        }
                        placeholder="Re-enter new password"
                        required
                      />
                      <button
                        className="login-ref-toggle"
                        type="button"
                        onClick={() =>
                          setShowConfirmPassword((shown) => !shown)
                        }
                        aria-label={
                          showConfirmPassword ? "Hide password" : "Show password"
                        }
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          {showConfirmPassword ? "visibility_off" : "visibility"}
                        </span>
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="login-ref-submit"
                    disabled={loading}
                  >
                    <span>
                      {loading ? "Updating password..." : "Update password"}
                    </span>

                  </button>
                </form>
              </>
            )}

            {step === "complete" && (
              <>
                <div className="forgot-ref-success-icon" aria-hidden="true">
                  <span className="material-symbols-outlined">check_circle</span>
                </div>
                <h1 className="login-ref-title forgot-ref-title">
                  Password updated
                </h1>
                <p className="login-ref-subtitle forgot-ref-subtitle" role="status">
                  {message ||
                    "Your password has been updated. Sign in with your new credentials."}
                </p>
                <Link className="login-ref-submit forgot-ref-link-btn" to="/login">
                  <span>Go to sign in</span>
                  <span
                    className="material-symbols-outlined login-ref-submit-icon"
                    aria-hidden="true"
                  >
                    arrow_forward
                  </span>
                </Link>
              </>
            )}

            {step !== "complete" && (
              <p className="login-ref-help">
                Remembered your password?{" "}
                <Link className="login-ref-forgot" to="/login">
                  Back to Sign In
                </Link>
              </p>
            )}

            <footer className="login-ref-footer">
              <span className="material-symbols-outlined" aria-hidden="true">
                verified_user
              </span>
              <span>© 2026 Indel Insight | Designed And Developed By INDEL IT</span>
            </footer>
          </div>
        </main>

        <aside className="login-ref-right" aria-hidden="true">
          <svg
            className="login-ref-curve"
            viewBox="0 0 180 700"
            preserveAspectRatio="none"
            focusable="false"
          >
            <path
              d="M0,0 L120,0 C-18,190 -18,510 120,700 L0,700 Z"
              fill="#ffffff"
            />
            <path
              d="M120,0 C-18,190 -18,510 120,700 L156,700 C18,510 18,190 156,0 Z"
              fill="rgba(110, 146, 208, 0.38)"
            />
          </svg>

          <div className="login-ref-visual-inner">
            <div className="login-ref-showcase">
              <span className="login-ref-float-icon is-left">
                <span className="material-symbols-outlined">trending_up</span>
              </span>
              <span className="login-ref-float-icon is-right">
                <span className="material-symbols-outlined">balance</span>
              </span>

              <div className="login-ref-photo-frame">
                <img
                  src="/images/login.png"
                  alt=""
                  className="login-ref-photo"
                />
              </div>

              <div className="login-ref-workspace-badge">
                <span className="material-symbols-outlined">shield</span>
                <div>
                  <strong>Secure NBFC Corporate Workspace</strong>
                  <span>Enterprise Grade Protection • Role-Based Access</span>
                </div>
              </div>
            </div>

            <div className="login-ref-chips">
              <div className="login-ref-chips-row">
                <span className="login-ref-chip">
                  <span className="material-symbols-outlined">account_balance</span>
                  <span>Branch Operations</span>
                </span>
                <span className="login-ref-chip">
                  <span className="material-symbols-outlined">verified_user</span>
                  <span>Approval Workflow</span>
                </span>
              </div>
              <div className="login-ref-chips-row">
                <span className="login-ref-chip">
                  <span className="material-symbols-outlined">edit_document</span>
                  <span>Audit Logging</span>
                </span>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
