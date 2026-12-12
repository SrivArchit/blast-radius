import axios from 'axios';

// The one axios instance for the whole client (C8).

const TOKEN_KEY = 'token';

// Falls back to the documented default so a fresh clone works before client/.env exists.
export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

const api = axios.create({ baseURL: API_URL });

// Every request carries the stored token as "Authorization: Bearer <token>".
api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Login and register answer 401 INVALID_CREDENTIALS for a wrong password; that
// message belongs on the form, so those two requests never trigger the redirect.
const NO_REDIRECT_URLS = ['/auth/login', '/auth/register'];

// 401 anywhere else means the token is missing, expired, forged or belongs to a
// deleted user: forget it and go to the login page (full page load, so no stale
// React state survives). The error is still rejected so the caller stops.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || '';
    if (status === 401 && !NO_REDIRECT_URLS.includes(url)) {
      clearToken();
      if (window.location.pathname !== '/login') window.location.assign('/login');
    }
    return Promise.reject(error);
  }
);

// The message to show the user for any failed request. API errors use
// { error: { code, message, details: [{ field, message }] } }; the details say
// which field was wrong, so they are appended when present.
export function getErrorMessage(error) {
  const apiError = error?.response?.data?.error;
  if (apiError) {
    const details = (apiError.details || []).map((d) => d.message).filter(Boolean);
    return details.length ? `${apiError.message}: ${details.join('; ')}` : apiError.message;
  }
  if (error?.request) return `Cannot reach the API at ${API_URL}`;
  return error?.message || 'Something went wrong';
}

export default api;
