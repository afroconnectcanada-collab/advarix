/**
 * Auth + account context. Uses Base44's built-in login (email and Google can
 * be turned on in Base44 -> Settings -> Authentication).
 */
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [account, setAccount] = useState(null); // { plan, limits, credits, ... }
  const [loading, setLoading] = useState(true);

  const refreshAccount = useCallback(async () => {
    try {
      const res = await base44.functions.invoke('account', {});
      setAccount(res.data);
      return res.data;
    } catch (e) {
      console.warn('account function failed', e);
      setAccount(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const me = await base44.auth.me();
        if (!alive) return;
        setUser(me);
        await refreshAccount();
      } catch {
        if (alive) setUser(null);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [refreshAccount]);

  const login = (next) => base44.auth.redirectToLogin(next || window.location.href);
  const logout = () => base44.auth.logout(window.location.origin);

  return <AuthCtx.Provider value={{ user, account, loading, login, logout, refreshAccount, isAdmin: user?.role === 'admin' }}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  return useContext(AuthCtx);
}
