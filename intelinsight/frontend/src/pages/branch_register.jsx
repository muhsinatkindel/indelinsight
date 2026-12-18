
import React, { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { focusRegistrationFieldErrors, postAuth } from "../authApi.js";
import AppShell from "./app-shell.jsx";
import RegistrationTypeSelector from "./registration-type-selector.jsx";
import "./register.css";

const initialForm = {
  branchName: "",
  role: "Branch",
  branchCode: "",
  email: "",
  phone: "",
  address: "",
};

export default function BranchRegister() {
  const navigate = useNavigate();
  const [form, setForm] = useState(initialForm);
  const [notice, setNotice] = useState("");
  const [defaultPassword, setDefaultPassword] = useState("");
  const [isError, setIsError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const branchNameRef = useRef(null);
  const branchCodeRef = useRef(null);
  const emailRef = useRef(null);
  const phoneRef = useRef(null);
  const noticeRef = useRef(null);

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === "role") return;
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: "" }));
    }
    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleClosePasswordNotice = () => {
    setNotice("");
    setDefaultPassword("");
    navigate("/branches/pending");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setNotice("");
    setDefaultPassword("");
    setIsError(false);
    setFieldErrors({});
    setLoading(true);
    try {
      const result = await postAuth("register/branch/", form);
      const generatedPassword =
        result.defaultPassword ||
        `${form.branchName.replace(/\s+/g, "").toLowerCase()}#${form.branchCode.trim()}`;
      setNotice(result.message || "Branch account created successfully.");
      setDefaultPassword(generatedPassword);
      setForm(initialForm);
      window.requestAnimationFrame(() => {
        noticeRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
      });
    } catch (error) {
      if (
        !focusRegistrationFieldErrors(
          error,
          {
            branchName: branchNameRef,
            branchCode: branchCodeRef,
            email: emailRef,
            phone: phoneRef,
          },
          setFieldErrors,
        )
      ) {
        setIsError(true);
        setNotice(error.message || "Failed to register branch.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppShell>
      <main className="registration-page">
      <section className="registration-card branch-registration-card">
        {/* <h1>Branch Registration</h1>
        <p>Create a new branch account.</p> */}
        <h1>Branch Registration</h1>
            <p className="registration-intro">
              Create a new branch account.
            </p>
        <RegistrationTypeSelector selected="branch" />

        <form onSubmit={handleSubmit} className="registration-form">

          <label>
            Branch Name
            <input
              ref={branchNameRef}
              name="branchName"
              className={fieldErrors.branchName ? "input-error" : undefined}
              aria-invalid={Boolean(fieldErrors.branchName)}
              aria-describedby={
                fieldErrors.branchName ? "branch-name-error" : undefined
              }
              value={form.branchName}
              onChange={handleChange}
              required
            />
            {fieldErrors.branchName && (
              <span className="field-error" id="branch-name-error" role="alert">
                {fieldErrors.branchName}
              </span>
            )}
          </label>

          <label>
            Role
            <input name="role" value={form.role} readOnly />
          </label>

          <label>
            Branch Code
            <input
              ref={branchCodeRef}
              name="branchCode"
              className={fieldErrors.branchCode ? "input-error" : undefined}
              aria-invalid={Boolean(fieldErrors.branchCode)}
              aria-describedby={
                fieldErrors.branchCode ? "branch-code-error" : undefined
              }
              value={form.branchCode}
              onChange={handleChange}
              required
            />
            {fieldErrors.branchCode && (
              <span className="field-error" id="branch-code-error" role="alert">
                {fieldErrors.branchCode}
              </span>
            )}
          </label>

          <label>
            Email ID
            <input
              ref={emailRef}
              type="email"
              name="email"
              className={fieldErrors.email ? "input-error" : undefined}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={
                fieldErrors.email ? "branch-email-error" : undefined
              }
              value={form.email}
              onChange={handleChange}
              required
            />
            {fieldErrors.email && (
              <span className="field-error" id="branch-email-error" role="alert">
                {fieldErrors.email}
              </span>
            )}
            <span className="field-hint">
              Allowed domains: @indelmoney.com, @indelmoney.in, @indelmoney.org
            </span>
          </label>

          <label>
            Phone Number
            <input
              ref={phoneRef}
              type="tel"
              name="phone"
              className={fieldErrors.phone ? "input-error" : undefined}
              aria-invalid={Boolean(fieldErrors.phone)}
              aria-describedby={
                fieldErrors.phone ? "branch-phone-error" : undefined
              }
              value={form.phone}
              onChange={handleChange}
              required
            />
            {fieldErrors.phone && (
              <span className="field-error" id="branch-phone-error" role="alert">
                {fieldErrors.phone}
              </span>
            )}
          </label>

          <label className="span-full">
            Address
            <textarea name="address" value={form.address}
              onChange={handleChange} required />
          </label>

          <button
            type="submit"
            className="registration-submit"
            disabled={loading || Boolean(defaultPassword)}
          >
            {loading ? "Creating Branch..." : "Create Branch"}
          </button>

        </form>

        {notice && (
          <div
            ref={noticeRef}
            className={`registration-notice ${isError ? "is-error" : "is-success"}`}
            role="status"
          >
            <div>
              <span>{notice}</span>
              {defaultPassword && (
                <>
                  {" "}
                  Default password: <strong>{defaultPassword}</strong>
                </>
              )}
            </div>
            {defaultPassword && (
              <button
                type="button"
                className="registration-notice-close"
                onClick={handleClosePasswordNotice}
              >
                Close
              </button>
            )}
          </div>
        )}
        {/* <p className="registration-footer">
          Already registered? <Link to="/login">Sign in</Link>
        </p> */}
      </section>
      </main>
    </AppShell>
  );
}
