import { useEffect, useState } from 'react';
import { authApi, getStoredToken, setStoredToken } from '../services/api';
import { AuthContext } from './authContextValue';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(getStoredToken()));

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;

    let active = true;

    async function loadCurrentUser() {
      try {
        const data = await authApi.getMe();
        if (active) {
          setUser(data.user);
        }
      } catch {
        setStoredToken(null);
        if (active) {
          setUser(null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadCurrentUser();

    return () => {
      active = false;
    };
  }, []);

  async function login(credentials) {
    const data = await authApi.login(credentials);
    setStoredToken(data.token);
    setUser(data.user);
    return data.user;
  }

  async function register(details) {
    const data = await authApi.register(details);
    setStoredToken(data.token);
    setUser(data.user);
    return data.user;
  }

  function logout() {
    setStoredToken(null);
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
