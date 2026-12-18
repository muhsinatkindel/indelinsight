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
        <div className="login-layout">
            <aside className="login-brand-pane">
                <div className="login-brand-logo">
                    <img
                        src="/images/insight_logo.png"
                        alt="INDEL Insight"
                        className="brand-logo"
                    />
                </div>

                <div className="brand-pane-content">
                    <div className="brand-accent-bar" />
                    <h1>Unified access for every branch and team.</h1>
                    <p>
                        Manage regional dispatch, branch compliance, and staff permissions
                        from one secure corporate workspace.
                    </p>

                    <div className="brand-highlights">
                        <div className="highlight-card">
                            <span className="material-symbols-outlined" aria-hidden="true">
                                verified_user
                            </span>
                            <div>
                                <strong>Role-based branch security</strong>
                                <span>
                                    Scoped permissions across regional hubs and service offices.
                                </span>
                            </div>
                        </div>
                        <div className="highlight-card">
                            <span className="material-symbols-outlined" aria-hidden="true">
                                hub
                            </span>
                            <div>
                                <strong>Real-time branch directory</strong>
                                <span>
                                    Manage branch and employee records from one workspace.
                                </span>
                            </div>
                        </div>
                    </div>
                </div>

                <footer>
                  
                </footer>
            </aside>

            <main className="login-auth-pane">
                <section className="login-form-wrapper">
                    <header className="login-heading">
                        <div className="login-form-logo">
                            <img
                                src="/images/insight_logo2.png"
                                alt="INDEL Insight"
                                className="login-form-logo-img"
                            />
                        </div>
                        <h2>Sign in to INDEL Insight</h2>
                        <p>
                            Enter your corporate credentials to continue to your branch
                            workspace.
                        </p>
                    </header>

                    <form className="login-form" onSubmit={handleSubmit}>
                        {error && (
                            <div className="login-error" role="alert">
                                <span className="material-symbols-outlined" aria-hidden="true">
                                    error
                                </span>
                                {error}
                            </div>
                        )}

                        <div className="form-group">
                            <label htmlFor="login-email">Work email</label>
                            <div className="input-container">
                                <span
                                    className="material-symbols-outlined field-icon"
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
                                    placeholder="yourname@indelmoney.in"
                                    required
                                />
                            </div>
                        </div>

                        <div className="form-group">
                            <div className="password-header">
                                <label htmlFor="login-password">Password</label>
                                <Link to="/forgot-password">Forgot password?</Link>
                            </div>
                            <div className="input-container">
                                <span
                                    className="material-symbols-outlined field-icon"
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
                                    className="password-toggle"
                                    onClick={() => setShowPassword((shown) => !shown)}
                                    aria-label={showPassword ? "Hide password" : "Show password"}
                                >
                                    <span className="material-symbols-outlined" aria-hidden="true">
                                        {showPassword ? "visibility_off" : "visibility"}
                                    </span>
                                </button>
                            </div>
                        </div>

                       

                        <button
                            type="submit"
                            className="signin-button"
                            disabled={loading}
                        >
                            {loading ? "Signing in..." : "Sign in to portal"}
                        </button>
                    </form>



                </section>
            </main>
            <AppFooter />
        </div>
    );
}
