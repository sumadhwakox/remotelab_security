import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import InstructorDashboard from './InstructorDashboard';
import StudentDashboard from './StudentDashboard';
import AdminDashboard from './AdminDashboard';
import DeviceSessionsPanel from '../components/DeviceSessionsPanel';
import { getAccessToken, refreshAccessToken } from '../api';

function Dashboard({ user, onLogout }) {
  const [socket, setSocket] = useState(null);
  const [showDevices, setShowDevices] = useState(false);

  useEffect(() => {
    const s = io(import.meta.env.VITE_SOCKET_URL || 'http://localhost:5001', {
      withCredentials: true,
      auth: (callback) => callback({ token: getAccessToken() }),
      reconnection: true
    });
    setSocket(s);

    let refreshInProgress = false;
    s.on('connect_error', async (error) => {
      if (refreshInProgress || !/expired|invalid authentication|session/i.test(error.message || '')) return;
      refreshInProgress = true;
      try {
        await refreshAccessToken();
        s.auth = (callback) => callback({ token: getAccessToken() });
        s.connect();
      } catch (_refreshError) {
        // The app-level auth-expired handler will return the user to sign-in.
      } finally {
        refreshInProgress = false;
      }
    });

    s.on('disconnect', async (reason) => {
      // A server-initiated disconnect can indicate an expired or revoked session.
      // Try refresh once; if the server has revoked the session, api.js returns the user to sign-in.
      if (reason !== 'io server disconnect' || refreshInProgress) return;
      refreshInProgress = true;
      try {
        await refreshAccessToken();
        s.auth = (callback) => callback({ token: getAccessToken() });
        s.connect();
      } catch (_refreshError) {
        // The app-level auth-expired handler will return the user to sign-in.
      } finally {
        refreshInProgress = false;
      }
    });

    return () => {
      s.disconnect();
      setSocket(null);
    };
  }, []);

  const renderContent = () => {
    if (!socket) return <div className="flex items-center justify-center h-40 text-slate-500 text-sm">Connecting real-time features…</div>;
    if (user.role === 'instructor') return <InstructorDashboard user={user} socket={socket} />;
    if (user.role === 'student') return <StudentDashboard user={user} socket={socket} />;
    if (user.role === 'admin') return <AdminDashboard user={user} socket={socket} />;
    return <div>Unknown role</div>;
  };

  return (
    <div className="flex flex-col h-screen">
      <header className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Remote Lab</h2>
          <p className="text-xs text-slate-500">Logged in as <span className="font-medium">{user.name}</span> ({user.role})</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowDevices(true)} className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">Manage devices</button>
          <button onClick={onLogout} className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">Logout</button>
        </div>
      </header>
      <main className="flex-1 overflow-y-auto p-4 bg-white">{renderContent()}</main>
      {showDevices && <DeviceSessionsPanel onClose={() => setShowDevices(false)} onLogout={onLogout} />}
    </div>
  );
}

export default Dashboard;
