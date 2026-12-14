import React, { useEffect, useState } from 'react';

export function ImageUploadField({ id, label = 'Photo du colis', file, onChange, required = false }) {
  const [preview, setPreview] = useState('');

  useEffect(() => {
    if (!file) {
      setPreview('');
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <div style={{ marginBottom: 16 }}>
      <label htmlFor={id} style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#334155', marginBottom: 6 }}>{label}{required ? ' *' : ''}</label>
      <label htmlFor={id} style={{ minHeight: 92, border: '2px dashed #cbd5e1', borderRadius: 10, padding: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, cursor: 'pointer', background: '#f8fafc' }}>
        {preview && <img src={preview} alt="Aperçu du colis" style={{ width: 76, height: 64, objectFit: 'cover', borderRadius: 8 }} />}
        <span style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <b style={{ fontSize: 12, color: '#0284c7' }}>{file?.name || 'Choisir une image'}</b>
          <small style={{ fontSize: 10, color: '#94a3b8' }}>PNG ou JPG · 5 Mo maximum</small>
        </span>
      </label>
      <input id={id} type="file" accept="image/png,image/jpeg,image/jpg" required={required} onChange={(event) => onChange(event.target.files?.[0] || null)} style={{ display: 'none' }} />
    </div>
  );
}
