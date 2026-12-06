import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import Home from './pages/Home';
import Manager from './pages/Manager';
import Admin from './pages/Admin';
import Settings from './pages/Settings';
import AppShell from './components/AppShell';
import { IconLogo } from './components/Icons';
import { API_BASE_URL } from './api';

export const AuthContext = React.createContext(null);

function App() {
  const [backendReady, setBackendReady] = useState(false);
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('tp_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem('tp_token') || null);

  useEffect(() => {
    const timer = setTimeout(() => setBackendReady(true), 2500);
    fetch(API_BASE_URL)
      .then(() => {
        clearTimeout(timer);
        setBackendReady(true);
      })
      .catch(() => {
        clearTimeout(timer);
        setBackendReady(true);
      });
    return () => clearTimeout(timer);
  }, []);

  const login = (userData, tok) => {
    setUser(userData);
    setToken(tok);
    localStorage.setItem('tp_user', JSON.stringify(userData));
    localStorage.setItem('tp_token', tok);
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('tp_user');
    localStorage.removeItem('tp_token');
  };

  if (!backendReady) {
    return (
      <div
        style={{
          minHeight: '100vh',
          background: '#101010',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#F5F0E8',
        }}
      >
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: 12,
            background: 'rgba(212, 185, 140, 0.12)',
            border: '1px solid rgba(212, 185, 140, 0.30)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 14,
          }}
        >
          <IconLogo size={22} color="#D4B98C" />
        </div>
        <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em', marginBottom: 4 }}>
          TaskPrio AI
        </div>
        <div style={{ color: '#A39D94', fontSize: 12.5, marginBottom: 20 }}>
          Connecting to workspace...
        </div>
        <div
          style={{
            width: 24,
            height: 24,
            border: '2px solid #30302E',
            borderTopColor: '#D4B98C',
            borderRadius: '50%',
            animation: 'spin 0.75s linear infinite',
          }}
        />
      </div>
    );
  }

  const isMentor = user && ['faculty_mentor', 'subject_teacher'].includes(user.role);
  const isOwnerAdmin = user && user.role === 'admin';
  const defaultRoute = isOwnerAdmin ? '/admin' : '/';

  return (
    <AuthContext.Provider value={{ user, token, login, logout }}>
      <BrowserRouter>
        <Routes>
          <Route
            path="/login"
            element={!user ? <Login initialMode="login" /> : <Navigate to={defaultRoute} replace />}
          />
          <Route
            path="/register"
            element={!user ? <Login initialMode="register" /> : <Navigate to={defaultRoute} replace />}
          />
          <Route
            path="/"
            element={user ? (isOwnerAdmin ? <Navigate to="/admin" replace /> : <AppShell><Home /></AppShell>) : <Navigate to="/login" replace />}
          />
          <Route
            path="/manager"
            element={
              user && isMentor ? (
                <AppShell><Manager /></AppShell>
              ) : (
                <Navigate to={user ? defaultRoute : '/login'} replace />
              )
            }
          />
          <Route
            path="/admin"
            element={
              user && isOwnerAdmin ? (
                <AppShell><Admin /></AppShell>
              ) : (
                <Navigate to={user ? defaultRoute : '/login'} replace />
              )
            }
          />
          <Route
            path="/settings"
            element={user ? <AppShell><Settings /></AppShell> : <Navigate to="/login" replace />}
          />
          <Route
            path="*"
            element={<Navigate to={user ? defaultRoute : '/login'} replace />}
          />
        </Routes>
      </BrowserRouter>
    </AuthContext.Provider>
  );
}

export default App;
