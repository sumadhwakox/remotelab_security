// Shared API client: short-lived access JWT stays in memory; refresh JWT is an HttpOnly cookie.
import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5001/api',
  withCredentials: true
});

const SAFE_METHODS = new Set(['get', 'head', 'options']);
let accessToken = null;
let csrfToken = null;
let csrfRequest = null;
let refreshRequest = null;

export function setAccessToken(token) {
  accessToken = typeof token === 'string' && token ? token : null;
}

export function getAccessToken() {
  return accessToken;
}

export function clearAuthState() {
  accessToken = null;
}

async function getCsrfToken() {
  if (csrfToken) return csrfToken;
  if (!csrfRequest) {
    csrfRequest = api.get('/auth/csrf')
      .then((response) => {
        csrfToken = response.data.csrfToken;
        return csrfToken;
      })
      .finally(() => { csrfRequest = null; });
  }
  return csrfRequest;
}

export async function refreshAccessToken() {
  if (!refreshRequest) {
    refreshRequest = api.post('/auth/refresh', {}, { __skipAuthRefresh: true })
      .then((response) => {
        setAccessToken(response.data.token);
        return response.data;
      })
      .catch((error) => {
        clearAuthState();
        window.dispatchEvent(new CustomEvent('remote-lab-auth-expired'));
        throw error;
      })
      .finally(() => { refreshRequest = null; });
  }
  return refreshRequest;
}

api.interceptors.request.use(async (config) => {
  const method = (config.method || 'get').toLowerCase();
  config.headers = config.headers || {};

  // Ignore any stale Authorization header from older localStorage-based builds.
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  else delete config.headers.Authorization;

  if (!SAFE_METHODS.has(method)) {
    const token = await getCsrfToken();
    config.headers['X-CSRF-Token'] = token;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const url = String(original?.url || '');
    const excluded = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/csrf'];
    const shouldRefresh = error.response?.status === 401 && original && !original.__authRetried &&
      !original.__skipAuthRefresh && !excluded.some((path) => url.includes(path));

    if (shouldRefresh) {
      original.__authRetried = true;
      try {
        await refreshAccessToken();
        return api.request(original);
      } catch (_refreshError) {
        return Promise.reject(error);
      }
    }

    if (error.response?.status === 403 && error.response?.data?.code === 'CSRF_TOKEN_INVALID' &&
        original && !original.__csrfRetried) {
      original.__csrfRetried = true;
      csrfToken = null;
      csrfRequest = null;
      await getCsrfToken();
      return api.request(original);
    }
    return Promise.reject(error);
  }
);

export default api;
