import React from 'react';
import { Volume2, VolumeX } from 'lucide-react';

export function NotificationSoundButton({ enabled, onToggle, compact = false }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      title={enabled ? 'Désactiver le son des notifications' : 'Activer le son des notifications'}
      aria-label={enabled ? 'Désactiver le son des notifications' : 'Activer le son des notifications'}
      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, border: '1px solid #cbd5e1', background: enabled ? '#ecfdf5' : '#fff', color: enabled ? '#047857' : '#475569', padding: compact ? '7px' : '7px 10px', borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap' }}
    >
      {enabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
      {!compact && (enabled ? 'Son activé' : 'Activer le son')}
    </button>
  );
}
