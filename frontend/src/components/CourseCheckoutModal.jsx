import React, { useEffect, useState } from 'react';
import { Clock, CreditCard, ShieldCheck, Smartphone, X } from 'lucide-react';
import { payLearnerInvoice } from '../lib/api.js';

function fmtInr(val) {
  return `₹${Number(val || 0).toLocaleString('en-IN')}`;
}

function fmtCountdown(sec) {
  const clamped = Math.max(0, Number(sec || 0));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function CourseCheckoutModal({
  open,
  learnerId,
  learnerName,
  courseTitle,
  invoice,
  hold = null,
  onClose,
  onPaid,
}) {
  const [method, setMethod] = useState('UPI');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(() => {
    if (!hold?.expires_at) return null;
    return Math.max(0, Math.floor((new Date(hold.expires_at).getTime() - Date.now()) / 1000));
  });

  useEffect(() => {
    if (!open || !hold?.expires_at) {
      setSecondsLeft(null);
      return undefined;
    }
    const calc = () =>
      Math.max(0, Math.floor((new Date(hold.expires_at).getTime() - Date.now()) / 1000));
    setSecondsLeft(calc());
    const timer = setInterval(() => {
      const left = calc();
      setSecondsLeft(left);
      if (left <= 0) {
        clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [open, hold?.expires_at]);

  if (!open || !invoice) return null;

  const holdExpired = hold && secondsLeft !== null && secondsLeft <= 0;
  const schoolFee = Number(invoice.schoolFeeInr || 0);
  const gstTotal = Number(invoice.gstTotalInr || 0);
  const rtoFee = Number(invoice.rtoFeeInr || 0);
  const totalPayable = Number(invoice.balanceDueInr ?? invoice.totalInr ?? 0);

  const handlePay = async (e) => {
    e.preventDefault();
    if (holdExpired) {
      setError('Your temporary slot reservation expired. Please close and pick a free slot again.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const refValue =
        reference.trim() || `DUMMY-${method}-${Date.now().toString().slice(-6)}`;
      const res = await payLearnerInvoice(
        learnerId,
        {
          invoiceId: invoice.id,
          method,
          amountInr: totalPayable,
          reference: refValue,
          notes: `Dummy checkout payment for ${courseTitle || invoice.description}`,
        },
        `checkout-${invoice.id}-${totalPayable}`
      );
      const updatedInvoice = res?.invoice || { ...invoice, status: 'PAID', balanceDueInr: 0 };
      await onPaid?.(updatedInvoice);
    } catch (err) {
      setError(err.message || 'Payment failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(17, 24, 39, 0.62)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Course Payment Checkout"
    >
      <div
        className="fg-ops-panel"
        style={{
          width: '100%',
          maxWidth: 480,
          maxHeight: '92vh',
          overflowY: 'auto',
          boxShadow: '0 24px 60px rgba(0,0,0,0.28)',
          borderRadius: 12,
        }}
      >
        <div className="fg-ops-panel-head" style={{ background: '#111827', color: '#fff', borderRadius: '11px 11px 0 0' }}>
          <div>
            <h2 className="fg-ops-panel-title" style={{ color: '#fff' }}>Complete Course Payment</h2>
            <span className="fg-ops-panel-meta" style={{ color: '#FB923C' }}>
              Invoice {invoice.invoiceNumber}
            </span>
          </div>
          <button
            type="button"
            className="fg-ops-btn is-sm"
            onClick={onClose}
            disabled={busy}
            style={{ background: 'rgba(255,255,255,0.12)', color: '#fff', borderColor: 'rgba(255,255,255,0.2)' }}
          >
            <X size={14} />
          </button>
        </div>

        <div className="fg-ops-panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {hold && secondsLeft !== null && (
            <div
              style={{
                background: holdExpired ? '#fef2f2' : secondsLeft <= 60 ? '#fff7ed' : '#ecfdf5',
                border: `1px solid ${holdExpired ? '#fca5a5' : secondsLeft <= 60 ? '#fb923c' : '#86efac'}`,
                borderRadius: 8,
                padding: '9px 12px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                fontSize: 12.5,
                color: holdExpired ? '#991b1b' : secondsLeft <= 60 ? '#9a3412' : '#065f46',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                <Clock size={14} />
                {holdExpired
                  ? 'Reservation expired — slot released'
                  : 'Instructor & vehicle held exclusively for you'}
              </span>
              <strong className="fg-ops-mono" style={{ fontSize: 14 }}>
                {fmtCountdown(secondsLeft)}
              </strong>
            </div>
          )}

          <div
            style={{
              background: '#fff7ed',
              border: '1px solid #fdba74',
              borderRadius: 8,
              padding: '10px 12px',
              display: 'flex',
              gap: 8,
              alignItems: 'flex-start',
              fontSize: 12.5,
              color: '#9a3412',
            }}
          >
            <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1, color: '#EA580C' }} />
            <div>
              <strong>Dummy / Sandbox Payment:</strong> No real money is charged. Completing this step marks your GST invoice as paid and unlocks your course immediately.
            </div>
          </div>

          <div style={{ fontSize: 13.5, color: '#111827' }}>
            <div><strong>Course:</strong> {courseTitle || invoice.description}</div>
            <div><strong>Learner:</strong> {learnerName || 'Learner'}</div>
          </div>

          <div
            style={{
              border: '1px solid #e5e7eb',
              borderRadius: 10,
              background: '#f9fafb',
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 7,
              fontSize: 13,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#4b5563' }}>School Training Fee</span>
              <span>{fmtInr(schoolFee)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#4b5563' }}>GST (18%)</span>
              <span>{fmtInr(gstTotal)}</span>
            </div>
            {rtoFee > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#4b5563' }}>Govt RTO Fee (Pass-through, 0% GST)</span>
                <span>{fmtInr(rtoFee)}</span>
              </div>
            )}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                borderTop: '1px solid #d1d5db',
                paddingTop: 8,
                marginTop: 2,
                fontWeight: 700,
                fontSize: 15,
                color: '#111827',
              }}
            >
              <span>Total Payable</span>
              <span style={{ color: '#EA580C' }}>{fmtInr(totalPayable)}</span>
            </div>
          </div>

          {error && (
            <div className="fg-ops-alert is-err">
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handlePay} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                type="button"
                className={`fg-ops-btn ${method === 'UPI' ? 'is-primary' : ''}`}
                onClick={() => setMethod('UPI')}
                disabled={busy || holdExpired}
              >
                <Smartphone size={14} /> UPI (Dummy)
              </button>
              <button
                type="button"
                className={`fg-ops-btn ${method === 'CARD' ? 'is-primary' : ''}`}
                onClick={() => setMethod('CARD')}
                disabled={busy || holdExpired}
              >
                <CreditCard size={14} /> Card (Dummy)
              </button>
            </div>

            <div className="fg-ops-field">
              <label>{method === 'UPI' ? 'UPI ID / Mock Ref (optional)' : 'Card Last 4 / Mock Ref (optional)'}</label>
              <input
                className="fg-ops-input"
                placeholder={method === 'UPI' ? 'e.g. demo@upi' : 'e.g. 4242'}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                disabled={busy || holdExpired}
              />
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="fg-ops-btn" onClick={onClose} disabled={busy}>
                {holdExpired ? 'Close' : 'Cancel & Release Slot'}
              </button>
              <button type="submit" className="fg-ops-btn is-primary" disabled={busy || holdExpired}>
                {busy ? 'Processing Payment…' : `Pay ${fmtInr(totalPayable)} & Unlock`}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
