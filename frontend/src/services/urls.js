const isLoopbackUrl = (value) => /^(https?|wss?):\/\/(localhost|127\.0\.0\.1)(:\d+)?(?:\/|$)/i.test(String(value || ''));

export function getApiBaseUrl() {
  const fromEnv = import.meta.env.VITE_API_URL;
  if (fromEnv && !(import.meta.env.PROD && isLoopbackUrl(fromEnv))) {
    return String(fromEnv).replace(/\/$/, '');
  }
  return import.meta.env.DEV ? 'http://localhost:5000/api' : '/api';
}

export function getServerOrigin() {
  // Route local image requests through Vite so the browser never crosses ports.
  if (import.meta.env.DEV && typeof window !== 'undefined') return window.location.origin;
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) return '';
  try {
    const url = new URL(baseUrl, typeof window !== 'undefined' ? window.location.origin : undefined);
    url.pathname = url.pathname.replace(/\/api\/?$/, '').replace(/\/$/, '');
    url.search = '';
    url.hash = '';
    return url.origin + url.pathname;
  } catch {
    return String(baseUrl).replace(/\/api\/?$/, '').replace(/\/$/, '');
  }
}

export function getSocketUrl() {
  const fromEnv = import.meta.env.VITE_SOCKET_URL;
  if (fromEnv && !(import.meta.env.PROD && isLoopbackUrl(fromEnv))) return fromEnv;
  if (import.meta.env.DEV) return 'http://localhost:5000';
  if (typeof window !== 'undefined') return window.location.origin;
  return getServerOrigin();
}
