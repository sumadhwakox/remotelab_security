import { useEffect, useState } from 'react';
import api from '../api';
import ChatPanel from '../components/ChatPanel';
import CircularsPanel from '../components/CircularsPanel';
import ProtectedImage from '../components/ProtectedImage';
import { downloadProtectedFile } from '../utils/downloadProtectedFile';

const addHoursToLocalDateTime = (value, hours) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const end = new Date(date.getTime() + hours * 60 * 60 * 1000);
  return new Date(end.getTime() - end.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
};

function InstructorDashboard({ user, socket }) {
  const [sessions, setSessions] = useState([]);
  const [form, setForm] = useState({
    title: '',
    description: '',
    startTime: '',
    endTime: ''
  });
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deletingSessionId, setDeletingSessionId] = useState('');
  const [error, setError] = useState('');

  const [presence, setPresence] = useState({});
  const [helpRequests, setHelpRequests] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState('');
  const [screens, setScreens] = useState({});
  const [assignmentSubmissions, setAssignmentSubmissions] = useState([]);
  const [report, setReport] = useState(null);

  // attendance
  const [attendanceRecords, setAttendanceRecords] = useState([]); // instructor view

  // activity alerts (student visibility)
  const [activityAlerts, setActivityAlerts] = useState({});
  // shape: { [sessionId]: { [studentId]: { hidden: boolean, at: timestamp } } }

  // for enlarged screen preview
  const [previewScreen, setPreviewScreen] = useState(null);
  // shape: { studentName, imageUrl, takenAt }

  // add-student modal + students list
  const [allStudents, setAllStudents] = useState([]); // all users with role student
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [addingStudent, setAddingStudent] = useState(false);
  const [addError, setAddError] = useState('');
  const [removingStudentId, setRemovingStudentId] = useState('');
  const [removeError, setRemoveError] = useState('');

  const token = ''; // access token is supplied by the shared API client from memory
  const activeSession = sessions.find((s) => s._id === activeSessionId);

  const fetchSessions = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/sessions/mine', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setSessions(res.data);
      if (res.data.length && !activeSessionId) {
        setActiveSessionId(res.data[0]._id);
      }
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.message || 'Failed to load sessions');
    } finally {
      setLoading(false);
    }
  };

  const fetchHelpRequests = async () => {
    try {
      const res = await api.get('/help-requests', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setHelpRequests(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchSubmissions = async (sessionId) => {
    if (!sessionId) return;
    try {
      const res = await api.get(`/assignments/${sessionId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setAssignmentSubmissions(res.data);
    } catch (err) {
      console.error('Fetch submissions error', err);
      setAssignmentSubmissions([]);
    }
  };

  const fetchReport = async (sessionId) => {
    if (!sessionId) {
      setReport(null);
      return;
    }
    try {
      const res = await api.get(`/reports/session/${sessionId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setReport(res.data);
    } catch (err) {
      console.error('Fetch report error', err);
      setReport(null);
    }
  };

  // fetch all students (for add-to-session)
  const fetchAllStudents = async () => {
    try {
      const res = await api.get('/admin/users', {
        headers: { Authorization: `Bearer ${token}` }
      });
      // filter only students
      const students = (res.data || []).filter((u) => u.role === 'student');
      console.log(students)
      setAllStudents(students);
    } catch (err) {
      console.error('fetchAllStudents error', err);
      setAllStudents([]);
    }
  };

  // fetch attendance records for instructor
  const fetchAttendance = async (sessionId) => {
    if (!sessionId) {
      setAttendanceRecords([]);
      return;
    }
    try {
      const res = await api.get(`/attendance/${sessionId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setAttendanceRecords(res.data.attendance || []);
    } catch (err) {
      console.error('fetchAttendance error', err);
      setAttendanceRecords([]);
    }
  };

  // mark present/absent
  const markAttendance = async (sessionId, studentId, status) => {
    if (!sessionId || !studentId) return;
    try {
      await api.post(
        `/attendance/${sessionId}/mark`,
        { studentId, status },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      // refresh local list
      await fetchAttendance(sessionId);

      // notify others via socket so they can refresh
      socket?.emit('attendance:updated', { sessionId });
    } catch (err) {
      console.error('markAttendance error', err);
      alert(err.response?.data?.message || 'Failed to update attendance');
    }
  };

  // add student to a session (server route: POST /sessions/:id/add-student)
  // instructor frontend - corrected addStudentToSession
const addStudentToSession = async (sessionId, studentId) => {
  if (!sessionId || !studentId) return;
  setAddingStudent(true);
  setAddError('');
  try {
    // NOTE: use '/admin/sessions' because route is mounted as /api/admin in server
    // If your `api` helper already prefixes '/api', use `/admin/...`
    await api.post(
      `/admin/sessions/${sessionId}/add-student`,
      { studentId },
      {
        headers: { Authorization: `Bearer ${token}` }
      }
    );

    // refresh sessions & attendance
    await fetchSessions();
    await fetchAttendance(sessionId);

    socket?.emit('session:students:updated', { sessionId });
    setShowAddModal(false);
    setSelectedStudentId('');
  } catch (err) {
    console.error('addStudentToSession error', err);
    // show server message if available
    setAddError(err.response?.data?.message || 'Failed to add student');
  } finally {
    setAddingStudent(false);
  }
};

  const removeStudentFromSession = async (sessionId, studentId) => {
    if (!sessionId || !studentId) return;
    if (!window.confirm('Remove this student from the session?')) return;

    setRemovingStudentId(studentId);
    setRemoveError('');
    try {
      await api.post(
        `/admin/sessions/${sessionId}/remove-student`,
        { studentId },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      await fetchSessions();
      await fetchAttendance(sessionId);
      socket?.emit('session:students:updated', { sessionId });
    } catch (err) {
      console.error('Remove student error', err);
      setRemoveError(err.response?.data?.message || 'Failed to remove student');
    } finally {
      setRemovingStudentId('');
    }
  };


  useEffect(() => {
    fetchSessions();
    fetchHelpRequests();
    fetchAllStudents();
  }, []);

  // join sockets rooms for sessions
  useEffect(() => {
    if (!socket) return;
    sessions.forEach((s) => {
      socket.emit('session:join', { sessionId: s._id });
    });
  }, [socket, sessions]);

  // socket listeners
  useEffect(() => {
    if (!socket) return;

    const handlePresenceUpdate = (data) => {
      setPresence((prev) => ({
        ...prev,
        [data.sessionId]: data.onlineStudentIds
      }));
    };

    const handleHelpNew = (help) => {
      setHelpRequests((prev) => [help, ...prev]);
    };

    const handleScreenUpdate = (data) => {
      setScreens((prev) => {
        const prevSession = prev[data.sessionId] || {};
        return {
          ...prev,
          [data.sessionId]: {
            ...prevSession,
            [data.studentId]: {
              imageUrl: data.imageUrl,
              takenAt: data.takenAt
            }
          }
        };
      });
    };

    const handleAttendanceUpdated = ({ sessionId }) => {
      // refresh attendance if current session
      if (sessionId === activeSessionId) {
        fetchAttendance(sessionId);
      }
    };

    // STUDENT VISIBILITY HANDLER
    const handleStudentVisibility = (payload) => {
      if (!payload || !payload.sessionId || !payload.studentId) return;

      setActivityAlerts((prev) => {
        const bySession = prev[payload.sessionId]
          ? { ...prev[payload.sessionId] }
          : {};

        bySession[payload.studentId] = {
          hidden: !!payload.hidden,
          at: payload.at || new Date().toISOString()
        };

        return { ...prev, [payload.sessionId]: bySession };
      });
    };

    const handleStudentsUpdated = ({ sessionId }) => {
      // refresh session list if this affects the current instructor
      fetchSessions();
      if (sessionId === activeSessionId) {
        fetchAttendance(sessionId);
      }
    };

    socket.on('presence:update', handlePresenceUpdate);
    socket.on('help:new', handleHelpNew);
    socket.on('screen:update', handleScreenUpdate);
    socket.on('attendance:updated', handleAttendanceUpdated);
    socket.on('student:visibility', handleStudentVisibility);
    socket.on('session:students:updated', handleStudentsUpdated);

    return () => {
      socket.off('presence:update', handlePresenceUpdate);
      socket.off('help:new', handleHelpNew);
      socket.off('screen:update', handleScreenUpdate);
      socket.off('attendance:updated', handleAttendanceUpdated);
      socket.off('student:visibility', handleStudentVisibility);
      socket.off('session:students:updated', handleStudentsUpdated);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, activeSessionId]);

  // refresh submissions + report + attendance when activeSession changes
  useEffect(() => {
    if (!activeSessionId) return;
    fetchSubmissions(activeSessionId);
    fetchReport(activeSessionId);
    fetchAttendance(activeSessionId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSessionId]);

  const handleFormChange = (e) => {
    const { name, value } = e.target;
    setForm((current) => {
      const updated = { ...current, [name]: value };
      if (name === 'startTime' && current.endTime) {
        const duration = new Date(current.endTime) - new Date(value);
        if (!Number.isFinite(duration) || duration <= 0 || duration > 3 * 60 * 60 * 1000) {
          updated.endTime = '';
        }
      }
      return updated;
    });
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setCreating(true);
    setError('');
    try {
      const payload = {
        title: form.title,
        description: form.description || undefined,
        startTime: form.startTime || undefined,
        endTime: form.endTime || undefined
      };

      if (form.startTime && form.endTime) {
        const duration = new Date(form.endTime) - new Date(form.startTime);
        if (duration <= 0 || duration > 3 * 60 * 60 * 1000) {
          setError('A session must be longer than 0 and no more than 3 hours');
          setCreating(false);
          return;
        }
      }

      await api.post('/sessions', payload, {
        headers: { Authorization: `Bearer ${token}` }
      });

      setForm({ title: '', description: '', startTime: '', endTime: '' });
      await fetchSessions();
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.message || 'Failed to create session');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteSession = async (session) => {
    if (!window.confirm(`Delete session "${session.title}"?`)) return;

    setDeletingSessionId(session._id);
    setError('');
    try {
      await api.delete(`/sessions/${session._id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (activeSessionId === session._id) {
        setActiveSessionId('');
      }
      await fetchSessions();
    } catch (err) {
      console.error('Delete session error', err);
      setError(err.response?.data?.message || 'Failed to delete session');
    } finally {
      setDeletingSessionId('');
    }
  };

  // helper: students not already in active session
  const availableStudentsForActive = () => {
    if (!activeSession) return [];
    const existing = new Set((activeSession.students || []).map((s) => s._id));
    return allStudents.filter((st) => !existing.has(st._id));
  };

  const maxEndTime = form.startTime
    ? addHoursToLocalDateTime(form.startTime, 3)
    : undefined;

  return (
    <div className="space-y-6">
      <CircularsPanel />

      {/* Create session */}
      <section className="bg-slate-50 border border-slate-200 rounded-xl p-4">
        <h3 className="text-sm font-semibold text-slate-800 mb-3">
          Create New Lab Session
        </h3>
        <form
          onSubmit={handleCreate}
          className="grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-700">
              Title*
            </label>
            <input
              type="text"
              name="title"
              value={form.title}
              onChange={handleFormChange}
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
          <div className="space-y-1 md:col-span-1">
            <label className="text-xs font-medium text-slate-700">
              Description
            </label>
            <textarea
              name="description"
              value={form.description}
              onChange={handleFormChange}
              rows={2}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 resize-none"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-700">
              Start Time
            </label>
            <input
              type="datetime-local"
              name="startTime"
              value={form.startTime}
              onChange={handleFormChange}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-700">
              End Time
            </label>
            <input
              type="datetime-local"
              name="endTime"
              value={form.endTime}
              onChange={handleFormChange}
              min={form.startTime || undefined}
              max={maxEndTime}
              required={!!form.startTime}
              disabled={!form.startTime}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
            />
          </div>

          {error && (
            <div className="md:col-span-2 text-sm text-red-600 bg-red-50 px-3 py-2 rounded-lg border border-red-100">
              {error}
            </div>
          )}

          <div className="md:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-medium px-4 py-2"
            >
              {creating ? 'Creating…' : 'Create Session'}
            </button>
          </div>
        </form>
      </section>

      {/* Sessions + help queue */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Sessions table */}
        <section className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4">
          <h4 className="text-sm font-semibold text-slate-800 mb-3">
            My Sessions (with Online Students)
          </h4>
          {loading ? (
            <p className="text-sm text-slate-500">Loading sessions…</p>
          ) : sessions.length === 0 ? (
            <p className="text-sm text-slate-500">No sessions yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-2 py-2 text-left text-slate-600 font-medium">
                      Title
                    </th>
                    <th className="px-2 py-2 text-left text-slate-600 font-medium">
                      Status
                    </th>
                    <th className="px-2 py-2 text-left text-slate-600 font-medium">
                      Start
                    </th>
                    <th className="px-2 py-2 text-left text-slate-600 font-medium">
                      End
                    </th>
                    <th className="px-2 py-2 text-center text-slate-600 font-medium">
                      Students
                    </th>
                    <th className="px-2 py-2 text-center text-slate-600 font-medium">
                      Online
                    </th>
                    <th className="px-2 py-2 text-center text-slate-600 font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((s) => {
                    const onlineList = presence[s._id] || [];
                    return (
                      <tr key={s._id} className="border-t border-slate-100">
                        <td className="px-2 py-1">{s.title}</td>
                        <td className="px-2 py-1 capitalize text-slate-700">
                          {s.status}
                        </td>
                        <td className="px-2 py-1 text-slate-500">
                          {s.startTime
                            ? new Date(s.startTime).toLocaleString()
                            : '-'}
                        </td>
                        <td className="px-2 py-1 text-slate-500">
                          {s.endTime
                            ? new Date(s.endTime).toLocaleString()
                            : '-'}
                        </td>
                        <td className="px-2 py-1 text-center">
                          {s.students?.length || 0}
                        </td>
                        <td className="px-2 py-1 text-center font-semibold text-emerald-600">
                          {onlineList.length}
                        </td>
                        <td className="px-2 py-1 text-center">
                          <button
                            onClick={() => handleDeleteSession(s)}
                            disabled={deletingSessionId === s._id}
                            className="rounded-md bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white px-2 py-1"
                          >
                            {deletingSessionId === s._id ? 'Deleting...' : 'Delete'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Help Queue */}
        <section className="bg-slate-50 border border-slate-200 rounded-xl p-4">
          <h4 className="text-sm font-semibold text-slate-800 mb-3">
            Help Queue (Pending)
          </h4>
          {helpRequests.length === 0 ? (
            <p className="text-xs text-slate-500">No help requests yet.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {helpRequests
                .sort((a, b) =>
                  a.priority === 'urgent' && b.priority !== 'urgent' ? -1 : 1
                )
                .map((h) => (
                  <li
                    key={h._id}
                    className={`rounded-lg border px-3 py-2 
                      ${
                        h.priority === 'urgent'
                          ? 'bg-red-50 border-red-200'
                          : 'bg-amber-50 border-amber-200'
                      }`}
                  >
                    <div className="flex justify-between">
                      <span className="font-semibold text-slate-800">
                        {h.session?.title || 'Session'}
                      </span>
                      <span
                        className={`text-[10px] font-semibold ${
                          h.priority === 'urgent' ? 'text-red-700' : 'text-amber-700'
                        }`}
                      >
                        {h.priority.toUpperCase()}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-600">
                      {h.student?.name || 'Student'} ·{' '}
                      {new Date(h.createdAt).toLocaleTimeString()}
                    </div>

                    <div className="text-[11px] text-slate-700 mt-1">
                      {h.message}
                    </div>
                  </li>
                ))}
            </ul>
          )}
        </section>
      </div>

      {/* Submissions */}
      <section className="bg-white border border-slate-200 rounded-xl p-4">
        <h4 className="text-sm font-semibold text-slate-800 mb-3">
          Assignment Submissions
        </h4>
        {!activeSession ? (
          <p className="text-xs text-slate-500">
            Select a session (below) to see submissions.
          </p>
        ) : assignmentSubmissions.length === 0 ? (
          <p className="text-xs text-slate-500">
            No submissions yet for this session.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-2 py-2 text-left">Student</th>
                  <th className="px-2 py-2 text-left">Email</th>
                  <th className="px-2 py-2 text-left">Submitted At</th>
                  <th className="px-2 py-2 text-left">File</th>
                </tr>
              </thead>
              <tbody>
                {assignmentSubmissions.map((sub) => (
                  <tr key={sub._id} className="border-t border-slate-100">
                    <td className="px-2 py-1">
                      {sub.student?.name || 'Student'}
                    </td>
                    <td className="px-2 py-1">
                      {sub.student?.email || '-'}
                    </td>
                    <td className="px-2 py-1 text-slate-500">
                      {new Date(sub.submittedAt).toLocaleString()}
                    </td>
                    <td className="px-2 py-1">
                      <button
                        type="button"
                        onClick={() => downloadProtectedFile(sub.fileUrl, sub.originalName || 'assignment-submission').catch((error) => alert(error.response?.data?.message || 'Download failed'))}
                        className="text-sky-600 hover:underline"
                      >
                        Download
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Online students & Attendance (new) */}
      <section className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-sm font-semibold text-slate-800">
            Online Students & Attendance
          </h4>

          {/* Add student button (opens modal) */}
          <div>
            <button
              onClick={() => {
                // refresh list before showing
                fetchAllStudents();
                setShowAddModal(true);
              }}
              disabled={!activeSessionId}
              className="inline-flex items-center rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs px-3 py-1"
            >
              + Add student
            </button>
          </div>
        </div>

        {/* Enrolled students */}
        <div className="mb-4">
          <div className="text-xs text-slate-600 mb-2">Enrolled students</div>
          {removeError && (
            <div className="mb-2 rounded-md border border-red-100 bg-red-50 px-3 py-2 text-xs text-red-700">
              {removeError}
            </div>
          )}
          {!activeSession?.students?.length ? (
            <div className="text-xs text-slate-500">No students enrolled</div>
          ) : (
            <ul className="space-y-2">
              {activeSession.students.map((student) => (
                <li key={student._id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 px-3 py-2">
                  <div>
                    <div className="text-sm font-medium">{student.name || 'Student'}</div>
                    <div className="text-xs text-slate-500">{student.email || student._id}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeStudentFromSession(activeSessionId, student._id)}
                    disabled={!!removingStudentId}
                    className="rounded-md bg-red-600 px-2 py-1 text-xs text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {removingStudentId === student._id ? 'Removing...' : 'Remove'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Online students */}
        <div className="mb-4">
          <div className="text-xs text-slate-600 mb-2">Currently online</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(() => {
              const onlineIds = presence[activeSessionId] || [];
              const studentMap = {};
              activeSession?.students?.forEach((st) => (studentMap[st._id] = st));
              if (onlineIds.length === 0) {
                return <div className="text-xs text-slate-500">No students online</div>;
              }
              return onlineIds.map((sid) => {
                const st = studentMap[sid];
                return (
                  <div key={sid} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                    <div>
                      <div className="text-sm font-medium">{st?.name || 'Student'}</div>
                      <div className="text-xs text-slate-500">{st?.email || sid}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => markAttendance(activeSessionId, sid, 'present')}
                        className="inline-flex items-center rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs px-2 py-1"
                      >
                        Mark Present
                      </button>
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>

        {/* Present list */}
        <div>
          <div className="text-xs text-slate-600 mb-2">Present list</div>
          {attendanceRecords.length === 0 ? (
            <div className="text-xs text-slate-500">No attendance records yet.</div>
          ) : (
            <div className="space-y-2">
              {attendanceRecords.map((r) => (
                <div key={r._id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-white px-3 py-2">
                  <div>
                    <div className="text-sm font-medium">{r.student?.name}</div>
                    <div className="text-xs text-slate-500">{r.student?.email}</div>
                    <div className="text-[11px] text-slate-400">Marked: {new Date(r.markedAt).toLocaleString()}</div>
                  </div>

                  <div className="flex items-center gap-2">
                    {r.status === 'present' ? (
                      <button
                        onClick={() => markAttendance(activeSessionId, r.student._id, 'absent')}
                        className="inline-flex items-center rounded-md bg-red-600 hover:bg-red-700 text-white text-xs px-2 py-1"
                      >
                        Mark Absent
                      </button>
                    ) : (
                      <button
                        onClick={() => markAttendance(activeSessionId, r.student._id, 'present')}
                        className="inline-flex items-center rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs px-2 py-1"
                      >
                        Mark Present
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Add-student modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
          onClick={() => {
            setShowAddModal(false);
            setSelectedStudentId('');
            setAddError('');
          }}
        >
          <div
            className="w-full max-w-md bg-white rounded-lg shadow-lg p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-semibold">Add student to lab</h4>
              <button
                onClick={() => {
                  setShowAddModal(false);
                  setSelectedStudentId('');
                  setAddError('');
                }}
                className="text-slate-500 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            {!activeSession ? (
              <div className="text-sm text-slate-500 mb-3">Select a session first.</div>
            ) : (
              <>
                <div className="text-xs text-slate-600 mb-2">
                  Session: <span className="font-medium">{activeSession.title}</span>
                </div>

                <label className="text-xs text-slate-700">Choose student</label>
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm mb-3"
                >
                  <option value="">-- pick student --</option>
                  {availableStudentsForActive().length === 0 ? (
                    <option value="" disabled>No available students</option>
                  ) : (
                    availableStudentsForActive().map((st) => (
                      <option key={st._id} value={st._id}>
                        {st.name} — {st.email}
                      </option>
                    ))
                  )}
                </select>

                {addError && <div className="text-sm text-red-600 mb-2">{addError}</div>}

                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => {
                      setShowAddModal(false);
                      setSelectedStudentId('');
                      setAddError('');
                    }}
                    className="rounded-md px-3 py-1 text-sm border border-slate-200"
                    disabled={addingStudent}
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => addStudentToSession(activeSessionId, selectedStudentId)}
                    disabled={!selectedStudentId || addingStudent}
                    className="rounded-md bg-sky-600 hover:bg-sky-700 text-white px-3 py-1 text-sm disabled:opacity-60"
                  >
                    {addingStudent ? 'Adding…' : 'Add Student'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Chat + Monitoring */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Chat */}
        <div className="space-y-3">
          <h4 className="text-sm font-semibold text-slate-800">
            Session Chat
          </h4>
          {sessions.length === 0 ? (
            <p className="text-xs text-slate-500">
              Create a session to start chatting.
            </p>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-600">
                  Select session:
                </label>
                <select
                  value={activeSessionId}
                  onChange={(e) => setActiveSessionId(e.target.value)}
                  className="rounded-lg border border-slate-300 text-xs px-2 py-1 bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  {sessions.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>

              {report && (
                <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  <span className="font-semibold">Engagement:</span>{' '}
                  Students: {report.totalStudents} · Submissions:{' '}
                  {report.submissions} · Help Requests:{' '}
                  {report.helpRequests} · Messages: {report.messages}
                </div>
              )}

              {activeSessionId && (
                <ChatPanel
                  socket={socket}
                  sessionId={activeSessionId}
                  currentUser={user}
                />
              )}
            </div>
          )}
        </div>

        {/* Live Monitoring */}
        <div>
          <h4 className="text-sm font-semibold text-slate-800 mb-3">
            Live Screen Monitoring
          </h4>
          {!activeSession ? (
            <p className="text-xs text-slate-500">
              Create or select a session to monitor screens.
            </p>
          ) : (
            <>
              <p className="text-[11px] text-slate-500 mb-2">
                Latest snapshots for session:{' '}
                <span className="font-medium">{activeSession.title}</span>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(() => {
                  const sessionScreens = screens[activeSession._id] || {};
                  const sessionAlerts = activityAlerts[activeSession._id] || {};
                  const studentMap = {};
                  activeSession.students?.forEach((st) => {
                    studentMap[st._id] = st;
                  });
                  const entries = Object.entries(sessionScreens);
                  if (entries.length === 0) {
                    return (
                      <p className="text-xs text-slate-500 col-span-full">
                        No active screen shares yet.
                      </p>
                    );
                  }
                  return entries.map(([studentId, info]) => {
                    const st = studentMap[studentId];
                    const imageUrl = info.imageUrl;
                    const isHidden = !!(sessionAlerts[studentId]?.hidden);

                    return (
                      <div
                        key={studentId}
                        onClick={() =>
                          setPreviewScreen({
                            studentName: st?.name || 'Student',
                            imagePath: imageUrl,
                            takenAt: info.takenAt
                          })
                        }
                        className={`rounded-lg p-2 cursor-zoom-in transition
                          ${isHidden
                            ? 'bg-red-50 border-red-300 ring-2 ring-red-300/50 animate-pulse'
                            : 'bg-slate-50 border border-slate-200 hover:border-sky-400 hover:shadow-sm'
                          }`}
                      >
                        <div className="flex items-start justify-between">
                          <div className="text-xs font-semibold text-slate-800 mb-1">
                            {st?.name || 'Student'}{' '}
                            <span className="text-[10px] text-slate-400">
                              ({studentId.slice(-4)})
                            </span>
                          </div>

                          {isHidden && (
                            <div className="text-[11px] font-semibold text-red-700 bg-red-100 px-2 py-0.5 rounded-md">
                              Switched tab
                            </div>
                          )}
                        </div>

                        <div className="w-full aspect-video bg-slate-200 rounded-md overflow-hidden mb-1">
                          <ProtectedImage
                            resourcePath={imageUrl}
                            alt="Private screen snapshot"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Last update:{' '}
                          {new Date(info.takenAt).toLocaleTimeString()}
                        </div>
                        <div className="text-[10px] text-sky-600 mt-0.5">
                          Click to enlarge
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Enlarged screen preview modal */}
      {previewScreen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/60"
          onClick={() => setPreviewScreen(null)}
        >
          <div
            className="w-[80vw] h-[80vh] max-w-5xl max-h-[90vh] bg-white rounded-2xl shadow-xl p-4 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {previewScreen.studentName}&apos;s Screen
                </h3>
                <p className="text-[11px] text-slate-500">
                  Last update:{' '}
                  {new Date(previewScreen.takenAt).toLocaleString()}
                </p>
              </div>
              <button
                onClick={() => setPreviewScreen(null)}
                className="inline-flex items-center justify-center rounded-full w-8 h-8 border border-slate-300 text-slate-600 hover:bg-slate-100 text-sm font-semibold"
              >
                ✕
              </button>
            </div>

            {/* Image area */}
            <div className="flex-1 flex items-center justify-center bg-slate-900 rounded-xl overflow-hidden">
              <ProtectedImage
                resourcePath={previewScreen.imagePath}
                alt="Private screen preview"
                className="max-w-full max-h-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default InstructorDashboard;
