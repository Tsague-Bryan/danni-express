import { useEffect, useRef } from 'react';

export function useOutsideClick(isOpen, onOutside) {
  const ref = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handlePointerDown = (event) => {
      if (ref.current && !ref.current.contains(event.target)) onOutside?.();
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onOutside?.();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onOutside]);

  return ref;
}

export default useOutsideClick;
