import { useEffect, useState, useRef } from 'react';
import api from '../api';
import ChatPanel from '../components/ChatPanel';
import CircularsPanel from '../components/CircularsPanel';

function StudentDashboard({ user, socket }) {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeSessionId, setActiveSessionId] = useState('');
  const [isSharing, setIsSharing] = useState(false);
  const [shareError, setShareError] = useState('');
  const [assignmentFiles, setAssignmentFiles] = useState({}); // { sessionId: File }
  const [submitStatus, setSubmitStatus] = useState({}); // { sessionId: string }

  // attendance (student view)
  const [myAttendance, setMyAttendance] = useState(null);

  const token = ''; // access token is supplied by the shared API client from memory

  const screenStreamRef = useRef(null);
  const captureIntervalRef = useRef(null);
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

  const fetchMyAttendance = async (sessionId) => {
    if (!sessionId) {
      setMyAttendance(null);
      return;
    }
    try {
      const res = await api.get(`/attendance/${sessionId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      // for students, API returns attendance object or null
      setMyAttendance(res.data.attendance || null);
    } catch (err) {
      console.error('fetchMyAttendance error', err);
      setMyAttendance(null);
    }
  };

  const startScreenShare = async () => {
    setShareError('');
    if (!socket) {
      setShareError('Real-time connection not ready.');
      return;
    }
    if (!activeSessionId) {
      setShareError('Select a session to share.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true
      });

      screenStreamRef.current = stream;

      const video = document.createElement('video');
      video.srcObject = stream;
      video.play();

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');

      // capture every 5 seconds
      captureIntervalRef.current = setInterval(() => {
        if (!socket || video.readyState < 2) return; // not enough data

        canvas.width = video.videoWidth || 1280;
        canvas.height = video.videoHeight || 720;

        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.5);

        socket.emit('screen:snapshot', {
          sessionId: activeSessionId,
          imageData: dataUrl
        });
      }, 5000);

      // if user stops sharing from browser UI
      const tracks = stream.getVideoTracks();
      if (tracks[0]) {
        tracks[0].addEventListener('ended', () => {
          stopScreenShare(true);
        });
      }

      setIsSharing(true);
    } catch (err) {
      console.error('startScreenShare error', err);
      setShareError('Screen share permission denied or failed.');
    }
  };
  // inside StudentDashboard component (after joining rooms / socket useEffects)
  useEffect(() => {
    if (!socket) return;

    const sendVisibility = (hidden) => {
      if (!activeSessionId) return;
      socket.emit('student:visibility', {
        sessionId: activeSessionId,
        studentId: user.id || user._id,
        hidden,
        at: new Date().toISOString()
      });
    };

    const onVisibilityChange = () => {
      sendVisibility(document.hidden === true);
    };

    const onBlur = () => sendVisibility(true);
    const onFocus = () => sendVisibility(false);

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);

    // When sharing stops we can also notify (optional)
    // (If you want, call sendVisibility(false) on stopScreenShare)

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    };
  }, [socket, activeSessionId, user.id, user._id]);

  const stopScreenShare = (fromSystem = false) => {
    const stream = screenStreamRef.current;
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }

    if (captureIntervalRef.current) {
      clearInterval(captureIntervalRef.current);
      captureIntervalRef.current = null;
    }

    setIsSharing(false);

    if (!fromSystem) {
      // later you can notify instructor if needed
    }
  };

  useEffect(() => {
    fetchSessions();
  }, []);

  useEffect(() => {
    return () => {
      // cleanup on unmount
      stopScreenShare(true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // join rooms
  useEffect(() => {
    if (!socket) return;
    sessions.forEach((s) => {
      socket.emit('session:join', { sessionId: s._id });
    });
  }, [socket, sessions]);

  // listen for attendance updates realtime
  useEffect(() => {
    if (!socket) return;

    const handleAttendanceUpdated = ({ sessionId }) => {
      if (sessionId === activeSessionId) {
        fetchMyAttendance(sessionId);
      }
    };

    socket.on('attendance:updated', handleAttendanceUpdated);

    return () => {
      socket.off('attendance:updated', handleAttendanceUpdated);
    };
  }, [socket, activeSessionId]);

  // whenever active session changes, fetch student attendance
  useEffect(() => {
    if (!activeSessionId) return;
    fetchMyAttendance(activeSessionId);
  }, [activeSessionId]);

  const requestHelp = (sessionId, priority = 'normal') => {
    if (!socket) {
      alert('Real-time connection not ready');
      return;
    }
    const message =
      priority === 'urgent'
        ? 'Emergency help needed'
        : 'I need help with this lab task';

    socket.emit('help:new', { sessionId, message, priority });
    alert(
      priority === 'urgent'
        ? 'Emergency help sent to instructor'
        : 'Help request sent to instructor'
    );
  };

  const handleFileChange = (sessionId, file) => {
    setAssignmentFiles((prev) => ({
      ...prev,
      [sessionId]: file
    }));
    setSubmitStatus((prev) => ({
      ...prev,
      [sessionId]: ''
    }));
  };

  const submitAssignment = async (sessionId) => {
    const file = assignmentFiles[sessionId];
    if (!file) {
      setSubmitStatus((prev) => ({
        ...prev,
        [sessionId]: 'Please choose a file first.'
      }));
      return;
    }

    try {
      const formData = new FormData();
      formData.append('file', file);

      await api.post(`/assignments/${sessionId}/submit`, formData, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      setSubmitStatus((prev) => ({
        ...prev,
        [sessionId]: 'Submitted successfully ✅'
      }));
    } catch (err) {
      console.error('Submit assignment error', err);
      setSubmitStatus((prev) => ({
        ...prev,
        [sessionId]:
          err.response?.data?.message || 'Submission failed. Try again.'
      }));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-slate-900">
          Student Dashboard
        </h3>
        <p className="text-sm text-slate-600">
          Hi {user.name}, these are your lab sessions.
        </p>
      </div>

      {error && (
        <div className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
          {error}
        </div>
      )}

      <CircularsPanel />

      {loading ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : sessions.length === 0 ? (
        <p className="text-sm text-slate-500">
          No sessions assigned to you yet.
        </p>
      ) : (
        <>
          {/* Sessions table */}
          <section className="bg-white border border-slate-200 rounded-xl p-4">
            <h4 className="text-sm font-semibold text-slate-800 mb-3">
              My Lab Sessions
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-2 py-2 text-left">Title</th>
                    <th className="px-2 py-2 text-left">Instructor</th>
                    <th className="px-2 py-2 text-left">Status</th>
                    <th className="px-2 py-2 text-left">Start</th>
                    <th className="px-2 py-2 text-left">End</th>
                    <th className="px-2 py-2 text-left">Help</th>
                    <th className="px-2 py-2 text-left">Assignment</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((s) => (
                    <tr
                      key={s._id}
                      className="border-t border-slate-100 align-top"
                    >
                      <td className="px-2 py-2">{s.title}</td>
                      <td className="px-2 py-2">
                        {s.instructor?.name || '-'}
                      </td>
                      <td className="px-2 py-2 capitalize">{s.status}</td>
                      <td className="px-2 py-2 text-slate-500">
                        {s.startTime
                          ? new Date(s.startTime).toLocaleString()
                          : '-'}
                      </td>
                      <td className="px-2 py-2 text-slate-500">
                        {s.endTime
                          ? new Date(s.endTime).toLocaleString()
                          : '-'}
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex flex-col sm:flex-row gap-1">
                          <button
                            onClick={() => requestHelp(s._id, 'normal')}
                            className="inline-flex items-center justify-center rounded-md bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-medium px-2 py-1"
                          >
                            Request Help
                          </button>
                          <button
                            onClick={() => requestHelp(s._id, 'urgent')}
                            className="inline-flex items-center justify-center rounded-md bg-red-600 hover:bg-red-700 text-white text-[11px] font-medium px-2 py-1"
                          >
                            Emergency
                          </button>
                        </div>
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex flex-col gap-1">
                          <input
                            type="file"
                            onChange={(e) =>
                              handleFileChange(
                                s._id,
                                e.target.files?.[0] || null
                              )
                            }
                            className="block w-full text-[11px] text-slate-600 file:mr-2 file:rounded-md file:border-0 file:bg-slate-100 file:px-2 file:py-1 file:text-[11px] file:font-medium hover:file:bg-slate-200"
                          />
                          <button
                            onClick={() => submitAssignment(s._id)}
                            className="inline-flex items-center justify-center rounded-md bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-medium px-2 py-1"
                          >
                            Submit
                          </button>
                          {submitStatus[s._id] && (
                            <div className="text-[11px] text-slate-500">
                              {submitStatus[s._id]}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Chat */}
          <section className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <h4 className="text-sm font-semibold text-slate-800">
              Session Chat
            </h4>
            <div className="max-w-xl space-y-2">
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-600">
                  Select session for chat:
                </label>
                <select
                  value={activeSessionId}
                  onChange={(e) => setActiveSessionId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white text-xs px-2 py-1 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  {sessions.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>

              {activeSessionId && (
                <ChatPanel
                  socket={socket}
                  sessionId={activeSessionId}
                  currentUser={user}
                />
              )}
            </div>
          </section>

          {/* Screen sharing */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <h4 className="text-sm font-semibold text-slate-800">
              Screen Sharing
            </h4>
            <p className="text-xs text-slate-500">
              Share your screen for the selected session so the instructor can
              monitor your progress.
            </p>
            {shareError && (
              <div className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                {shareError}
              </div>
            )}
            <button
              onClick={isSharing ? () => stopScreenShare(false) : startScreenShare}
              className={`inline-flex items-center rounded-lg text-xs font-medium px-3 py-1.5 ${isSharing
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
            >
              {isSharing ? 'Stop Screen Sharing' : 'Start Screen Sharing'}
            </button>
            <div className="text-[11px] text-slate-500 mt-1">
              Status:{' '}
              <span className="font-semibold">
                {isSharing ? 'Sharing in progress' : 'Not sharing'}
              </span>
              {isSharing && activeSession && (
                <> (Session: {activeSession.title})</>
              )}
            </div>
          </section>

          {/* Attendance status (student view) */}
          <section className="bg-white border border-slate-200 rounded-xl p-4">
            <h4 className="text-sm font-semibold text-slate-800 mb-2">
              Attendance
            </h4>

            {myAttendance ? (
              <div className="text-sm">
                Status:{' '}
                <span className={myAttendance.status === 'present' ? 'text-emerald-600 font-semibold' : 'text-rose-600 font-semibold'}>
                  {myAttendance.status.toUpperCase()}
                </span>
                <div className="text-xs text-slate-500 mt-1">Marked at: {new Date(myAttendance.markedAt).toLocaleString()}</div>
              </div>
            ) : (
              <div className="text-sm text-slate-500">You have not been marked yet for this session.</div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default StudentDashboard;
