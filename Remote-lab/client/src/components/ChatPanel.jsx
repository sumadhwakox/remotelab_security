import { useEffect, useState, useRef } from 'react';

import api from '../api';

function ChatPanel({ socket, sessionId, currentUser }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [typingInfo, setTypingInfo] = useState('');

  const messagesEndRef = useRef(null);
const scrollContainerRef = useRef(null);


  const token = ''; // access token is supplied by the shared API client from memory

  useEffect(() => {
    const fetchMessages = async () => {
      if (!sessionId) return;
      setLoading(true);
      try {
        const res = await api.get(`/messages/${sessionId}?limit=50`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        setMessages(res.data);
      } catch (err) {
        console.error('Failed to load messages', err);
      } finally {
        setLoading(false);
      }
    };

    fetchMessages();
  }, [sessionId]);

  useEffect(() => {
  if (!scrollContainerRef.current) return;

  scrollContainerRef.current.scrollTop =
    scrollContainerRef.current.scrollHeight;
}, [messages]);


  useEffect(() => {
    if (!socket) return;

    const handleNew = (msg) => {
      // msg.session can be:
      // - string id (from REST)
      // - populated object { _id: "..." } (from socket)
      const msgSessionId =
        typeof msg.session === 'string'
          ? msg.session
          : msg.session?._id || msg.session?.id || null;

      if (!msgSessionId || msgSessionId !== sessionId) return;

      setMessages((prev) => [...prev, msg]);
    };

    const handleTyping = (data) => {
      if (data.sessionId !== sessionId) return;
      if (
        data.fromUserId === currentUser.id ||
        data.fromUserId === currentUser._id
      )
        return;

      setTypingInfo('Someone is typing…');
      setTimeout(() => setTypingInfo(''), 1500);
    };

    socket.on('chat:new', handleNew);
    socket.on('chat:typing', handleTyping);

    return () => {
      socket.off('chat:new', handleNew);
      socket.off('chat:typing', handleTyping);
    };
  }, [socket, sessionId, currentUser.id, currentUser._id]);

  const sendMessage = () => {
    const trimmed = input.trim();
    if (!trimmed || !socket || !sessionId) return;

    socket.emit('chat:message', {
      sessionId,
      content: trimmed
    });

    setInput('');
  };

  const handleKeyDown = (e) => {
    if (!socket) return;

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    } else {
      socket.emit('chat:typing', { sessionId });
    }
  };

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/60 p-3 h-80">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold text-slate-700">
          Session Chat
        </span>
      </div>

<div
  ref={scrollContainerRef}
  className="flex-1 overflow-y-auto rounded-lg border border-slate-200 bg-white px-3 py-2 mb-2 space-y-1 text-xs"
>
        {loading ? (
          <p className="text-slate-400">Loading chat…</p>
        ) : messages.length === 0 ? (
          <p className="text-slate-400">No messages yet. Say hi 👋</p>
        ) : (
          messages.map((m) => {
            const fromMe =
              m.from?._id === currentUser.id || m.from === currentUser.id;
            return (
              <div
                key={m._id}
                className={`flex flex-col ${fromMe ? 'items-end' : 'items-start'
                  }`}
              >
                <div
                  className={`inline-block rounded-2xl px-3 py-1 ${fromMe
                    ? 'bg-sky-100 text-sky-900'
                    : 'bg-slate-100 text-slate-900'
                    }`}
                >
                  {!fromMe && (
                    <span className="font-semibold mr-1">
                      {m.from?.name || 'User'}:
                    </span>
                  )}
                  <span>{m.content}</span>
                </div>
                <span className="text-[10px] text-slate-400 mt-0.5">
                  {new Date(m.createdAt).toLocaleTimeString()}
                </span>
              </div>
            );
          })
        )}
      </div>

      {typingInfo && (
        <div className="text-[11px] text-slate-500 mb-1">{typingInfo}</div>
      )}

      <div className="flex gap-2">
        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Type a message and press Enter…"
          className="flex-1 resize-none rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
        />
        <button
          onClick={sendMessage}
          disabled={!input.trim()}
          className="self-end inline-flex items-center rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-medium px-3 py-1.5"
        >
          Send
        </button>
      </div>
    </div>
  );
}

export default ChatPanel;
