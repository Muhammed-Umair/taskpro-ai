import axios from 'axios';

export const getApiBaseUrl = () => {
  if (process.env.REACT_APP_API_URL) {
    return process.env.REACT_APP_API_URL;
  }
  if (typeof window !== 'undefined') {
    const { hostname, port, origin } = window.location;
    if (hostname === 'localhost' || hostname === '127.0.0.1' || /^(192\.168\.|10\.)/.test(hostname) || port === '3000') {
      return `http://${hostname}:5000`;
    }
    return origin;
  }
  return 'http://localhost:5000';
};

export const API_BASE_URL = getApiBaseUrl();

const API = axios.create({
  baseURL: API_BASE_URL,
});

// Auto-attach JWT token & optional client Gemini API key
API.interceptors.request.use((config) => {
  const token = localStorage.getItem('tp_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const geminiKey = localStorage.getItem('tp_gemini_key');
  if (geminiKey) {
    config.headers['x-gemini-key'] = geminiKey;
  }
  return config;
});

// Auto logout on expired/invalid JWT
API.interceptors.response.use(
  response => response,
  error => {
    if (error.response?.status === 401) {
      localStorage.removeItem('tp_token');
      localStorage.removeItem('tp_user');
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default API;
