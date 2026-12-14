import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profil, setProfil] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadUser() {
      const token = sessionStorage.getItem('accessToken');
      if (token) {
        const cachedUser = sessionStorage.getItem('authUser');
        if (cachedUser) {
          try {
            setUser(JSON.parse(cachedUser));
            const cachedProfil = sessionStorage.getItem('authProfil');
            if (cachedProfil) setProfil(JSON.parse(cachedProfil));
          } catch (_) {
            sessionStorage.removeItem('authUser');
            sessionStorage.removeItem('authProfil');
          }
        }
        try {
          const { data } = await api.get('/auth/me');
          setUser(data);
          sessionStorage.setItem('authUser', JSON.stringify(data));
          const profile = data.partenaire || data.livreur || null;
          setProfil(profile);
          if (profile) sessionStorage.setItem('authProfil', JSON.stringify(profile));
          else sessionStorage.removeItem('authProfil');
        } catch (err) {
          if (err.response?.status === 401 || err.response?.status === 403) {
            sessionStorage.removeItem('accessToken');
            sessionStorage.removeItem('refreshToken');
            sessionStorage.removeItem('authUser');
            sessionStorage.removeItem('authProfil');
            setUser(null);
            setProfil(null);
          } else {
            // Une panne réseau/CORS momentanée ne doit pas effacer une session valide.
            console.warn('Session conservée : serveur temporairement inaccessible.', err.message);
          }
        }
      }
      setLoading(false);
    }
    loadUser();
  }, []);

  const login = async (identifier, password) => {
    const cleanId = (identifier || '').toString().trim();
    const cleanPass = (password || '').toString().trim();
    const { data } = await api.post('/auth/login', { identifier: cleanId, password: cleanPass });
    sessionStorage.setItem('accessToken', data.accessToken);
    sessionStorage.setItem('refreshToken', data.refreshToken);
    sessionStorage.setItem('authUser', JSON.stringify(data.user));
    if (data.profil) sessionStorage.setItem('authProfil', JSON.stringify(data.profil));
    else sessionStorage.removeItem('authProfil');
    setUser(data.user);
    setProfil(data.profil);
    return data;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch (e) {
      // ignore
    } finally {
      sessionStorage.removeItem('accessToken');
      sessionStorage.removeItem('refreshToken');
      sessionStorage.removeItem('authUser');
      sessionStorage.removeItem('authProfil');
      setUser(null);
      setProfil(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, profil, login, logout, loading, setUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
