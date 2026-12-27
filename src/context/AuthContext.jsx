import { createContext, useContext, useState, useEffect } from 'react';
import { authAPI } from '../api/services';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('kcws_user');
      return saved ? JSON.parse(saved) : null;
    } catch (_) {
      localStorage.removeItem('kcws_user');
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('kcws_token');
    if (!token) {
      setLoading(false);
      return;
    }
    authAPI
      .me()
      .then((res) => {
        const userData = res.data || res.user || res;
        setUser(userData);
        localStorage.setItem('kcws_user', JSON.stringify(userData));
      })
      .catch(() => {
        localStorage.removeItem('kcws_token');
        localStorage.removeItem('kcws_user');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (email, password) => {
    const res = await authAPI.login({ email, password });
    const token = res.token || res.data?.token;
    const userData = res.user || res.data?.user;
    if (!token || !userData) {
      throw new Error('The login response from the server was incomplete.');
    }
    localStorage.setItem('kcws_token', token);
    localStorage.setItem('kcws_user', JSON.stringify(userData));
    setUser(userData);
    return userData;
  };

  const logout = async () => {
    try {
      await authAPI.logout();
    } catch (_) {
      // ignore expired token
    }
    localStorage.removeItem('kcws_token');
    localStorage.removeItem('kcws_user');
    setUser(null);
  };

  const isStaff = user?.role === 'moderator' || user?.role === 'administrator';
  const isAdmin = user?.role === 'administrator';

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, isStaff, isAdmin }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
