import React from 'react';
import { AlertTriangle, CheckCircle, ShieldAlert } from 'lucide-react';
import api from '../services/api';

export function PartnerAlertModal({ alertItem, onResolved }) {
  if (!alertItem) return null;

  const handleValidate = async () => {
    try {
      await api.put(`/partenaire/notifications/${alertItem.id}/valider-alerte`);
      onResolved(alertItem.id);
    } catch (err) {
      console.error('Erreur validation alerte:', err);
      // Fallback si l'endpoint spécifique a un souci
      try {
        await api.put(`/partenaire/notifications/${alertItem.id}/lire`);
        onResolved(alertItem.id);
      } catch (e) {
        alert("Impossible de valider l'alerte pour l'instant.");
      }
    }
  };

  return (
    <div className="partner-blocking-overlay" style={{
      position: 'fixed',
      inset: 0,
      backgroundColor: 'rgba(15, 23, 42, 0.85)',
      backdropFilter: 'blur(6px)',
      zIndex: 9999,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '1rem',
    }}>
      <div style={{
        background: '#ffffff',
        borderRadius: '16px',
        maxWidth: '520px',
        width: '100%',
        padding: '2rem',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
        border: '2px solid #ef4444',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.25rem' }}>
          <div style={{
            width: '52px',
            height: '52px',
            borderRadius: '50%',
            backgroundColor: '#fee2e2',
            color: '#dc2626',
            display: 'grid',
            placeItems: 'center',
            flexShrink: 0,
          }}>
            <ShieldAlert size={28} />
          </div>
          <div>
            <span style={{ fontSize: '11px', fontWeight: '800', color: '#dc2626', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
              Message d’alerte prioritaire
            </span>
            <h2 style={{ fontSize: '1.25rem', fontWeight: '800', color: '#1e293b', margin: '4px 0 0 0' }}>
              {alertItem.titre || 'Alerte opérationnelle Danni Express'}
            </h2>
          </div>
        </div>

        <div style={{
          backgroundColor: '#f8fafc',
          borderRadius: '12px',
          padding: '1rem 1.25rem',
          border: '1px solid #e2e8f0',
          marginBottom: '1.5rem',
          color: '#334155',
          fontSize: '14px',
          lineHeight: '1.6',
        }}>
          {alertItem.message}
          {alertItem.created_at && (
            <div style={{ marginTop: '0.75rem', fontSize: '11px', color: '#94a3b8' }}>
              Reçu le {new Date(alertItem.created_at).toLocaleString('fr-FR')}
            </div>
          )}
        </div>

        <p style={{ fontSize: '12px', color: '#64748b', margin: '0 0 1.5rem 0' }}>
          Conformément au protocole de sécurité, vous devez obligatoirement valider la prise de connaissance de cette alerte avant de pouvoir effectuer toute opération dans votre espace partenaire.
        </p>

        <button
          onClick={handleValidate}
          style={{
            width: '100%',
            padding: '12px 20px',
            backgroundColor: '#ed174d',
            color: '#ffffff',
            border: 'none',
            borderRadius: '10px',
            fontSize: '14px',
            fontWeight: '700',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            transition: 'background-color 0.2s',
          }}
          onMouseOver={(e) => (e.currentTarget.style.backgroundColor = '#d01242')}
          onMouseOut={(e) => (e.currentTarget.style.backgroundColor = '#ed174d')}
        >
          <CheckCircle size={18} />
          J’ai pris connaissance et je valide la lecture
        </button>
      </div>
    </div>
  );
}
