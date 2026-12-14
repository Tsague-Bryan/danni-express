import { useState, useEffect, useRef } from 'react';

export function useChronometre(heureDebut, actif) {
  const [elapsed, setElapsed] = useState(0);
  const intervalRef = useRef(null);

  useEffect(() => {
    if (actif && heureDebut) {
      const start = new Date(heureDebut).getTime();
      setElapsed(Math.floor((Date.now() - start) / 1000));

      intervalRef.current = setInterval(() => {
        setElapsed(Math.floor((Date.now() - start) / 1000));
      }, 1000);
    } else {
      setElapsed(0);
    }

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [actif, heureDebut]);

  const format = (s) => {
    if (!s || s < 0) return '00:00:00';
    const h = String(Math.floor(s / 3600)).padStart(2, '0');
    const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const sec = String(s % 60).padStart(2, '0');
    return `${h}:${m}:${sec}`;
  };

  return format(elapsed);
}
