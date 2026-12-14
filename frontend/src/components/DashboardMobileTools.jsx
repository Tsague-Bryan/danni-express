import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, MessageCircle } from 'lucide-react';

export function DashboardMobileTools({ items = [], showSupport = true }) {
  const message = encodeURIComponent('Bonjour, j’ai besoin d’assistance concernant Danni Express.');
  const storageKey = useMemo(() => `danni-mobile-nav-${items.map(({ label }) => label).join('-')}`, [items]);
  const activeLabel = items.find((item) => item.active)?.label || '';
  const history = useRef([]);
  const previousActive = useRef(activeLabel);
  const [canGoBack, setCanGoBack] = useState(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || '[]');
      history.current = Array.isArray(saved) ? saved : [];
      setCanGoBack(history.current.length > 0);
    } catch (_) { history.current = []; }
    previousActive.current = activeLabel;
  }, [storageKey]);

  useEffect(() => {
    if (!activeLabel || activeLabel === previousActive.current) return;
    if (previousActive.current) history.current = [...history.current, previousActive.current].slice(-20);
    previousActive.current = activeLabel;
    try { sessionStorage.setItem(storageKey, JSON.stringify(history.current)); } catch (_) {}
    setCanGoBack(history.current.length > 0);
  }, [activeLabel, storageKey]);

  const goBack = () => {
    const prior = history.current.pop();
    if (!prior) return;
    try { sessionStorage.setItem(storageKey, JSON.stringify(history.current)); } catch (_) {}
    previousActive.current = prior;
    setCanGoBack(history.current.length > 0);
    items.find((item) => item.label === prior)?.onClick?.();
  };

  return (
    <>
      {showSupport && (
        <a className="dashboard-whatsapp-support" href={`https://wa.me/237693542013?text=${message}`} target="_blank" rel="noreferrer" aria-label="Contacter l’assistance sur WhatsApp">
          <MessageCircle size={19} /><span>Assistance WhatsApp</span>
        </a>
      )}
      <nav className="dashboard-mobile-shortcuts" aria-label="Raccourcis du menu">
        {canGoBack && <button type="button" className="dashboard-mobile-back" onClick={goBack} aria-label="Revenir à l’écran précédent"><ArrowLeft size={19} /><span>Retour</span></button>}
        {items.map(({ icon: Icon, label, onClick, active = false }) => (
          <button type="button" key={label} className={active ? 'active' : ''} onClick={onClick}>
            <Icon size={19} /><span>{label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}
