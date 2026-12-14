import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';

export function useNotificationSound(socket, events = []) {
  const { user } = useAuth();
  const soundStorageKey = `danni-notification-sound-${user?.id || 'guest'}`;
  const contextRef = useRef(null);
  const [enabled, setEnabled] = useState(() => {
    return localStorage.getItem(`danni-notification-sound-${user?.id || 'guest'}`) === 'true';
  });
  const enabledRef = useRef(enabled);

  useEffect(() => {
    setEnabled(localStorage.getItem(soundStorageKey) === 'true');
  }, [soundStorageKey]);

  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  // Initialisation et reprise automatique de l'audio si activé
  useEffect(() => {
    if (!enabled) return;

    const initAudio = () => {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      try {
        if (!contextRef.current) {
          contextRef.current = new AudioContextClass();
        }
        if (contextRef.current.state === 'suspended') {
          contextRef.current.resume().catch(() => {});
        }
      } catch (err) {
        console.warn('AudioContext init error:', err);
      }
    };

    // Le navigateur exige une première interaction utilisateur pour autoriser la lecture
    window.addEventListener('click', initAudio, { once: true });
    window.addEventListener('touchstart', initAudio, { once: true });
    window.addEventListener('keydown', initAudio, { once: true });

    return () => {
      window.removeEventListener('click', initAudio);
      window.removeEventListener('touchstart', initAudio);
      window.removeEventListener('keydown', initAudio);
    };
  }, [enabled]);

  const play = useCallback(() => {
    if (!enabledRef.current) return;
    // Ne crée/reprend pas l'audio depuis un événement socket : le navigateur
    // bloque cette action tant que l'utilisateur n'a pas interagi avec la page.
    if (!contextRef.current || contextRef.current.state !== 'running') return;
    const context = contextRef.current;

    const now = context.currentTime;
    // Sonnerie courte, à trois notes harmonieuses (Sol - Do - Mi)
    [784, 1046, 1318].forEach((frequency, index) => {
      const start = now + index * 0.16;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.28, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.23);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.24);
    });
  }, []);

  const toggle = useCallback(async () => {
    const next = !enabledRef.current;
    enabledRef.current = next;
    setEnabled(next);
    localStorage.setItem(soundStorageKey, next ? 'true' : 'false');

    if (!next) return;

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    try {
      if (!contextRef.current) contextRef.current = new AudioContextClass();
      await contextRef.current.resume();
      play();
    } catch (error) {
      console.warn('Impossible d’activer le son des notifications:', error);
    }
  }, [play, soundStorageKey]);

  useEffect(() => {
    if (!socket) return undefined;
    const notify = () => play();
    events.forEach((event) => socket.on(event, notify));
    return () => events.forEach((event) => socket.off(event, notify));
  }, [socket, events, play]);

  return { enabled, toggle };
}

