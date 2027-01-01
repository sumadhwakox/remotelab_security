import { useEffect, useState } from 'react';
import api from '../api';

function CircularsPanel({ refreshKey = 0 }) {
  const [circulars, setCirculars] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let isMounted = true;
    const fetchCirculars = async () => {
      try {
        const response = await api.get('/circulars', {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (isMounted) {
          setCirculars(response.data);
          setError('');
        }
      } catch (err) {
        console.error('Fetch circulars error', err);
        if (isMounted) {
          setError(err.response?.data?.message || 'Failed to load circulars');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchCirculars();
    const refreshInterval = setInterval(fetchCirculars, 15000);

    return () => {
      isMounted = false;
      clearInterval(refreshInterval);
    };
  }, [refreshKey]);

  return (
    <section className="rounded-xl border border-sky-200 bg-white p-4">
      <h4 className="mb-3 text-sm font-semibold text-slate-800">Circulars</h4>
      {error ? (
        <p className="text-sm text-red-600">{error}</p>
      ) : loading ? (
        <p className="text-sm text-slate-500">Loading circulars...</p>
      ) : circulars.length === 0 ? (
        <p className="text-sm text-slate-500">No circulars yet.</p>
      ) : (
        <ul className="space-y-3">
          {circulars.map((circular) => (
            <li key={circular._id} className="rounded-lg bg-sky-50 p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h5 className="text-sm font-semibold text-slate-900">{circular.title}</h5>
                <time className="text-xs text-slate-500">
                  {new Date(circular.createdAt).toLocaleString()}
                </time>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{circular.content}</p>
              {circular.createdBy?.name && (
                <p className="mt-2 text-xs text-slate-500">From {circular.createdBy.name}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default CircularsPanel;
