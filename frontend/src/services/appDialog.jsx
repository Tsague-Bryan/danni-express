import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Info, Package, X } from 'lucide-react';

let dialogHandler = null;

export function registerAppDialogHandler(handler) {
  dialogHandler = handler;
}

export function appAlert(message, options = {}) {
  return dialogHandler?.({ type: 'alert', message: String(message ?? ''), ...options }) ?? Promise.resolve();
}

export function appConfirm(message, options = {}) {
  return dialogHandler?.({ type: 'confirm', message: String(message ?? ''), ...options }) ?? Promise.resolve(false);
}

export function appPrompt(message, defaultValue = '', options = {}) {
  return dialogHandler?.({ type: 'prompt', message: String(message ?? ''), defaultValue, ...options }) ?? Promise.resolve(null);
}

export function AppDialogHost({ children }) {
  const [queue, setQueue] = useState([]);
  const [inputValue, setInputValue] = useState('');
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const current = queue[0];

  useEffect(() => {
    const request = (dialog) => new Promise((resolve) => {
      setQueue((items) => [...items, { ...dialog, resolve, id: `${Date.now()}-${Math.random()}` }]);
    });
    registerAppDialogHandler(request);
    const originalAlert = window.alert;
    window.alert = (message) => { request({ type: 'alert', message: String(message ?? '') }); };
    return () => {
      registerAppDialogHandler(null);
      window.alert = originalAlert;
      queueRef.current.forEach((dialog) => dialog.resolve(dialog.type === 'confirm' ? false : null));
    };
  }, []);

  useEffect(() => {
    setInputValue(current?.type === 'prompt' ? String(current.defaultValue ?? '') : '');
  }, [current?.id]);

  const finish = (value) => {
    if (!current) return;
    current.resolve(value);
    setQueue((items) => items.slice(1));
  };

  return <>
    {children}
    {current && createPortal(
      <div className="app-dialog-backdrop" role="presentation">
        <section className="app-dialog-card" role="dialog" aria-modal="true" aria-labelledby="app-dialog-title">
          <button className="app-dialog-close" type="button" aria-label="Fermer" onClick={() => finish(current.type === 'confirm' ? false : null)}><X size={18} /></button>
          <div className={`app-dialog-icon app-dialog-icon-${current.type}`}>
            {current.type === 'confirm' ? <AlertCircle size={22} /> : current.type === 'prompt' ? <Package size={22} /> : <Info size={22} />}
          </div>
          <h2 id="app-dialog-title">{current.title || (current.type === 'confirm' ? 'Confirmer l’action' : current.type === 'prompt' ? 'Saisir une information' : 'Danni Express')}</h2>
          <p className="app-dialog-message">{current.message}</p>
          {current.type === 'prompt' && <input autoFocus className="app-dialog-input" value={inputValue} onChange={(event) => setInputValue(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') finish(inputValue); if (event.key === 'Escape') finish(null); }} />}
          <div className="app-dialog-actions">
            {current.type !== 'alert' && <button type="button" className="app-dialog-button app-dialog-button-secondary" onClick={() => finish(current.type === 'confirm' ? false : null)}>Annuler</button>}
            <button type="button" className="app-dialog-button app-dialog-button-primary" onClick={() => finish(current.type === 'confirm' ? true : current.type === 'prompt' ? inputValue : undefined)}>
              {current.type === 'confirm' ? 'Confirmer' : current.type === 'prompt' ? 'Continuer' : <><CheckCircle2 size={16} /> Compris</>}
            </button>
          </div>
        </section>
      </div>,
      document.body
    )}
  </>;
}
