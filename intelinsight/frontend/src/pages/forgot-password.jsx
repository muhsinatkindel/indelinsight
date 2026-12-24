import React, { useState } from "react";
import { Link } from "react-router-dom";
import { postAuth } from "../authApi.js";
import { AppFooter } from "./auth-chrome.jsx";
import "./forgot-password.css";

const resetCopy = {
  email: {
    title: "Recover access to your branch account.",
    description:
      "Verify your corporate email address to receive a one-time recovery code and restore workspace access.",
    points: [
      ["mark_email_read", "Instant verification code", "Sent to your registered corporate email."],
      ["verified_user", "Protected account recovery", "Time-limited codes help keep your account secure."],
    ],
  },
  otp: {
    title: "Verify your recovery code.",
    description:
      "Enter the 6-digit verification code sent to your corporate inbox to confirm your identity.",
    points: [
      ["pin", "One-time 6-digit code", "Valid for 10 minutes from the time it was requested."],
      ["forward_to_inbox", "Resend anytime", "Request a fresh code if you did not receive one."],
    ],
  },
  password: {
    title: "Set a new portal password.",
    description:
      "Your email is verified. Choose a strong password to restore secure access to your workspace.",
    points: [
      ["lock_reset", "At least 8 characters", "Avoid common passwords and personal information."],
      ["verified_user", "Immediate activation", "Sign in with your new password once it is saved."],
    ],
  },
  complete: {
    title: "Your account is secure.",
    description: "Your password has been updated and is ready to use.",
    points: [
      ["check_circle", "Password updated", "Your new credentials are active."],
      ["login", "Ready to sign in", "Continue to your secure workspace."],
    ],
  },
};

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

  const copy = resetCopy[step];

  return (
    <div className="forgot-password-layout">
      <aside className="forgot-password-brand">
        <div className="forgot-password-brand-logo">
          <img src="/images/insight_logo.png" alt="INDEL Insight" />
        </div>
        <div className="forgot-password-brand-content">
          <div className="forgot-password-accent" />
          <h1>{copy.title}</h1>
          <p>{copy.description}</p>
          <div className="forgot-password-benefits">
            {copy.points.map(([icon, title, description]) => (
              <div className="forgot-password-benefit" key={title}>
                <span className="material-symbols-outlined" aria-hidden="true">
                  {icon}
                </span>
                <div>
                  <strong>{title}</strong>
                  <span>{description}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
        <footer>
          {/* <span>© 2026 INDEL Insight</span>
          <span>Secure account recovery</span> */}
        </footer>
      </aside>

      <main className="forgot-password-workspace">
        <section className="forgot-password-card">
          {step === "email" && (
            <>
              <header className="forgot-password-heading">
                <h2>Reset your password</h2>
                <p>Enter your Mail ID and we’ll send you a verification code.</p>
              </header>
              <form className="forgot-password-form" onSubmit={submitRequest}>
                <label htmlFor="reset-email">Mail ID</label>
                <div className="forgot-password-input">
                  <span className="material-symbols-outlined" aria-hidden="true">mail</span>
                  <input
                    id="reset-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="yourname@indelmoney.in"
                    required
                  />
                </div>
                <button type="submit" disabled={loading}>
                  {loading ? "Sending code..." : "Send verification code"}
                </button>
              </form>
            </>
          )}

          {step === "otp" && (
            <>
              <header className="forgot-password-heading">
                <h2>Verify your email</h2>
                <p>{message || `If an active account exists for ${email}, a verification code has been sent.`}</p>
              </header>
              <form className="forgot-password-form" onSubmit={submitOtp}>
                <label htmlFor="reset-otp">Six-digit verification code</label>
                <div className="forgot-password-input">
                  <span className="material-symbols-outlined" aria-hidden="true">pin</span>
                  <input
                    id="reset-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={otp}
                    onChange={(event) => setOtp(event.target.value.replace(/\D/g, ""))}
                    placeholder="Enter 6-digit code"
                    required
                  />
                </div>
                <button type="submit" disabled={loading}>
                  {loading ? "Verifying..." : "Verify code"}
                </button>
              </form>
              <button
                className="forgot-password-secondary"
                type="button"
                onClick={resendOtp}
                disabled={loading || resending}
              >
                {resending ? "Sending code..." : "Resend code"}
              </button>
            </>
          )}

          {step === "password" && (
            <>
              <header className="forgot-password-heading">
                <h2>Create a new password</h2>
                <p>Your email is verified. Choose a new password to continue.</p>
              </header>
              <form className="forgot-password-form" onSubmit={submitPassword}>
                <label htmlFor="new-password">New password</label>
                <div className="forgot-password-input">
                  <span className="material-symbols-outlined" aria-hidden="true">lock</span>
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
                    className="forgot-password-visibility"
                    type="button"
                    onClick={() => setShowPassword((shown) => !shown)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    <span className="material-symbols-outlined" aria-hidden="true">
                      {showPassword ? "visibility_off" : "visibility"}
                    </span>
                  </button>
                </div>
                <span className="forgot-password-hint">Use at least 8 characters.</span>

                <label htmlFor="confirm-new-password">Confirm password</label>
                <div className="forgot-password-input">
                  <span className="material-symbols-outlined" aria-hidden="true">lock</span>
                  <input
                    id="confirm-new-password"
                    type={showConfirmPassword ? "text" : "password"}
                    autoComplete="new-password"
                    minLength={8}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    placeholder="Re-enter new password"
                    required
                  />
                  <button
                    className="forgot-password-visibility"
                    type="button"
                    onClick={() => setShowConfirmPassword((shown) => !shown)}
                    aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                  >
                    <span className="material-symbols-outlined" aria-hidden="true">
                      {showConfirmPassword ? "visibility_off" : "visibility"}
                    </span>
                  </button>
                </div>
                <button type="submit" disabled={loading}>
                  {loading ? "Updating password..." : "Update password"}
                </button>
              </form>
            </>
          )}

          {step === "complete" && (
            <>
              <header className="forgot-password-heading">
                <h2>Password updated</h2>
                <p role="status">{message}</p>
              </header>
              <Link className="forgot-password-submit" to="/login">
                Go to sign in
              </Link>
            </>
          )}

          {error && <p className="forgot-password-error" role="alert">{error}</p>}

       
        </section>
      </main>
      <AppFooter />
    </div>
  );
}
