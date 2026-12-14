import React, { useState } from 'react';
import { WalletCards, X, ArrowUpRight, CheckCircle2 } from 'lucide-react';
import api from '../services/api';

export function PartnerWithdrawalModal({ isOpen, onClose, soldeDisponible = 0, onSuccess }) {
  const [montant, setMontant] = useState('');
  const [beneficiaryName, setBeneficiaryName] = useState('');
  const [phone, setPhone] = useState('');
  const [savedPhones, setSavedPhones] = useState(() => {
    try { return JSON.parse(localStorage.getItem('danni-withdrawal-phones') || '[]'); } catch (_) { return []; }
  });
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const val = parseFloat(montant);
    if (!val || val <= 0) {
      setError('Veuillez saisir un montant valide.');
      return;
    }
    if (val > soldeDisponible) {
      setError(`Le montant dépasse votre solde disponible (${soldeDisponible.toLocaleString('fr-FR')} FCFA).`);
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/partenaire/finances/retrait', {
        montant: val,
        beneficiaire: beneficiaryName.trim(),
        telephone_retrait: phone.trim(),
        motif: notes.trim() || undefined,
      });
      const nextPhones = [...new Set([phone.trim(), ...savedPhones].filter(Boolean))].slice(0, 8);
      localStorage.setItem('danni-withdrawal-phones', JSON.stringify(nextPhones));
      setSavedPhones(nextPhones);
      setSuccess(true);
      setTimeout(() => {
        onSuccess?.();
        onClose();
        setSuccess(false);
        setMontant('');
        setBeneficiaryName('');
        setPhone('');
        setNotes('');
      }, 1500);
    } catch (err) {
      setError(err.response?.data?.message || 'Erreur lors de la demande de retrait.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      backgroundColor: 'rgba(15, 23, 42, 0.7)',
      backdropFilter: 'blur(4px)',
      zIndex: 1000,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '1rem',
    }}>
      <div style={{
        background: '#ffffff',
        borderRadius: '16px',
        maxWidth: '480px',
        width: '100%',
        padding: '2rem',
        boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              background: '#e0f2fe',
              color: '#0284c7',
              display: 'grid',
              placeItems: 'center',
            }}>
              <WalletCards size={22} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800', color: '#1e293b' }}>
                Demande de retrait
              </h3>
              <small style={{ color: '#64748b', fontSize: '11px' }}>Caisse des gains partenaire</small>
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
            <X size={20} />
          </button>
        </div>

        <div style={{
          backgroundColor: '#f8fafc',
          borderRadius: '10px',
          padding: '14px 16px',
          marginBottom: '1.5rem',
          border: '1px solid #e2e8f0',
        }}>
          <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '700' }}>SOLDE DES GAINS DISPONIBLE</span>
          <div style={{ fontSize: '24px', fontWeight: '850', color: '#10b981', marginTop: '4px' }}>
            {soldeDisponible.toLocaleString('fr-FR')} <small style={{ fontSize: '13px', color: '#64748b' }}>FCFA</small>
          </div>
        </div>

        {success ? (
          <div style={{ textAlign: 'center', padding: '1.5rem 0', color: '#10b981' }}>
            <CheckCircle2 size={46} style={{ margin: '0 auto 10px' }} />
            <h4 style={{ margin: '0 0 6px 0', fontSize: '16px' }}>Demande envoyée avec succès !</h4>
            <p style={{ margin: 0, fontSize: '12px', color: '#64748b' }}>Le Dispatch traite votre virement dans les plus brefs délais.</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                Montant à retirer (FCFA) *
              </label>
              <input
                type="number"
                value={montant}
                onChange={(e) => setMontant(e.target.value)}
                placeholder="Ex: 50000"
                required
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '14px',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <div style={{ marginBottom: '1.25rem' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                Nom du bénéficiaire *
                <input type="text" value={beneficiaryName} onChange={(e) => setBeneficiaryName(e.target.value)} placeholder="Nom à afficher avant le dépôt" required style={{ display: 'block', width: '100%', marginTop: 6, padding: '10px 14px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, boxSizing: 'border-box' }} />
              </label>
            </div>

            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                Numéro de dépôt (Mobile Money / Compte) *
              </label>
              <input
                type="tel"
                list="danni-withdrawal-phone-list"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Ex: +237 6..."
                required
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '13px',
                  boxSizing: 'border-box',
                }}
              />
              <datalist id="danni-withdrawal-phone-list">{savedPhones.map((savedPhone) => <option key={savedPhone} value={savedPhone} />)}</datalist>
            </div>

            <div style={{ marginBottom: '1.25rem' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>Notes (facultatif)
                <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Orange Money, MTN MoMo…" style={{ display: 'block', width: '100%', marginTop: 6, padding: '10px 14px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, boxSizing: 'border-box' }} />
              </label>
            </div>

            {error && (
              <div style={{ color: '#ef4444', fontSize: '12px', marginBottom: '1rem', fontWeight: '600' }}>
                {error}
              </div>
            )}

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '10px 18px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  color: '#475569',
                  fontWeight: '700',
                  fontSize: '13px',
                  cursor: 'pointer',
                }}
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submitting}
                style={{
                  padding: '10px 20px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#ed174d',
                  color: '#ffffff',
                  fontWeight: '700',
                  fontSize: '13px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <ArrowUpRight size={16} />
                {submitting ? 'Transmission...' : 'Confirmer le retrait'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
