import { useEffect, useState } from 'react';
import { ShieldAlert, Activity, UserX, LockKeyhole, RefreshCw } from 'lucide-react';
import api from '../api';

const severityClass = {
  critical: 'bg-red-100 text-red-800',
  high: 'bg-orange-100 text-orange-800',
  medium: 'bg-amber-100 text-amber-800',
  low: 'bg-sky-100 text-sky-800',
  info: 'bg-slate-100 text-slate-700'
};

export default function SecurityCenter() {
  const [summary, setSummary] = useState(null);
  const [events, setEvents] = useState([]);
  const [lockouts, setLockouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [summaryRes, eventsRes, lockoutsRes] = await Promise.all([
        api.get('/security/summary'), api.get('/security/events?limit=75'), api.get('/security/users/lockouts')
      ]);
      setSummary(summaryRes.data);
      setEvents(eventsRes.data);
      setLockouts(lockoutsRes.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load Security Center data.');
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h4 className="font-semibold text-slate-900">Security Operations Center</h4><p className="text-xs text-slate-500">Audit activity, login abuse and active account lockouts from the server.</p></div>
        <button onClick={load} className="inline-flex items-center gap-2 border border-slate-300 rounded-lg px-3 py-2 text-xs"><RefreshCw size={14}/> Refresh</button>
      </div>
      {error && <div className="rounded-lg border border-red-200 bg-red-50 text-red-700 p-3 text-sm">{error}</div>}
      <div className="grid grid-cols-2 xl:grid-cols-5 gap-3">
        {[
          ['Events · 24h', summary?.total24h, Activity],
          ['High / Critical', summary?.highSeverity24h, ShieldAlert],
          ['Failed logins', summary?.failedLogins24h, UserX],
          ['Access denials', summary?.deniedEvents24h, LockKeyhole],
          ['Active sessions', summary?.activeSessions, Activity]
        ].map(([label, value, Icon]) => <div key={label} className="bg-white border border-slate-200 rounded-xl p-3">
          <div className="flex justify-between text-xs text-slate-500 gap-1"><span>{label}</span><Icon size={15}/></div>
          <div className="text-2xl font-semibold text-slate-900 mt-2">{loading ? '—' : value ?? 0}</div>
        </div>)}
      </div>
      <div className="grid xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-4">
          <h5 className="font-semibold text-sm text-slate-900 mb-3">Recent security audit events</h5>
          {loading ? <p className="text-sm text-slate-500">Loading audit events…</p> : events.length === 0 ? <p className="text-sm text-slate-500">No audit events recorded yet.</p> : (
            <div className="overflow-x-auto"><table className="w-full text-xs min-w-[650px]">
              <thead className="text-left bg-slate-50 text-slate-500"><tr><th className="p-2">Time</th><th className="p-2">Event</th><th className="p-2">Actor</th><th className="p-2">IP</th><th className="p-2">Severity</th></tr></thead>
              <tbody>{events.map((event) => <tr key={event.id} className="border-t border-slate-100">
                <td className="p-2 whitespace-nowrap">{new Date(event.createdAt).toLocaleString()}</td>
                <td className="p-2">{event.action}</td>
                <td className="p-2">{event.actor?.email || event.actorRole || 'anonymous'}</td>
                <td className="p-2">{event.ipAddress}</td>
                <td className="p-2"><span className={`rounded px-2 py-1 capitalize ${severityClass[event.severity] || severityClass.info}`}>{event.severity}</span></td>
              </tr>)}</tbody>
            </table></div>
          )}
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <h5 className="font-semibold text-sm text-slate-900 mb-3">Temporarily locked accounts</h5>
          {lockouts.length === 0 ? <p className="text-sm text-slate-500">No accounts currently locked.</p> : <div className="space-y-3">
            {lockouts.map((item) => <div key={item._id} className="border-b border-slate-100 pb-3">
              <div className="font-medium text-sm text-slate-800">{item.name}</div>
              <div className="text-xs text-slate-500">{item.email} · {item.role}</div>
              <div className="text-xs text-red-700 mt-1">Unlocks: {new Date(item.lockedUntil).toLocaleString()}</div>
              <div className="text-xs text-slate-500">Failed attempts: {item.failedLoginAttempts}</div>
            </div>)}
          </div>}
          <p className="text-[11px] text-slate-400 mt-4">Security event counts are derived from audit records, not inferred threat intelligence.</p>
        </div>
      </div>
    </section>
  );
}
