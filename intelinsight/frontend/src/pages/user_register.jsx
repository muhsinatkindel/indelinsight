import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  focusRegistrationFieldErrors,
  getAuth,
  postAuth,
} from "../authApi.js";
import AppShell from "./app-shell.jsx";
import RegistrationTypeSelector from "./registration-type-selector.jsx";
import "./register.css";

const initialForm = {
  name: "",
  role: "",
  userType: "",
  department: "",
  officeCode: "",
  employeeCode: "",
  address: "",
  email: "",
  phone: "",
  branchAccess: "No branch access",
};

export default function UserRegister() {
  const navigate = useNavigate();
  const [roles, setRoles] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [optionsError, setOptionsError] = useState("");
  const [form, setForm] = useState(initialForm);
  const [notice, setNotice] = useState("");
  const [defaultPassword, setDefaultPassword] = useState("");
  const [isError, setIsError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const employeeCodeRef = useRef(null);
  const emailRef = useRef(null);
  const phoneRef = useRef(null);
  const noticeRef = useRef(null);

  useEffect(() => {
    let active = true;

    getAuth("registration-options")
      .then((options) => {
        if (active) {
          setRoles(options.roles);
          setDepartments(options.departments);
        }
      })
      .catch((error) => {
        if (active) setOptionsError(error.message);
      })
      .finally(() => {
        if (active) setOptionsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: "" }));
    }

    setForm((prev) => ({
      ...prev,
      [name]: value,
      ...(name === "userType" &&
      !["department", "super_admin"].includes(value)
        ? { department: "" }
        : {}),
    }));
  };

  const handleClosePasswordNotice = () => {
    setNotice("");
    setDefaultPassword("");
    navigate("/users/pending");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setNotice("");
    setDefaultPassword("");
    setIsError(false);
    setFieldErrors({});
    setLoading(true);

    try {
      const result = await postAuth("register/user/", form);
      const generatedPassword =
        result.defaultPassword ||
        `${form.name.trim()}#${form.employeeCode.trim()}`;
      setNotice(result.message || "User account created successfully.");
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
            employeeCode: employeeCodeRef,
            email: emailRef,
            phone: phoneRef,
          },
          setFieldErrors,
        )
      ) {
        setIsError(true);
        setNotice(error.message || "Failed to register user.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppShell>
      <main className="registration-page">
        <section className="registration-card">
          <header className="registration-header">
            <span className="registration-badge">Account Provisioning</span>
            <h1>User Registration</h1>
            <p className="registration-intro">
              Create a new employee or management account within the INDEL Insight network.
            </p>
          </header>

          <RegistrationTypeSelector selected="user" />

          {optionsError && (
            <div className="registration-notice is-error" role="alert">
              Could not load registration options: {optionsError}
            </div>
          )}
          {!optionsLoading && !optionsError &&
            (!roles.length || !departments.length) && (
              <div className="registration-notice is-error" role="status">
                Add roles and departments in the admin before registering users.
              </div>
            )}

          <form onSubmit={handleSubmit} className="registration-form">
            <div className="form-section-title">Personal &amp; Contact Details</div>

            <label>
              Full Name
              <input
                name="name"
                placeholder="e.g., Arjun Das"
                value={form.name}
                onChange={handleChange}
                required
              />
            </label>

            <label>
              Employee Code
              <input
                ref={employeeCodeRef}
                name="employeeCode"
                className={fieldErrors.employeeCode ? "input-error" : undefined}
                aria-invalid={Boolean(fieldErrors.employeeCode)}
                aria-describedby={
                  fieldErrors.employeeCode ? "user-employee-code-error" : undefined
                }
                placeholder="e.g., EMP-1042"
                value={form.employeeCode}
                onChange={handleChange}
                required
              />
              {fieldErrors.employeeCode && (
                <span
                  className="field-error"
                  id="user-employee-code-error"
                  role="alert"
                >
                  {fieldErrors.employeeCode}
                </span>
              )}
            </label>

            <label>
              Corporate Email ID
              <input
                ref={emailRef}
                type="email"
                name="email"
                className={fieldErrors.email ? "input-error" : undefined}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={
                  fieldErrors.email ? "user-email-error" : undefined
                }
                placeholder="arjun.das@indelmoney.com"
                value={form.email}
                onChange={handleChange}
                required
              />
              {fieldErrors.email && (
                <span className="field-error" id="user-email-error" role="alert">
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
                  fieldErrors.phone ? "user-phone-error" : undefined
                }
                placeholder="+91 98765 43210"
                value={form.phone}
                onChange={handleChange}
                required
              />
              {fieldErrors.phone && (
                <span className="field-error" id="user-phone-error" role="alert">
                  {fieldErrors.phone}
                </span>
              )}
            </label>

            <label className="span-full">
              Residential / Mailing Address
              <textarea
                name="address"
                placeholder="Enter complete street address, city, and state"
                value={form.address}
                onChange={handleChange}
                required
              />
            </label>

            <div className="form-section-title">Role &amp; Organizational Assignment</div>

            <label>
              Role
              <select
                name="role"
                value={form.role}
                onChange={handleChange}
                required
              >
                <option value="">
                  {optionsLoading
                    ? "Loading roles..."
                    : roles.length
                      ? "Select Role"
                      : "No roles available"}
                </option>
                {roles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              User Type
              <select
                name="userType"
                value={form.userType}
                onChange={handleChange}
                required
              >
                <option value="">Select User Type</option>
                <option value="department">Department</option>
                <option value="admin">Admin</option>
                <option value="super_admin">Super Admin</option>
                <option value="manager">Manager</option>
              </select>
            </label>

            {["department", "super_admin"].includes(form.userType) && (
              <label>
                Department
                <select
                  name="department"
                  value={form.department}
                  onChange={handleChange}
                  required
                >
                  <option value="">
                    {optionsLoading
                      ? "Loading departments..."
                      : departments.length
                        ? "Select Department"
                        : "No departments available"}
                  </option>
                  {departments.map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label>
              Office Code
              <input
                name="officeCode"
                placeholder="e.g., KL-EKM-01"
                value={form.officeCode}
                onChange={handleChange}
                required
              />
            </label>

            <div className="form-section-title">Permissions &amp; Security</div>

            <label>
              Branch Access Scope
              <select
                name="branchAccess"
                value={form.branchAccess}
                onChange={handleChange}
              >
                <option>No branch access</option>
                <option>All branches</option>
                <option>Assigned branches</option>
              </select>
            </label>

            <button
              type="submit"
              className="registration-submit"
              disabled={loading || Boolean(defaultPassword)}
            >
              {loading ? "Creating Account..." : "Create User Account"}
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

         
        </section>
      </main>
    </AppShell>
  );
}