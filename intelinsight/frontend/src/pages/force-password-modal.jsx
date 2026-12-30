import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { postAuth } from "../authApi.js";
import "./register.css";
import "./force-password-modal.css";

export default function ForcePasswordModal({ email = "", onUpdated }) {
  const navigate = useNavigate();
  const [step, setStep] = useState("prompt"); // "prompt" | "form" | "success"
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");

    if (!password) {
      setError("Password is required.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await postAuth("password/first-login-update", {
        password,
        confirmPassword,
      });
      setNotice(
        result.message ||
          "Password updated successfully. Use your new password for future logins.",
      );
      setPassword("");
      setConfirmPassword("");
      setStep("success");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await postAuth("logout", {});
    } catch {
      // Redirect to login even if logout fails
    } finally {
      navigate("/login", { replace: true });
    }
  };

  return (
    <div
      className="force-pw-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="force-pw-title"
    >
      <div className="force-pw-card">
        <div className="force-pw-accent" aria-hidden="true" />

        {step === "prompt" && (
          <div className="force-pw-body">
            <div className="force-pw-icon-wrap" aria-hidden="true">
              <span className="material-symbols-outlined">lock_reset</span>
            </div>
            <h2 id="force-pw-title" className="force-pw-title">
              Update Your Default Password
            </h2>
            <p className="force-pw-text">
              You signed in{email ? ` as ${email}` : ""} using your default
              password. Please update your password to secure your account and
              continue.
            </p>
            <div className="force-pw-actions">
              <button
                type="button"
                className="force-pw-primary-btn"
                onClick={() => setStep("form")}
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  key
                </span>
                <span>Update Password</span>
              </button>
              <button
                type="button"
                className="force-pw-secondary-btn"
                onClick={handleSignOut}
              >
                Sign out
              </button>
            </div>
          </div>
        )}

        {step === "form" && (
          <form className="force-pw-body" onSubmit={handleSubmit}>
            <div className="force-pw-icon-wrap" aria-hidden="true">
              <span className="material-symbols-outlined">password</span>
            </div>
            <h2 id="force-pw-title" className="force-pw-title">
              Set New Password
            </h2>
            <p className="force-pw-text">
              Create a strong new password. You will need this password for all
              future logins.
            </p>

            <div className="force-pw-field">
              <label htmlFor="force-new-password">Password</label>
              <div className="force-pw-input-wrap">
                <input
                  id="force-new-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setError("");
                  }}
                  placeholder="Enter new password"
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  className="force-pw-eye"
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

            <div className="force-pw-field">
              <label htmlFor="force-confirm-password">Confirm Password</label>
              <div className="force-pw-input-wrap">
                <input
                  id="force-confirm-password"
                  type={showConfirm ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value);
                    setError("");
                  }}
                  placeholder="Confirm new password"
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  className="force-pw-eye"
                  onClick={() => setShowConfirm((shown) => !shown)}
                  aria-label={showConfirm ? "Hide password" : "Show password"}
                >
                  <span
                    className="material-symbols-outlined"
                    aria-hidden="true"
                  >
                    {showConfirm ? "visibility_off" : "visibility"}
                  </span>
                </button>
              </div>
            </div>

            {error && (
              <p className="registration-notice is-error" role="alert">
                {error}
              </p>
            )}

            <div className="force-pw-actions">
              <button
                type="submit"
                className="force-pw-primary-btn"
                disabled={submitting}
              >
                <span>{submitting ? "Updating..." : "Update Password"}</span>
              </button>
              <button
                type="button"
                className="force-pw-secondary-btn"
                onClick={handleSignOut}
                disabled={submitting}
              >
                Sign out
              </button>
            </div>
          </form>
        )}

        {step === "success" && (
          <div className="force-pw-body">
            <div className="force-pw-icon-wrap is-success" aria-hidden="true">
              <span className="material-symbols-outlined">check_circle</span>
            </div>
            <h2 id="force-pw-title" className="force-pw-title">
              Password Updated
            </h2>
            <p className="force-pw-text">{notice}</p>
            <div className="force-pw-actions">
              <button
                type="button"
                className="force-pw-primary-btn"
                onClick={() => onUpdated?.()}
              >
                <span>Continue</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
