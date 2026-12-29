const ALLOWED_EMAIL_DOMAINS = new Set([
  "indelmoney.com",
  "indelmoney.in",
  "indelmoney.org",
  "indelmoney.net",
]);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PERSON_NAME_RE = /^[A-Za-z][A-Za-z\s.'-]*$/;
const BRANCH_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9\s.'&()-]*$/;
const CODE_RE = /^[A-Za-z0-9/_-]+$/;
const DIGITS_ONLY_RE = /^[0-9]+$/;
const PHONE_CHARS_RE = /^\+?[0-9\s-]+$/;

const ALLOWED_USER_TYPES = new Set([
  "department",
  "admin",
  "super_admin",
  "manager",
]);

const ALLOWED_BRANCH_ACCESS = new Set([
  "No branch access",
  "All branches",
  "Assigned branches",
]);

function validateEmail(raw) {
  const value = (raw || "").trim().toLowerCase();
  if (!value) return "Email ID is required.";
  if (value.length > 254) return "Email ID cannot exceed 254 characters.";
  if (!EMAIL_RE.test(value)) return "Enter a valid email address.";
  const domain = value.split("@")[1] || "";
  if (!ALLOWED_EMAIL_DOMAINS.has(domain)) {
    return "Only @indelmoney.com, @indelmoney.in, @indelmoney.org, and @indelmoney.net email addresses are allowed.";
  }
  return "";
}

function validatePhone(raw) {
  const value = (raw || "").trim();
  if (!value) return "Phone number is required.";
  if (value.length > 15) return "Phone number cannot exceed 15 characters.";
  if (!PHONE_CHARS_RE.test(value)) {
    return "Phone number can only contain digits, spaces, hyphens, and an optional leading +.";
  }
  const digits = value.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) {
    return "Enter a valid phone number with 10 to 15 digits.";
  }
  return "";
}

function validateAddress(raw) {
  const value = (raw || "").trim();
  if (!value) return "Address is required.";
  if (value.length < 5) return "Address must be at least 5 characters.";
  if (value.length > 500) return "Address cannot exceed 500 characters.";
  return "";
}

function validateCode(raw, label, minLen = 2, maxLen = 50) {
  const value = (raw || "").trim();
  if (!value) return `${label} is required.`;
  if (value.length < minLen) {
    return `${label} must be at least ${minLen} characters.`;
  }
  if (value.length > maxLen) {
    return `${label} cannot exceed ${maxLen} characters.`;
  }
  if (!CODE_RE.test(value)) {
    return `${label} can only contain letters, digits, hyphens, underscores, and slashes.`;
  }
  return "";
}

function validateOfficeCode(raw) {
  const value = (raw || "").trim();
  if (!value) return "Office code is required.";
  if (value.length > 50) return "Office code cannot exceed 50 characters.";
  if (!DIGITS_ONLY_RE.test(value)) {
    return "Office code must contain numbers only.";
  }
  return "";
}

export function validateUserRegistrationForm(form) {
  const errors = {};

  const name = (form.name || "").trim();
  if (!name) {
    errors.name = "Full name is required.";
  } else if (name.length < 2) {
    errors.name = "Full name must be at least 2 characters.";
  } else if (name.length > 150) {
    errors.name = "Full name cannot exceed 150 characters.";
  } else if (!PERSON_NAME_RE.test(name)) {
    errors.name =
      "Full name can only contain letters, spaces, dots, hyphens, and apostrophes.";
  }

  const employeeCodeError = validateCode(form.employeeCode, "Employee code", 2, 50);
  if (employeeCodeError) errors.employeeCode = employeeCodeError;

  const emailError = validateEmail(form.email);
  if (emailError) errors.email = emailError;

  const phoneError = validatePhone(form.phone);
  if (phoneError) errors.phone = phoneError;

  const addressError = validateAddress(form.address);
  if (addressError) errors.address = addressError;

  const hasRoles =
    Array.isArray(form.roles) && form.roles.some((id) => String(id).trim());
  const hasSingleRole = Boolean(String(form.role || "").trim());
  if (!hasRoles && !hasSingleRole) {
    errors.role = "Select at least one role.";
  }

  if (!ALLOWED_USER_TYPES.has(form.userType)) {
    errors.userType = "Select a valid user type.";
  }

  if (
    ["department", "super_admin"].includes(form.userType) &&
    !String(form.department || "").trim()
  ) {
    errors.department = "Select a department.";
  }

  const officeCodeError = validateOfficeCode(form.officeCode);
  if (officeCodeError) errors.officeCode = officeCodeError;

  if (!ALLOWED_BRANCH_ACCESS.has(form.branchAccess)) {
    errors.branchAccess = "Select a valid branch access scope.";
  }

  return errors;
}

export function validateBranchRegistrationStepOne(form) {
  const errors = {};

  const branchName = (form.branchName || "").trim();
  if (!branchName) {
    errors.branchName = "Branch name is required.";
  } else if (branchName.length < 2) {
    errors.branchName = "Branch name must be at least 2 characters.";
  } else if (branchName.length > 150) {
    errors.branchName = "Branch name cannot exceed 150 characters.";
  } else if (!BRANCH_NAME_RE.test(branchName)) {
    errors.branchName = "Branch name contains invalid characters.";
  }

  const branchCodeError = validateCode(form.branchCode, "Branch code", 1, 50);
  if (branchCodeError) errors.branchCode = branchCodeError;

  const emailError = validateEmail(form.email);
  if (emailError) errors.email = emailError;

  const phoneError = validatePhone(form.phone);
  if (phoneError) errors.phone = phoneError;

  const addressError = validateAddress(form.address);
  if (addressError) errors.address = addressError;

  if (!String(form.state || "").trim()) {
    errors.state = "Select a state.";
  }

  return errors;
}

export function focusFirstFieldError(errors, fieldRefs) {
  const firstField = Object.keys(fieldRefs).find((key) => errors[key]);
  if (!firstField) return false;
  const target = fieldRefs[firstField]?.current;
  if (target) {
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.focus({ preventScroll: true });
  }
  return true;
}
