import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Bell, Play, RefreshCw, RotateCcw, Send, X } from 'lucide-react';
import {
  cancelScheduledReminder,
  getNotificationStats,
  listAllNotifications,
  listScheduledReminders,
  processNotificationsNow,
  retryNotification,
  sendManualNotification,
} from '../lib/api.js';

function shortDt(d) {
  if (!d) return '—';
  return new Date(d).toLocaleString();
}

export default function NotificationsPanel({ onNotify }) {
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState(null);
  const [stats, setStats] = useState(null);
  const [reminders, setReminders] = useState([]);
  const [queue, setQueue] = useState([]);
  const [sendForm, setSendForm] = useState({
    channel: 'WHATSAPP',
    recipientContact: '',
    subject: '',
    body: '',
    deliverNow: false,
  });

  const load = useCallback(async (preserveBanner = false) => {
    setLoading(true);
    if (!preserveBanner) setBanner(null);
    try {
      const [stRes, remRes, qRes] = await Promise.all([
        getNotificationStats().catch(() => ({ data: null })),
        listScheduledReminders().catch(() => ({ data: [] })),
        listAllNotifications().catch(() => ({ data: [] })),
      ]);
      setStats(stRes?.data || null);
      setReminders(remRes?.data || []);
      setQueue(qRes?.data || []);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleProcessNow = async () => {
    setBanner(null);
    try {
      const res = await processNotificationsNow();
      const d = res?.data || {};
      setBanner({
        type: 'ok',
        text: `Processed batch — reminders dispatched: ${d.remindersDispatched ?? 0}, notifications processed: ${d.notificationsProcessed ?? 0}.`,
      });
      load(true);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleCancelReminder = async (id) => {
    try {
      await cancelScheduledReminder(id);
      onNotify?.('Reminder cancelled.');
      load(true);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleRetry = async (id) => {
    try {
      await retryNotification(id);
      onNotify?.('Notification re-queued for retry.');
      load(true);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    setBanner(null);
    try {
      await sendManualNotification({
        channel: sendForm.channel,
        recipientContact: sendForm.recipientContact.trim(),
        subject: sendForm.subject.trim() || undefined,
        body: sendForm.body.trim(),
        deliverNow: Boolean(sendForm.deliverNow),
      });
      setBanner({ type: 'ok', text: `Queued ${sendForm.channel} alert to ${sendForm.recipientContact}.` });
      setSendForm({ channel: 'WHATSAPP', recipientContact: '', subject: '', body: '', deliverNow: false });
      load(true);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const byStatus = stats?.byStatus || {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {banner && (
        <div
          className={`fg-ops-alert ${
            banner.type === 'error' ? 'is-error' : banner.type === 'ok' ? 'is-ok' : ''
          }`}
          role="alert"
        >
          <AlertTriangle size={14} />
          <span>{banner.text}</span>
        </div>
      )}

      <div className="fg-ops-toolbar">
        <span className="fg-ops-panel-meta">
          Scheduled LL expiry alerts (2 days prior &amp; same day), breakdown alerts &amp; retry queue.
        </span>
        <div className="fg-ops-toolbar-group">
          <button type="button" className="fg-ops-btn" onClick={() => load()} disabled={loading}>
            <RefreshCw size={13} /> Refresh
          </button>
          <button type="button" className="fg-ops-btn is-primary" onClick={handleProcessNow}>
            <Play size={13} /> Process Due Now
          </button>
        </div>
      </div>

      <section className="fg-ops-strip">
        <div className="fg-ops-cell">
          <span className="fg-ops-cell-label">Scheduled Reminders</span>
          <span className="fg-ops-cell-val">{reminders.filter((r) => r.status === 'SCHEDULED').length}</span>
        </div>
        <div className="fg-ops-cell">
          <span className="fg-ops-cell-label">Sent</span>
          <span className="fg-ops-cell-val">{byStatus.SENT ?? queue.filter((n) => n.status === 'SENT').length}</span>
        </div>
        <div className="fg-ops-cell">
          <span className="fg-ops-cell-label">Pending / Retrying</span>
          <span className="fg-ops-cell-val">
            {(byStatus.PENDING ?? 0) + (byStatus.RETRYING ?? 0) ||
              queue.filter((n) => ['PENDING', 'RETRYING'].includes(n.status)).length}
          </span>
        </div>
        <div className="fg-ops-cell">
          <span className="fg-ops-cell-label">Failed</span>
          <span className="fg-ops-cell-val is-accent">
            {byStatus.FAILED ?? queue.filter((n) => n.status === 'FAILED').length}
          </span>
        </div>
      </section>

      <div className="fg-ops-panel">
        <div className="fg-ops-panel-head">
          <h2 className="fg-ops-panel-title">Send Alert Manually</h2>
          <span className="fg-ops-panel-meta">SMS / WhatsApp / Email / In-App</span>
        </div>
        <div className="fg-ops-panel-body">
          <form className="fg-ops-form-grid" onSubmit={handleSend}>
            <div className="fg-ops-field">
              <label>Channel</label>
              <select
                className="fg-ops-select"
                value={sendForm.channel}
                onChange={(e) => setSendForm({ ...sendForm, channel: e.target.value })}
              >
                <option value="WHATSAPP">WHATSAPP</option>
                <option value="SMS">SMS</option>
                <option value="EMAIL">EMAIL</option>
                <option value="IN_APP">IN_APP</option>
              </select>
            </div>
            <div className="fg-ops-field">
              <label>Recipient (Phone / Email / ID) *</label>
              <input
                className="fg-ops-input"
                placeholder="+919800000000"
                value={sendForm.recipientContact}
                onChange={(e) => setSendForm({ ...sendForm, recipientContact: e.target.value })}
                required
              />
            </div>
            <div className="fg-ops-field">
              <label>Subject</label>
              <input
                className="fg-ops-input"
                placeholder="Reminder subject"
                value={sendForm.subject}
                onChange={(e) => setSendForm({ ...sendForm, subject: e.target.value })}
              />
            </div>
            <div className="fg-ops-field">
              <label>Message *</label>
              <input
                className="fg-ops-input"
                placeholder="Your lesson starts at 7 AM."
                value={sendForm.body}
                onChange={(e) => setSendForm({ ...sendForm, body: e.target.value })}
                required
              />
            </div>
            <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
                <input
                  type="checkbox"
                  checked={sendForm.deliverNow}
                  onChange={(e) => setSendForm({ ...sendForm, deliverNow: e.target.checked })}
                />
                Deliver immediately
              </label>
              <button type="submit" className="fg-ops-btn is-primary">
                <Send size={13} /> Queue Alert
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="fg-ops-panel">
        <div className="fg-ops-panel-head">
          <h2 className="fg-ops-panel-title">Scheduled Reminders</h2>
          <span className="fg-ops-panel-meta">{reminders.length} records</span>
        </div>
        <div className="fg-ops-table-wrap">
          <table className="fg-ops-table">
            <thead>
              <tr>
                <th>Send At</th>
                <th>Type</th>
                <th>Channel</th>
                <th>Recipient</th>
                <th>Message</th>
                <th>Status</th>
                <th className="is-r">Action</th>
              </tr>
            </thead>
            <tbody>
              {reminders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="fg-ops-empty-row">
                    No scheduled reminders yet (creating/updating an LL issued date auto-schedules 2-day &amp; same-day alerts).
                  </td>
                </tr>
              ) : (
                reminders.map((r) => (
                  <tr key={r.id}>
                    <td className="fg-ops-num">{shortDt(r.send_at)}</td>
                    <td className="fg-ops-mono">{r.reminder_type}</td>
                    <td><span className="fg-ops-tag">{r.channel}</span></td>
                    <td className="fg-ops-num">{r.recipient_contact}</td>
                    <td>{r.body}</td>
                    <td>
                      <span
                        className={`fg-ops-tag ${
                          r.status === 'SENT' || r.status === 'DISPATCHED'
                            ? 'is-ok'
                            : r.status === 'CANCELLED'
                            ? 'is-bad'
                            : 'is-warn'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="is-r">
                      {r.status === 'SCHEDULED' && (
                        <button
                          type="button"
                          className="fg-ops-btn is-danger"
                          onClick={() => handleCancelReminder(r.id)}
                        >
                          <X size={12} /> Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="fg-ops-panel">
        <div className="fg-ops-panel-head">
          <h2 className="fg-ops-panel-title">
            <Bell size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            Delivery Queue
          </h2>
          <span className="fg-ops-panel-meta">{queue.length} notifications</span>
        </div>
        <div className="fg-ops-table-wrap">
          <table className="fg-ops-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Channel</th>
                <th>Recipient</th>
                <th>Subject / Body</th>
                <th>Attempts</th>
                <th>Status</th>
                <th className="is-r">Action</th>
              </tr>
            </thead>
            <tbody>
              {queue.length === 0 ? (
                <tr><td colSpan={7} className="fg-ops-empty-row">Notification queue is empty.</td></tr>
              ) : (
                queue.slice(0, 50).map((n) => (
                  <tr key={n.id}>
                    <td className="fg-ops-num">{shortDt(n.created_at)}</td>
                    <td><span className="fg-ops-tag">{n.channel}</span></td>
                    <td className="fg-ops-num">{n.recipient_contact}</td>
                    <td>{n.subject || n.body}</td>
                    <td className="fg-ops-num">{n.attempts ?? 0}/{n.max_attempts ?? 3}</td>
                    <td>
                      <span
                        className={`fg-ops-tag ${
                          n.status === 'SENT' ? 'is-ok' : n.status === 'FAILED' ? 'is-bad' : 'is-warn'
                        }`}
                      >
                        {n.status}
                      </span>
                    </td>
                    <td className="is-r">
                      {n.status === 'FAILED' && (
                        <button type="button" className="fg-ops-btn is-sm" onClick={() => handleRetry(n.id)}>
                          <RotateCcw size={12} /> Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
