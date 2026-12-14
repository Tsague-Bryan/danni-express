import { useEffect, useState } from 'react';
import { getServerOrigin } from '../services/urls';
import api from '../services/api';

export function useAuthenticatedFileUrl(filePath) {
  const [url, setUrl] = useState('');

  useEffect(() => {
    if (!filePath) {
      setUrl('');
      return undefined;
    }

    const controller = new AbortController();
    let objectUrl = '';
    const normalized = filePath.startsWith('/') ? filePath : `/${filePath}`;
    if (/^https?:\/\//i.test(filePath)) {
      setUrl(filePath);
      return undefined;
    }
    if (!normalized.startsWith('/uploads/')) {
      setUrl('');
      return undefined;
    }
    const requestUrl = `${getServerOrigin()}${normalized}`;

    setUrl('');
    api.get(requestUrl, { responseType: 'blob', signal: controller.signal })
      .then((response) => response.data)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((error) => {
        if (error.name !== 'AbortError' && error.name !== 'CanceledError') console.error('Erreur de chargement du fichier protégé:', error);
      });

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [filePath]);

  return url;
}

export function AuthenticatedImage({ src, alt = '', ...props }) {
  const url = useAuthenticatedFileUrl(src);
  return <img src={url || undefined} alt={alt} {...props} />;
}

export function AuthenticatedFileLink({ href, children, ...props }) {
  const url = useAuthenticatedFileUrl(href);
  return (
    <a href={url || undefined} aria-disabled={!url} {...props}>
      {children}
    </a>
  );
}
