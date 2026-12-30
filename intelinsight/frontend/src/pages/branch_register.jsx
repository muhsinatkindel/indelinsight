
import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { focusRegistrationFieldErrors, getAuth, postAuth } from "../authApi.js";
import {
  BRANCH_MAPPING_FIELDS,
  BRANCH_MAPPING_GROUPS,
  EMPTY_BRANCH_MAPPING_OPTIONS,
  INITIAL_BRANCH_MAPPING_FORM,
} from "../branch-mapping.js";
import {
  focusFirstFieldError,
  validateBranchRegistrationStepOne,
} from "../validation.js";
import { canAddBranches } from "../directory-permissions.js";
import AppShell from "./app-shell.jsx";
import SearchableSelect from "./searchable-select.jsx";
import "./register.css";

const initialForm = {
  branchName: "",
  role: "Branch",
  branchCode: "",
  email: "",
  phone: "",
  state: "",
  address: "",
  ...INITIAL_BRANCH_MAPPING_FORM,
};

const STEP_ONE_FIELDS = new Set([
  "branchName",
  "branchCode",
  "email",
  "phone",
  "state",
  "address",
]);

export default function BranchRegister() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState(initialForm);
  const [mappingOptions, setMappingOptions] = useState(
    EMPTY_BRANCH_MAPPING_OPTIONS,
  );
  const [states, setStates] = useState([]);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [optionsError, setOptionsError] = useState("");
  const [notice, setNotice] = useState("");
  const [defaultPassword, setDefaultPassword] = useState("");
  const [isError, setIsError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [validating, setValidating] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const branchNameRef = useRef(null);
  const branchCodeRef = useRef(null);
  const emailRef = useRef(null);
  const phoneRef = useRef(null);
  const stateRef = useRef(null);
  const addressRef = useRef(null);
  const stepOneFormRef = useRef(null);
  const mappingRefs = useRef({});
  const noticeRef = useRef(null);

  const stepOneRefs = {
    branchName: branchNameRef,
    branchCode: branchCodeRef,
    email: emailRef,
    phone: phoneRef,
    state: stateRef,
    address: addressRef,
  };

  const getMappingRefObjects = () =>
    Object.fromEntries(
      BRANCH_MAPPING_FIELDS.map((field) => [
        field.key,
        { current: mappingRefs.current[field.key] || null },
      ]),
    );

  useEffect(() => {
    let active = true;

    Promise.all([getAuth("access"), getAuth("registration-options")])
      .then(([access, options]) => {
        if (!active) return;
        if (!canAddBranches(access)) {
          navigate("/branches", { replace: true });
          return;
        }
        setStates(options.states || []);
        setMappingOptions({
          ...EMPTY_BRANCH_MAPPING_OPTIONS,
          ...(options.branchMappingOptions || {}),
        });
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
    if (name === "role") return;
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: "" }));
    }
    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleNext = async (e) => {
    e.preventDefault();
    setNotice("");
    setIsError(false);

    const validationErrors = validateBranchRegistrationStepOne(form);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      focusFirstFieldError(validationErrors, stepOneRefs);
      return;
    }

    setFieldErrors({});
    setValidating(true);
    try {
      await postAuth("register/branch/validate/", {
        branchName: form.branchName,
        branchCode: form.branchCode,
        email: form.email,
        phone: form.phone,
        state: form.state,
        address: form.address,
      });
      setStep(2);
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    } catch (error) {
      if (!focusRegistrationFieldErrors(error, stepOneRefs, setFieldErrors)) {
        setIsError(true);
        setNotice(error.message || "Could not validate branch details.");
      }
    } finally {
      setValidating(false);
    }
  };

  const handleBack = () => {
    setNotice("");
    setIsError(false);
    setStep(1);
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  };

  const handleClosePasswordNotice = () => {
    setNotice("");
    setDefaultPassword("");
    setStep(1);
    navigate("/branches");
  };

  const hasStepOneError = (error) => {
    if (error?.field && STEP_ONE_FIELDS.has(error.field)) return true;
    if (
      error?.fieldErrors &&
      Object.keys(error.fieldErrors).some((key) => STEP_ONE_FIELDS.has(key))
    ) {
      return true;
    }
    return /email already exists|mail id already exists|enter a valid email|branch code is already in use|branch name is already in use|phone number is already in use/i.test(
      error?.message || "",
    );
  };

  const submitBranch = async (payload) => {
    setNotice("");
    setDefaultPassword("");
    setIsError(false);
    setFieldErrors({});
    setLoading(true);
    try {
      const result = await postAuth("register/branch/", payload);
      const generatedPassword =
        result.defaultPassword ||
        `${payload.branchName.replace(/\s+/g, "").toLowerCase()}#${payload.branchCode.trim()}`;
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
      if (hasStepOneError(error)) {
        setStep(1);
        window.requestAnimationFrame(() => {
          if (
            !focusRegistrationFieldErrors(error, stepOneRefs, setFieldErrors)
          ) {
            setIsError(true);
            setNotice(error.message || "Failed to register branch.");
          }
        });
      } else if (
        !focusRegistrationFieldErrors(
          error,
          getMappingRefObjects(),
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    await submitBranch(form);
  };

  const handleSkipAndCreate = async () => {
    const validationErrors = validateBranchRegistrationStepOne(form);
    if (Object.keys(validationErrors).length > 0) {
      setStep(1);
      setFieldErrors(validationErrors);
      window.requestAnimationFrame(() => {
        focusFirstFieldError(validationErrors, stepOneRefs);
      });
      return;
    }
    await submitBranch({ ...form, ...INITIAL_BRANCH_MAPPING_FORM });
  };

  return (
    <AppShell>
      <main className="registration-page registration-flat-page">
        <section className="registration-card branch-registration-card registration-flat-card">
          <header className="registration-header registration-hero-header">
            <div className="registration-title-group">
              <span className="registration-title-icon is-branch" aria-hidden="true">
                <span className="material-symbols-outlined">add_business</span>
              </span>
              <div>
                <span className="registration-badge">Branch Provisioning</span>
                <h1>Branch Registration</h1>
                <p className="registration-intro">
                  {step === 1
                    ? "Enter the branch account details. Mapping details are optional and can also be added later using Edit."
                    : "All mapping fields are optional. You can assign them now or add/update them later from Branch List → Edit."}
                </p>
              </div>
            </div>
          </header>

          <ol
            className="registration-steps"
            aria-label="Branch registration steps"
          >
            <li
              className={`registration-step ${
                step === 1 ? "is-active" : "is-complete"
              }`}
              aria-current={step === 1 ? "step" : undefined}
            >
              <span className="registration-step-number">1</span>
              <span>Branch Details</span>
            </li>
            <li
              className={`registration-step ${step === 2 ? "is-active" : ""}`}
              aria-current={step === 2 ? "step" : undefined}
            >
              <span className="registration-step-number">2</span>
              <span>Mapping Details (Optional)</span>
            </li>
          </ol>

          {step === 1 ? (
            <form
              ref={stepOneFormRef}
              onSubmit={handleNext}
              className="registration-form"
              noValidate
            >
              <div className="form-section-title">Branch Details</div>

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
                  <span
                    className="field-error"
                    id="branch-name-error"
                    role="alert"
                  >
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
                  <span
                    className="field-error"
                    id="branch-code-error"
                    role="alert"
                  >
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
                  <span
                    className="field-error"
                    id="branch-email-error"
                    role="alert"
                  >
                    {fieldErrors.email}
                  </span>
                )}
                <span className="field-hint">
                  Allowed domains: @indelmoney.com, @indelmoney.in,
                  @indelmoney.org, @indelmoney.net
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
                  <span
                    className="field-error"
                    id="branch-phone-error"
                    role="alert"
                  >
                    {fieldErrors.phone}
                  </span>
                )}
              </label>

              <label>
                State
                <SearchableSelect
                  ref={stateRef}
                  name="state"
                  className={fieldErrors.state ? "input-error" : undefined}
                  aria-invalid={Boolean(fieldErrors.state)}
                  aria-describedby={
                    fieldErrors.state ? "branch-state-error" : undefined
                  }
                  value={form.state}
                  onChange={handleChange}
                  disabled={optionsLoading || !states.length}
                  placeholder={
                    optionsLoading
                      ? "Loading states..."
                      : states.length
                        ? "Select State"
                        : "No states available"
                  }
                  searchPlaceholder="Search states..."
                  required
                  options={[
                    {
                      value: "",
                      label: optionsLoading
                        ? "Loading states..."
                        : states.length
                          ? "Select State"
                          : "No states available",
                    },
                    ...states.map((stateItem) => ({
                      value: String(stateItem.id),
                      label: stateItem.name,
                    })),
                  ]}
                />
                {fieldErrors.state && (
                  <span
                    className="field-error"
                    id="branch-state-error"
                    role="alert"
                  >
                    {fieldErrors.state}
                  </span>
                )}
              </label>

              <label className="full-width">
                Address
                <textarea
                  ref={addressRef}
                  name="address"
                  className={fieldErrors.address ? "input-error" : undefined}
                  aria-invalid={Boolean(fieldErrors.address)}
                  aria-describedby={
                    fieldErrors.address ? "branch-address-error" : undefined
                  }
                  value={form.address}
                  onChange={handleChange}
                  maxLength={500}
                  required
                />
                {fieldErrors.address && (
                  <span
                    className="field-error"
                    id="branch-address-error"
                    role="alert"
                  >
                    {fieldErrors.address}
                  </span>
                )}
              </label>

              <div className="registration-step-actions">
                <button
                  type="submit"
                  className="registration-submit"
                  disabled={loading || validating || Boolean(defaultPassword)}
                >
                  {validating ? "Checking..." : "Next"}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="registration-form">
              {!defaultPassword && form.branchName && (
                <div className="registration-step-summary span-full">
                  <span>
                    <strong>Branch:</strong> {form.branchName}
                  </span>
                  <span>
                    <strong>Code:</strong> {form.branchCode}
                  </span>
                </div>
              )}

              {optionsError && (
                <p className="field-error span-full" role="alert">
                  Could not load mapping options: {optionsError}
                </p>
              )}

              {BRANCH_MAPPING_GROUPS.map((group) => (
                <React.Fragment key={group.key}>
                  <div className="form-section-title">{group.title}</div>
                  {group.fields.map((field) => {
                    const options = mappingOptions[field.key] || [];
                    const errorId = `branch-${field.key}-error`;
                    return (
                      <label key={field.key}>
                        {field.label}
                        <SearchableSelect
                          ref={(el) => {
                            mappingRefs.current[field.key] = el;
                          }}
                          name={field.key}
                          className={
                            fieldErrors[field.key] ? "input-error" : undefined
                          }
                          aria-invalid={Boolean(fieldErrors[field.key])}
                          aria-describedby={
                            fieldErrors[field.key] ? errorId : undefined
                          }
                          value={form[field.key]}
                          onChange={handleChange}
                          disabled={optionsLoading || Boolean(defaultPassword)}
                          placeholder={
                            optionsLoading
                              ? `Loading ${field.shortLabel}...`
                              : field.emptyLabel
                          }
                          searchPlaceholder={`Search ${field.shortLabel}...`}
                          options={[
                            {
                              value: "",
                              label: optionsLoading
                                ? `Loading ${field.shortLabel}...`
                                : field.emptyLabel,
                            },
                            ...options.map((person) => ({
                              value: String(person.id),
                              label: `${person.name}${
                                person.employeeCode
                                  ? ` (${person.employeeCode})`
                                  : ""
                              }`,
                            })),
                          ]}
                        />
                        {fieldErrors[field.key] && (
                          <span
                            className="field-error"
                            id={errorId}
                            role="alert"
                          >
                            {fieldErrors[field.key]}
                          </span>
                        )}
                        {!optionsLoading &&
                          !optionsError &&
                          options.length === 0 && (
                            <span className="field-hint">
                              No active approved {field.roleName} users yet.
                            </span>
                          )}
                      </label>
                    );
                  })}
                </React.Fragment>
              ))}

              <div className="registration-step-actions">
                <button
                  type="button"
                  className="registration-back-button"
                  onClick={handleBack}
                  disabled={loading || Boolean(defaultPassword)}
                >
                  Back
                </button>
                <button
                  type="button"
                  className="registration-back-button"
                  onClick={handleSkipAndCreate}
                  disabled={loading || Boolean(defaultPassword)}
                >
                  {loading ? "Creating Branch..." : "Skip & Create Branch"}
                </button>
                <button
                  type="submit"
                  className="registration-submit"
                  disabled={loading || Boolean(defaultPassword)}
                >
                  {loading ? "Creating Branch..." : "Create Branch"}
                </button>
              </div>
            </form>
          )}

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
