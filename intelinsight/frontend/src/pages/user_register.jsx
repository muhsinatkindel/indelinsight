import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  focusRegistrationFieldErrors,
  getAuth,
  postAuth,
} from "../authApi.js";
import {
  focusFirstFieldError,
  validateUserRegistrationForm,
} from "../validation.js";
import { canAddUsers } from "../directory-permissions.js";
import AppShell from "./app-shell.jsx";
import SearchableSelect from "./searchable-select.jsx";
import "./register.css";

const initialForm = {
  name: "",
  role: "",
  roles: [],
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
  const [roleSearch, setRoleSearch] = useState("");
  const [departments, setDepartments] = useState([]);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [optionsError, setOptionsError] = useState("");
  const [form, setForm] = useState(initialForm);
  const [notice, setNotice] = useState("");
  const [defaultPassword, setDefaultPassword] = useState("");
  const [isError, setIsError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const nameRef = useRef(null);
  const employeeCodeRef = useRef(null);
  const emailRef = useRef(null);
  const phoneRef = useRef(null);
  const addressRef = useRef(null);
  const roleRef = useRef(null);
  const userTypeRef = useRef(null);
  const departmentRef = useRef(null);
  const officeCodeRef = useRef(null);
  const branchAccessRef = useRef(null);
  const noticeRef = useRef(null);

  const fieldRefs = {
    name: nameRef,
    employeeCode: employeeCodeRef,
    email: emailRef,
    phone: phoneRef,
    address: addressRef,
    role: roleRef,
    userType: userTypeRef,
    department: departmentRef,
    officeCode: officeCodeRef,
    branchAccess: branchAccessRef,
  };

  useEffect(() => {
    let active = true;

    Promise.all([getAuth("access"), getAuth("registration-options")])
      .then(([access, options]) => {
        if (!active) return;
        if (!canAddUsers(access)) {
          navigate("/users", { replace: true });
          return;
        }
        const sortedRoles = [...(options.roles || [])].sort((a, b) =>
          String(a.name || "").localeCompare(String(b.name || ""), undefined, {
            sensitivity: "base",
          }),
        );
        setRoles(sortedRoles);
        setDepartments(options.departments);
      })
      .catch((error) => {
        if (!active) return;
        if (error.status === 401) {
          navigate("/login", { replace: true });
          return;
        }
        setOptionsError(error.message);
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
    if (fieldErrors[name] || (name === "userType" && fieldErrors.department)) {
      setFieldErrors((prev) => ({
        ...prev,
        [name]: "",
        ...(name === "userType" ? { department: "" } : {}),
      }));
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

  const handleRoleToggle = (roleId) => {
    const idStr = String(roleId);
    if (fieldErrors.role) {
      setFieldErrors((prev) => ({ ...prev, role: "" }));
    }
    setForm((prev) => {
      const exists = prev.roles.includes(idStr);
      const nextRoles = exists
        ? prev.roles.filter((id) => id !== idStr)
        : [...prev.roles, idStr];
      return {
        ...prev,
        roles: nextRoles,
        role: nextRoles[0] || "",
      };
    });
  };

  const handleClosePasswordNotice = () => {
    setNotice("");
    setDefaultPassword("");
    navigate("/users");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setNotice("");
    setDefaultPassword("");
    setIsError(false);

    const validationErrors = validateUserRegistrationForm(form);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      focusFirstFieldError(validationErrors, fieldRefs);
      return;
    }

    setFieldErrors({});
    setLoading(true);

    try {
      const result = await postAuth("register/user/", form);
      const generatedPassword =
        result.defaultPassword ||
        `${form.name.replace(/\s+/g, "")}#${form.employeeCode.trim()}`;
      setNotice(result.message || "User account created successfully.");
      setDefaultPassword(generatedPassword);
      setForm(initialForm);
      setRoleSearch("");
      window.requestAnimationFrame(() => {
        noticeRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
      });
    } catch (error) {
      if (
        !focusRegistrationFieldErrors(error, fieldRefs, setFieldErrors)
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
      <main className="registration-page registration-flat-page">
        <section className="registration-card registration-flat-card user-registration-card">
          <header className="registration-header registration-hero-header">
            <div className="registration-title-group">
              <span className="registration-title-icon" aria-hidden="true">
                <span className="material-symbols-outlined">person_add</span>
              </span>
              <div>
                <span className="registration-badge">Account Provisioning</span>
                <h1>User Registration</h1>
                <p className="registration-intro">
                  Create a new employee or management account within the INDEL Insight network.
                </p>
              </div>
            </div>
          </header>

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

          <form onSubmit={handleSubmit} className="registration-form" noValidate>
            <div className="form-section-title">Personal &amp; Contact Details</div>

            <label>
              Full Name
              <input
                ref={nameRef}
                name="name"
                className={fieldErrors.name ? "input-error" : undefined}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={fieldErrors.name ? "user-name-error" : undefined}
                placeholder="e.g., Arjun Das"
                value={form.name}
                onChange={handleChange}
                maxLength={150}
                required
              />
              {fieldErrors.name && (
                <span className="field-error" id="user-name-error" role="alert">
                  {fieldErrors.name}
                </span>
              )}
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
                Allowed domains: @indelmoney.com, @indelmoney.in, @indelmoney.org, @indelmoney.net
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

            <label className="span-two">
              Residential / Mailing Address
              <textarea
                ref={addressRef}
                name="address"
                className={fieldErrors.address ? "input-error" : undefined}
                aria-invalid={Boolean(fieldErrors.address)}
                aria-describedby={
                  fieldErrors.address ? "user-address-error" : undefined
                }
                placeholder="Enter complete street address, city, and state"
                value={form.address}
                onChange={handleChange}
                maxLength={500}
                required
              />
              {fieldErrors.address && (
                <span className="field-error" id="user-address-error" role="alert">
                  {fieldErrors.address}
                </span>
              )}
            </label>

            <div className="form-section-title">Role &amp; Organizational Assignment</div>

            <div className="role-multi-select span-full">
              <div className="role-multi-header">
                <span className="role-multi-label">
                  Roles
                  {form.roles.length > 0 && (
                    <span className="role-multi-count">
                      {" "}
                      ({form.roles.length} selected)
                    </span>
                  )}
                </span>
                <div className="role-search-wrap">
                  <span
                    className="material-symbols-outlined role-search-icon"
                    aria-hidden="true"
                  >
                    search
                  </span>
                  <input
                    type="search"
                    className="role-search-input"
                    placeholder="Search roles..."
                    aria-label="Search roles"
                    value={roleSearch}
                    onChange={(e) => setRoleSearch(e.target.value)}
                    disabled={optionsLoading || roles.length === 0}
                  />
                  {roleSearch && (
                    <button
                      type="button"
                      className="role-search-clear"
                      onClick={() => setRoleSearch("")}
                      aria-label="Clear role search"
                    >
                      <span
                        className="material-symbols-outlined"
                        aria-hidden="true"
                      >
                        close
                      </span>
                    </button>
                  )}
                </div>
              </div>
              <div
                ref={roleRef}
                tabIndex={-1}
                className={`role-checkbox-list ${fieldErrors.role ? "input-error" : ""}`}
                role="group"
                aria-label="Roles"
                aria-invalid={Boolean(fieldErrors.role)}
                aria-describedby={fieldErrors.role ? "user-role-error" : undefined}
              >
                {optionsLoading ? (
                  <span className="field-hint">Loading roles...</span>
                ) : roles.length === 0 ? (
                  <span className="field-hint">No roles available</span>
                ) : (() => {
                  const query = roleSearch.trim().toLowerCase();
                  const filteredRoles = query
                    ? roles.filter((role) =>
                        String(role.name || "").toLowerCase().includes(query),
                      )
                    : roles;
                  if (filteredRoles.length === 0) {
                    return (
                      <span className="field-hint">
                        No roles match &ldquo;{roleSearch.trim()}&rdquo;
                      </span>
                    );
                  }
                  return filteredRoles.map((role) => {
                    const idStr = String(role.id);
                    const checked = form.roles.includes(idStr);
                    return (
                      <label
                        key={role.id}
                        className={`role-checkbox-item ${checked ? "is-selected" : ""}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleRoleToggle(role.id)}
                        />
                        <span>{role.name}</span>
                      </label>
                    );
                  });
                })()}
              </div>
              {fieldErrors.role && (
                <span className="field-error" id="user-role-error" role="alert">
                  {fieldErrors.role}
                </span>
              )}
            </div>

            <label>
              User Type
              <SearchableSelect
                ref={userTypeRef}
                name="userType"
                className={fieldErrors.userType ? "input-error" : undefined}
                aria-invalid={Boolean(fieldErrors.userType)}
                aria-describedby={
                  fieldErrors.userType ? "user-type-error" : undefined
                }
                value={form.userType}
                onChange={handleChange}
                placeholder="Select User Type"
                searchPlaceholder="Search user types..."
                required
                options={[
                  { value: "", label: "Select User Type" },
                  { value: "department", label: "Department" },
                  { value: "admin", label: "Admin" },
                  { value: "super_admin", label: "Super Admin" },
                  { value: "manager", label: "Manager" },
                ]}
              />
              {fieldErrors.userType && (
                <span className="field-error" id="user-type-error" role="alert">
                  {fieldErrors.userType}
                </span>
              )}
            </label>

            {["department", "super_admin"].includes(form.userType) && (
              <label>
                Department
                <SearchableSelect
                  ref={departmentRef}
                  name="department"
                  className={fieldErrors.department ? "input-error" : undefined}
                  aria-invalid={Boolean(fieldErrors.department)}
                  aria-describedby={
                    fieldErrors.department ? "user-department-error" : undefined
                  }
                  value={form.department}
                  onChange={handleChange}
                  placeholder={
                    optionsLoading
                      ? "Loading departments..."
                      : departments.length
                        ? "Select Department"
                        : "No departments available"
                  }
                  searchPlaceholder="Search departments..."
                  required
                  options={[
                    {
                      value: "",
                      label: optionsLoading
                        ? "Loading departments..."
                        : departments.length
                          ? "Select Department"
                          : "No departments available",
                    },
                    ...departments.map((department) => ({
                      value: String(department.id),
                      label: department.name,
                    })),
                  ]}
                />
                {fieldErrors.department && (
                  <span
                    className="field-error"
                    id="user-department-error"
                    role="alert"
                  >
                    {fieldErrors.department}
                  </span>
                )}
              </label>
            )}

            <label>
              Office Code
              <input
                ref={officeCodeRef}
                name="officeCode"
                className={fieldErrors.officeCode ? "input-error" : undefined}
                aria-invalid={Boolean(fieldErrors.officeCode)}
                aria-describedby={
                  fieldErrors.officeCode ? "user-office-code-error" : undefined
                }
                placeholder="e.g., 1001"
                inputMode="numeric"
                pattern="[0-9]*"
                value={form.officeCode}
                onChange={handleChange}
                maxLength={50}
                required
              />
              {fieldErrors.officeCode && (
                <span
                  className="field-error"
                  id="user-office-code-error"
                  role="alert"
                >
                  {fieldErrors.officeCode}
                </span>
              )}
            </label>

            <div className="form-section-title">Permissions &amp; Security</div>

            <label>
              Branch Access Scope
              <SearchableSelect
                ref={branchAccessRef}
                name="branchAccess"
                className={fieldErrors.branchAccess ? "input-error" : undefined}
                aria-invalid={Boolean(fieldErrors.branchAccess)}
                aria-describedby={
                  fieldErrors.branchAccess ? "user-branch-access-error" : undefined
                }
                value={form.branchAccess}
                onChange={handleChange}
                searchPlaceholder="Search access scope..."
                options={[
                  { value: "No branch access", label: "No branch access" },
                  { value: "All branches", label: "All branches" },
                  { value: "Assigned branches", label: "Assigned branches" },
                ]}
              />
              {fieldErrors.branchAccess && (
                <span
                  className="field-error"
                  id="user-branch-access-error"
                  role="alert"
                >
                  {fieldErrors.branchAccess}
                </span>
              )}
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