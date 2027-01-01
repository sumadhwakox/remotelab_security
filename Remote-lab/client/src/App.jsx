import { Routes, Route, Navigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import LoginPage from './pages/LoginPage';
import Dashboard from './pages/Dashboard';
import SignupPage from './pages/SignupPage';
import api, { clearAuthState, refreshAccessToken, setAccessToken } from './api';

function App() {
  const [auth, setAuth] = useState({ user: null, ready: false });

  useEffect(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    let mounted = true;
    const restore = async () => {
      try {
        const result = await refreshAccessToken();
        if (mounted) setAuth({ user: result.user, ready: true });
      } catch (_error) {
        clearAuthState();
        if (mounted) setAuth({ user: null, ready: true });
      }
    };
    const onExpired = () => {
      clearAuthState();
      if (mounted) setAuth({ user: null, ready: true });
    };
    window.addEventListener('remote-lab-auth-expired', onExpired);
    restore();
    return () => {
      mounted = false;
      window.removeEventListener('remote-lab-auth-expired', onExpired);
    };
  }, []);

  const handleLogin = (token, user) => {
    setAccessToken(token);
    setAuth({ user, ready: true });
  };

  const handleLogout = async () => {
    try {
      await api.post('/auth/logout');
    } catch (_error) {
      // Always clear local authentication even when the server is unreachable.
    }
    clearAuthState();
    setAuth({ user: null, ready: true });
  };

  if (!auth.ready) {
    return <div className="min-h-screen grid place-items-center bg-slate-100 text-slate-600">Restoring secure session…</div>;
  }

  return (
    <div className="min-h-screen bg-slate-100">
      <Routes>
        <Route path="/login" element={auth.user ? <Navigate to="/dashboard" /> : <LoginPage onLogin={handleLogin} />} />
        <Route path="/signup" element={auth.user ? <Navigate to="/dashboard" /> : <SignupPage />} />
        <Route path="/dashboard" element={auth.user ? <Dashboard user={auth.user} onLogout={handleLogout} /> : <Navigate to="/login" />} />
        <Route path="*" element={<Navigate to={auth.user ? '/dashboard' : '/login'} />} />
      </Routes>
    </div>
  );
}

export default App;
