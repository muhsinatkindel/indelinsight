import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getAuth, postAuth } from "../authApi.js";
import { canResetUserPassword } from "../directory-permissions.js";
import AppShell from "./app-shell.jsx";
import "./register.css";
import "./reset-user-password.css";

export default function ResetUserPassword() {
  const navigate = useNavigate();
  const [checkingAccess, setCheckingAccess] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    getAuth("access")
      .then((profile) => {
        if (!active) return;
        if (!canResetUserPassword(profile)) {
          navigate("/dashboard", { replace: true });
          return;
        }
        setCheckingAccess(false);
      })
      .catch(() => {
        if (active) navigate("/login", { replace: true });
      });

    return () => {
      active = false;
    };
  }, [navigate]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Email is required.");
      return;
    }
    if (!password) {
      setError("Password is required.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await postAuth("users/reset-password", {
        email: trimmedEmail,
        password,
      });
      setNotice(result.message || "Password updated successfully.");
      setEmail("");
      setPassword("");
      setShowPassword(false);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      <main className="reset-user-pw-page">
        <section className="reset-user-pw-container">
          <h1 className="reset-user-pw-title">Reset User Password</h1>

          {checkingAccess ? (
            <p className="reset-user-pw-loading" role="status">
              Checking access...
            </p>
          ) : (
            <form
              className="reset-user-pw-form"
              onSubmit={handleSubmit}
              autoComplete="off"
            >
              <label
                htmlFor="reset-user-email"
                className="reset-user-pw-label"
              >
                Email:
              </label>
              <div className="reset-user-pw-input-wrap">
                <input
                  id="reset-user-email"
                  name="email"
                  type="email"
                  className="reset-user-pw-input"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setError("");
                    setNotice("");
                  }}
                  autoComplete="off"
                  required
                />
              </div>

              <label
                htmlFor="reset-user-password"
                className="reset-user-pw-label"
              >
                Password:
              </label>
              <div className="reset-user-pw-input-wrap">
                <input
                  id="reset-user-password"
                  name="new-password"
                  type={showPassword ? "text" : "password"}
                  className="reset-user-pw-input has-toggle"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setError("");
                    setNotice("");
                  }}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  className="reset-user-pw-eye"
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

              <div className="reset-user-pw-spacer" aria-hidden="true" />
              <div className="reset-user-pw-actions">
                <button
                  type="submit"
                  className="reset-user-pw-submit"
                  disabled={submitting}
                >
                  {submitting ? "UPDATING..." : "UPDATE"}
                </button>

                {error && (
                  <p className="registration-notice is-error" role="alert">
                    {error}
                  </p>
                )}
                {notice && (
                  <p className="registration-notice is-success" role="status">
                    {notice}
                  </p>
                )}
              </div>
            </form>
          )}
        </section>
      </main>
    </AppShell>
  );
}
