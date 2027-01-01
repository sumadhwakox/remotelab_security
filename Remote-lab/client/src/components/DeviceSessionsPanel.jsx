import { useEffect, useState } from 'react';
import { Laptop, Smartphone, Monitor, RefreshCw, ShieldX, X } from 'lucide-react';
import api from '../api';

function deviceIcon(name = '') {
  if (/mobile|android|apple/i.test(name)) return Smartphone;
  if (/desktop|windows|linux|mac/i.test(name)) return Monitor;
  return Laptop;
}

export default function DeviceSessionsPanel({ onClose, onLogout }) {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const response = await api.get('/auth/sessions');
      setSessions(response.data);
    } catch (error) {
      setMessage(error.response?.data?.message || 'Could not load device sessions.');
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const revoke = async (session) => {
    try {
      await api.delete(`/auth/sessions/${session.id}`);
      if (session.current) await onLogout();
      else { setMessage('Device session revoked.'); await load(); }
    } catch (error) { setMessage(error.response?.data?.message || 'Could not revoke device.'); }
  };

  const revokeAll = async () => {
    if (!window.confirm('Log out all devices, including this one?')) return;
    try {
      await api.post('/auth/logout-all');
      await onLogout();
    } catch (error) { setMessage(error.response?.data?.message || 'Could not revoke all sessions.'); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4" onClick={onClose}>
      <section className="bg-white w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl shadow-xl p-5" onClick={(event) => event.stopPropagation()}>
        <div className="flex justify-between items-center mb-4">
          <div><h3 className="font-semibold text-lg text-slate-900">Active devices</h3><p className="text-xs text-slate-500">Review and revoke your authenticated sessions.</p></div>
          <button onClick={onClose} aria-label="Close"><X /></button>
        </div>
        {message && <p className="mb-3 rounded-lg bg-amber-50 text-amber-800 p-2 text-sm">{message}</p>}
        {loading ? <p className="text-sm text-slate-500">Loading devices…</p> : sessions.length === 0 ? <p className="text-sm text-slate-500">No active sessions found.</p> : (
          <div className="space-y-3">
            {sessions.map((session) => {
              const Icon = deviceIcon(session.deviceName);
              return <div key={session.id} className="border border-slate-200 rounded-xl p-3 flex gap-3 items-center">
                <div className="bg-slate-100 rounded-lg p-2"><Icon size={22} /></div>
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-sm text-slate-900">{session.deviceName} · {session.browser}</div>
                  <div className="text-xs text-slate-500">IP: {session.ipAddress} · Last active: {new Date(session.lastUsedAt).toLocaleString()}</div>
                  {session.current && <span className="inline-block mt-1 text-xs text-emerald-700 font-medium">This device</span>}
                </div>
                <button onClick={() => revoke(session)} className="text-xs rounded-lg border border-red-200 text-red-700 px-3 py-2 hover:bg-red-50">Revoke</button>
              </div>;
            })}
          </div>
        )}
        <div className="mt-5 flex flex-wrap justify-between gap-2">
          <button onClick={load} className="inline-flex gap-2 items-center text-sm border rounded-lg px-3 py-2"><RefreshCw size={15}/> Refresh</button>
          <button onClick={revokeAll} className="inline-flex gap-2 items-center text-sm bg-red-600 text-white rounded-lg px-3 py-2"><ShieldX size={15}/> Log out all devices</button>
        </div>
      </section>
    </div>
  );
}
