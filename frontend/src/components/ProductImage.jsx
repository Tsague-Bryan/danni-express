import React, { useState } from 'react';
import { getServerOrigin } from '../services/urls';

export function productImageUrl(path) {
  if (!path) return '';
  let value = Array.isArray(path) ? path[0] : String(path).trim();
  if (typeof value !== 'string') return '';
  for (let i = 0; i < 2 && value.startsWith('"'); i += 1) {
    try {
      const parsed = JSON.parse(value);
      value = Array.isArray(parsed) ? String(parsed[0] || '') : String(parsed || '');
    } catch (_) {
      value = value.replace(/^"+|"+$/g, '');
    }
  }
  if (/^(data:|blob:)/i.test(value)) return value;
  if (/^https?:/i.test(value)) {
    try {
      const parsed = new URL(value);
      // Historical rows may contain localhost URLs that point at a different
      // port on the current device. Keep the path but serve it through this app.
      if (/^(localhost|127\.0\.0\.1)$/i.test(parsed.hostname) && /\/(?:api\/)?uploads\//i.test(parsed.pathname)) {
        value = parsed.pathname;
      } else return value;
    } catch (_) { return value; }
  }
  let normalized = value.replace(/^\/+/, '').replace(/^api\/uploads\//i, 'uploads/');
  if (!/^uploads\//i.test(normalized)) normalized = `uploads/${normalized}`;
  return `${getServerOrigin()}/${normalized}`;
}

export function ProductImage({ src, alt = 'Photo du produit', fallback = null, onClick, ...props }) {
  const [failedUrl, setFailedUrl] = useState('');
  const url = productImageUrl(src);
  if (!url || failedUrl === url) return fallback;
  return (
    <img
      src={url}
      crossOrigin="anonymous"
      alt={alt}
      onClick={onClick ? () => onClick(url) : undefined}
      onError={() => setFailedUrl(url)}
      {...props}
      style={onClick ? { ...props.style, cursor: 'zoom-in' } : props.style}
    />
  );
}
