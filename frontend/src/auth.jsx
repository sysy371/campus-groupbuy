import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, clearAuth, loadAuth, saveAuth, setUnauthorizedHandler } from './api.js';

const AuthContext = createContext(null);

/**
 * 로그인 상태를 앱 전체에 제공한다.
 * user가 null이면 로그인하지 않은 상태다. 화면은 user로 버튼을 고르지만,
 * 실제 권한 검사는 항상 서버가 한다.
 */
export function AuthProvider({ children }) {
  const [auth, setAuth] = useState(loadAuth); // { token, user } 또는 null
  const [notice, setNotice] = useState('');   // 로그인 만료 같은 안내 문구

  const logout = useCallback((message = '') => {
    clearAuth();
    setAuth(null);
    setNotice(message);
  }, []);

  const login = useCallback(async (username, password) => {
    const data = await api('/auth/login', { method: 'POST', body: { username, password } });
    const next = { token: data.accessToken, user: data.user };
    saveAuth(next);
    setAuth(next);
    setNotice('');
    return next.user;
  }, []);

  const signup = useCallback(async ({ username, password, name }) => {
    await api('/auth/signup', { method: 'POST', body: { username, password, name } });
    return login(username, password);
  }, [login]);

  // 서버가 토큰을 거절하면(만료·변조·사용자 없음) 로그아웃하고 안내한다.
  useEffect(() => {
    setUnauthorizedHandler(() => logout('로그인이 만료되었습니다. 다시 로그인해 주세요.'));
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  // 처음 열 때 저장된 토큰이 아직 유효한지 서버에 확인한다.
  useEffect(() => {
    if (loadAuth()) api('/me').catch(() => { /* 401이면 위의 핸들러가 로그아웃 처리 */ });
  }, []);

  const value = useMemo(
    () => ({ user: auth?.user ?? null, login, signup, logout, notice, clearNotice: () => setNotice('') }),
    [auth, login, signup, logout, notice]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
