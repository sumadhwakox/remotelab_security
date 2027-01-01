import { useEffect, useState } from 'react';
import api from '../api';

export default function ProtectedImage({ resourcePath, alt = 'Private image', className = '' }) {
  const [objectUrl, setObjectUrl] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl = '';
    if (!resourcePath) return undefined;
    api.get(resourcePath, { responseType: 'blob' })
      .then((response) => {
        createdUrl = URL.createObjectURL(response.data);
        if (active) setObjectUrl(createdUrl);
      })
      .catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [resourcePath]);

  if (failed) return <div className={`grid place-items-center bg-slate-200 text-xs text-slate-500 ${className}`}>Image unavailable</div>;
  if (!objectUrl) return <div className={`grid place-items-center bg-slate-200 text-xs text-slate-500 ${className}`}>Loading private image…</div>;
  return <img src={objectUrl} alt={alt} className={className} />;
}
