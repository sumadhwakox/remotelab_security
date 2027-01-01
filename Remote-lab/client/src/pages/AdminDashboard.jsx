import { useEffect, useState } from 'react';
import api from '../api';
import CircularsPanel from '../components/CircularsPanel';
import SecurityCenter from '../components/SecurityCenter';

function AdminDashboard({ user }) {
  const [sessions, setSessions] = useState([]);
  const [activeTab, setActiveTab] = useState('activity');
  const [users, setUsers] = useState([]);
  const [circularForm, setCircularForm] = useState({
    title: '',
    content: '',
    audience: 'student'
  });
  const [sendingCircular, setSendingCircular] = useState(false);
  const [circularFeedback, setCircularFeedback] = useState('');
  const [circularRefreshKey, setCircularRefreshKey] = useState(0);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [error, setError] = useState('');
  const token = ''; // access token is supplied by the shared API client from memory
  const sessionStatusCounts = {
    ongoing: sessions.filter((session) => session.status === 'ongoing').length,
    notStarted: sessions.filter((session) => session.status === 'scheduled').length,
    ended: sessions.filter((session) => session.status === 'ended').length
  };

  const fetchSessions = async () => {
    setLoadingSessions(true);
    try {
      const res = await api.get('/admin/sessions', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setSessions(res.data);
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.message || 'Failed to load sessions');
    } finally {
      setLoadingSessions(false);
    }
  };

  const fetchUsers = async () => {
    setLoadingUsers(true);
    try {
      const res = await api.get('/admin/users', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setUsers(res.data);
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.message || 'Failed to load users');
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    fetchSessions();
    fetchUsers();

    const statusRefresh = setInterval(fetchSessions, 30000);
    return () => clearInterval(statusRefresh);
  }, []);

  const updateUser = async (id, updates) => {
    try {
      const res = await api.patch(`/admin/users/${id}`, updates, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setUsers((prev) => prev.map((u) => (u._id === id ? res.data : u)));
    } catch (err) {
      console.error('Admin update user error', err);
      alert(
        err.response?.data?.message || 'Failed to update user. Check console.'
      );
    }
  };

  const toggleActive = (id, current) => {
    updateUser(id, { isActive: !current });
  };

  const removeUser = async (userToRemove) => {
    if (!window.confirm(`Remove ${userToRemove.name} (${userToRemove.role})? This cannot be undone.`)) {
      return;
    }

    setError('');
    try {
      await api.delete(`/admin/users/${userToRemove._id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setUsers((prev) => prev.filter((u) => u._id !== userToRemove._id));
    } catch (err) {
      console.error('Admin remove user error', err);
      setError(err.response?.data?.message || 'Failed to remove user');
    }
  };

  const sendCircular = async (event) => {
    event.preventDefault();
    setSendingCircular(true);
    setCircularFeedback('');
    try {
      await api.post('/circulars', circularForm, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setCircularForm((current) => ({
        ...current,
        title: '',
        content: ''
      }));
      setCircularRefreshKey((current) => current + 1);
      setCircularFeedback('Circular sent successfully.');
    } catch (err) {
      console.error('Send circular error', err);
      setCircularFeedback(err.response?.data?.message || 'Failed to send circular.');
    } finally {
      setSendingCircular(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-slate-900">
          Admin Dashboard
        </h3>
        <p className="text-sm text-slate-600">
          Welcome, {user.name}. Manage users and sessions here.
        </p>
      </div>

      {error && (
        <div className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
          {error}
        </div>
      )}

      <div role="tablist" aria-label="Admin dashboard views" className="flex gap-2 border-b border-slate-200">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'activity'}
          onClick={() => setActiveTab('activity')}
          className={`border-b-2 px-3 py-2 text-sm font-medium ${activeTab === 'activity' ? 'border-sky-600 text-sky-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
        >
          Session Activity
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'users'}
          onClick={() => setActiveTab('users')}
          className={`border-b-2 px-3 py-2 text-sm font-medium ${activeTab === 'users' ? 'border-sky-600 text-sky-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
        >
          Users
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'circulars'}
          onClick={() => setActiveTab('circulars')}
          className={`border-b-2 px-3 py-2 text-sm font-medium ${activeTab === 'circulars' ? 'border-sky-600 text-sky-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
        >
          Circulars
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'security'}
          onClick={() => setActiveTab('security')}
          className={`border-b-2 px-3 py-2 text-sm font-medium ${activeTab === 'security' ? 'border-sky-600 text-sky-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
        >
          Security Center
        </button>
      </div>

      {activeTab === 'security' && <SecurityCenter />}

      {activeTab === 'circulars' && (
        <section className="space-y-4">
          <form onSubmit={sendCircular} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
            <div>
              <h4 className="text-sm font-semibold text-slate-800">Send a Circular</h4>
              <p className="mt-1 text-xs text-slate-500">
                Send one circular to every user in a role, or to students and instructors together.
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <label className="space-y-1 text-xs font-medium text-slate-700">
                Circular title
                <input
                  type="text"
                  value={circularForm.title}
                  onChange={(event) => setCircularForm((current) => ({ ...current, title: event.target.value }))}
                  maxLength={160}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-700">
                Send to
                <select
                  value={circularForm.audience}
                  onChange={(event) => setCircularForm((current) => ({ ...current, audience: event.target.value }))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="student">All students</option>
                  <option value="instructor">All instructors</option>
                  <option value="all">All students and instructors</option>
                </select>
              </label>
            </div>
            <label className="block space-y-1 text-xs font-medium text-slate-700">
              Message
              <textarea
                value={circularForm.content}
                onChange={(event) => setCircularForm((current) => ({ ...current, content: event.target.value }))}
                maxLength={5000}
                rows={5}
                required
                className="w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            {circularFeedback && (
              <p role="status" className={`text-sm ${circularFeedback.includes('successfully') ? 'text-emerald-700' : 'text-red-600'}`}>
                {circularFeedback}
              </p>
            )}
            <button
              type="submit"
              disabled={sendingCircular}
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-60"
            >
              {sendingCircular ? 'Sending...' : 'Send Circular'}
            </button>
          </form>
          <CircularsPanel refreshKey={circularRefreshKey} />
        </section>
      )}

      {activeTab === 'activity' && <section className="bg-white border border-slate-200 rounded-xl p-4">
        <h4 className="text-sm font-semibold text-slate-800 mb-3">
          Instructor Session Activity
        </h4>
        <div className="mb-3 flex flex-wrap gap-2 text-xs">
          <span className="rounded-md bg-emerald-50 px-2 py-1 font-medium text-emerald-700">Ongoing: {sessionStatusCounts.ongoing}</span>
          <span className="rounded-md bg-sky-50 px-2 py-1 font-medium text-sky-700">Not started: {sessionStatusCounts.notStarted}</span>
          <span className="rounded-md bg-slate-100 px-2 py-1 font-medium text-slate-600">Ended: {sessionStatusCounts.ended}</span>
        </div>
        {loadingSessions ? (
          <p className="text-sm text-slate-500">Loading schedule...</p>
        ) : sessions.length === 0 ? (
          <p className="text-sm text-slate-500">No sessions allocated yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-2 py-2 text-left">Session</th>
                  <th className="px-2 py-2 text-left">Instructor</th>
                  <th className="px-2 py-2 text-left">Date</th>
                  <th className="px-2 py-2 text-left">Start</th>
                  <th className="px-2 py-2 text-left">End</th>
                  <th className="px-2 py-2 text-left">Duration</th>
                  <th className="px-2 py-2 text-left">Status</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((session) => {
                  const start = session.startTime ? new Date(session.startTime) : null;
                  const end = session.endTime ? new Date(session.endTime) : null;
                  const duration = start && end
                    ? `${((end - start) / (1000 * 60 * 60)).toFixed(2)} hrs`
                    : '-';
                  const statusLabel = session.status === 'ongoing'
                    ? 'Ongoing'
                    : session.status === 'ended'
                      ? 'Ended'
                      : 'Not started';
                  const statusClass = session.status === 'ongoing'
                    ? 'bg-emerald-100 text-emerald-700'
                    : session.status === 'ended'
                      ? 'bg-slate-100 text-slate-600'
                      : 'bg-sky-100 text-sky-700';

                  return (
                    <tr key={session._id} className="border-t border-slate-100">
                      <td className="px-2 py-2">{session.title}</td>
                      <td className="px-2 py-2">{session.instructor?.name || '-'}</td>
                      <td className="px-2 py-2">{start ? start.toLocaleDateString() : '-'}</td>
                      <td className="px-2 py-2">{start ? start.toLocaleTimeString() : '-'}</td>
                      <td className="px-2 py-2">{end ? end.toLocaleTimeString() : '-'}</td>
                      <td className="px-2 py-2">{duration}</td>
                      <td className="px-2 py-2">
                        <span className={`inline-flex rounded-md px-2 py-1 font-medium ${statusClass}`}>
                          {statusLabel}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>}

      {/* Users */}
      {activeTab === 'users' && <section className="bg-white border border-slate-200 rounded-xl p-4">
        <h4 className="text-sm font-semibold text-slate-800 mb-3">Users</h4>
        {loadingUsers ? (
          <p className="text-sm text-slate-500">Loading users...</p>
        ) : users.length === 0 ? (
          <p className="text-sm text-slate-500">No users found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-2 py-2 text-left">Name</th>
                  <th className="px-2 py-2 text-left">Email</th>
                  <th className="px-2 py-2 text-left">Role</th>
                  <th className="px-2 py-2 text-left">Active</th>
                  <th className="px-2 py-2 text-left">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u._id} className="border-t border-slate-100">
                    <td className="px-2 py-2">{u.name}</td>
                    <td className="px-2 py-2">{u.email}</td>
                    <td className="px-2 py-2">{u.role}</td>
                    <td className="px-2 py-2">
                      {u.isActive ? (
                        <span className="text-emerald-600 font-medium">
                          Yes
                        </span>
                      ) : (
                        <span className="text-slate-500">No</span>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => toggleActive(u._id, u.isActive)}
                          className={`inline-flex items-center rounded-md text-xs font-medium px-3 py-1.5 ${
                            u.isActive
                              ? 'bg-red-600 hover:bg-red-700 text-white'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          }`}
                        >
                          {u.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                        {['student', 'instructor'].includes(u.role) && (
                          <button
                            onClick={() => removeUser(u)}
                            className="inline-flex items-center rounded-md bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>}
    </div>
  );
}

export default AdminDashboard;
