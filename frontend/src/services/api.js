import axios from 'axios';
import { getApiBaseUrl } from './urls';

const api = axios.create({
  baseURL: getApiBaseUrl(),
  // Le backend effectue plusieurs requêtes MySQL par écran ; 10 s provoquait
  // des échecs visibles lors du chargement des livreurs et des transmissions.
  timeout: 30000,
});

// Intercepteur : ajouter le token JWT à chaque requête
api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem('accessToken');
  if (token) {
    config.headers.Authorization = 'Bearer ' + token;
  }
  return config;
});

// Intercepteur : gérer l'expiration du token (401 -> refresh auto)
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error.response?.status === 401 && !error.config._retry) {
      error.config._retry = true;
      try {
        const refreshToken = sessionStorage.getItem('refreshToken');
        if (refreshToken) {
          const { data } = await axios.post(getApiBaseUrl() + '/auth/refresh-token', { refreshToken });
          sessionStorage.setItem('accessToken', data.accessToken);
          error.config.headers.Authorization = 'Bearer ' + data.accessToken;
          return api(error.config); // Rejouer la requête originale
        }
      } catch (refreshErr) {
        sessionStorage.removeItem('accessToken');
        sessionStorage.removeItem('refreshToken');
        sessionStorage.removeItem('authUser');
        sessionStorage.removeItem('authProfil');
        window.location.href = '/';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
