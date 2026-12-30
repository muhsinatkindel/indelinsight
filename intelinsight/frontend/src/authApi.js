
import axios from "axios";

const api = axios.create({
  baseURL: "/api/",
  headers: {
    "Content-Type": "application/json",
  },
  withCredentials: true,
});

// Get CSRF token from Django
export const getCsrfToken = async () => {
  const response = await api.get("csrf/");

  const csrfToken =
    typeof response.data === "object" && response.data !== null
      ? response.data.csrfToken
      : null;

  if (typeof csrfToken !== "string" || !csrfToken) {
    const proxyError = new Error(
      "Unable to reach the backend API. Make sure both Django (port 8000) and Vite (port 5173) are running properly.",
    );
    proxyError.isApiClientError = true;
    throw proxyError;
  }

  api.defaults.headers.common["X-CSRFToken"] = csrfToken;

  return csrfToken;
};

const getErrorMessage = (error) => {
  if (error?.isApiClientError && error.message) {
    return error.message;
  }

  if (!error?.response) {
    return "Cannot connect to the server. Make sure the backend is running on http://127.0.0.1:8000.";
  }

  const responseData = error.response.data;
  if (typeof responseData === "object" && responseData !== null) {
    if (responseData.error) return responseData.error;
    if (responseData.message) return responseData.message;
  }

  const status = error.response.status;
  const responseText = typeof responseData === "string" ? responseData : "";

  if (status === 403 && /csrf/i.test(responseText)) {
    return "Security verification (CSRF) failed. Please open the app at http://localhost:5173 and try again.";
  }

  if (status === 404) {
    return "API endpoint not found. Restart the frontend dev server (npm run dev) so the /api proxy reloads.";
  }

  return "Something went wrong. Please try again.";
};

const createAuthError = (error) => {
  const authError = new Error(getErrorMessage(error));
  authError.status = error.response?.status;
  authError.field = error.response?.data?.field;
  authError.fieldErrors = error.response?.data?.fieldErrors;
  return authError;
};

export const focusRegistrationFieldErrors = (
  error,
  fieldRefs,
  setFieldErrors,
) => {
  const nextErrors =
    error?.fieldErrors && typeof error.fieldErrors === "object"
      ? { ...error.fieldErrors }
      : {};

  if (!Object.keys(nextErrors).length) {
    if (error?.field) {
      nextErrors[error.field] = error.message;
    } else if (
      /email already exists|mail id already exists|enter a valid email/i.test(
        error?.message || "",
      )
    ) {
      nextErrors.email = error.message;
    } else if (/employee code is already in use/i.test(error?.message || "")) {
      nextErrors.employeeCode = error.message;
    } else if (/branch code is already in use/i.test(error?.message || "")) {
      nextErrors.branchCode = error.message;
    } else if (/branch name is already in use/i.test(error?.message || "")) {
      nextErrors.branchName = error.message;
    } else if (/phone number is already in use/i.test(error?.message || "")) {
      nextErrors.phone = error.message;
    }
  }

  const firstField = Object.keys(fieldRefs).find((key) => nextErrors[key]);
  if (!firstField) return false;

  setFieldErrors(nextErrors);
  const targetRef = fieldRefs[firstField];
  targetRef?.current?.scrollIntoView({
    behavior: "smooth",
    block: "center",
  });
  targetRef?.current?.focus({ preventScroll: true });
  return true;
};

export const getAuth = async (endpoint) => {
  try {
    const normalizedEndpoint = endpoint.endsWith("/")
      ? endpoint
      : `${endpoint}/`;
    const response = await api.get(normalizedEndpoint);
    if (typeof response.data === "string" && /<!doctype html/i.test(response.data)) {
      const proxyError = new Error(
        "Unable to reach the backend API. Restart the frontend dev server (npm run dev) so the /api proxy reloads.",
      );
      proxyError.isApiClientError = true;
      throw proxyError;
    }
    return response.data;
  } catch (error) {
    throw createAuthError(error);
  }
};

// POST authentication requests
export const postAuth = async (endpoint, data) => {
  try {
    await getCsrfToken();

    const normalizedEndpoint = endpoint.endsWith("/")
      ? endpoint
      : `${endpoint}/`;
    const response = await api.post(normalizedEndpoint, data);

    return response.data;

  } catch (error) {
    throw createAuthError(error);
  }
};

export const patchAuth = async (endpoint, data) => {
  try {
    await getCsrfToken();

    const normalizedEndpoint = endpoint.endsWith("/")
      ? endpoint
      : `${endpoint}/`;
    const response = await api.patch(normalizedEndpoint, data);

    return response.data;
  } catch (error) {
    throw createAuthError(error);
  }
};

export default api;
