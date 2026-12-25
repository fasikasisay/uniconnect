import axios from 'axios';

export const TOKEN_KEY = 'ucp_token';

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api' });

// Attach the JWT to every request. Other UCP modules can import this same client.
api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Expired/revoked token on a protected call: drop it and tell the app.
api.interceptors.response.use(
  (res) => res,
  (error) => {
    const url = error.config?.url || '';
    const isCredentialCall = url.includes('/auth/login') || url.includes('/auth/register');
    if (error.response?.status === 401 && !isCredentialCall && localStorage.getItem(TOKEN_KEY)) {
      localStorage.removeItem(TOKEN_KEY);
      window.dispatchEvent(new Event('ucp:unauthorized'));
    }
    return Promise.reject(error);
  }
);

// Turns an API error into { message, fieldErrors }.
export const parseError = (error) => ({
  message: error.response?.data?.message || 'Network error, please try again',
  fieldErrors: error.response?.data?.errors || {},
});

export default api;
