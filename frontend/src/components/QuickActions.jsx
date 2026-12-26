import React from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CalendarPlus,
  ClipboardCheck,
  Clock,
  FileText,
  ShieldCheck,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { getRoleConfig } from '../lib/roleConfig.js';

const ICON_MAP = {
  alertTriangle: AlertTriangle,
  barChart: BarChart3,
  calendar: Calendar,
  calendarPlus: CalendarPlus,
  clipboardCheck: ClipboardCheck,
  clock: Clock,
  fileText: FileText,
  shieldCheck: ShieldCheck,
  userPlus: UserPlus,
  users: Users,
  wallet: Wallet,
};

const PUBLIC_SHORTCUTS = {
  personal: [
    {
      id: 'trial-extra',
      icon: CalendarPlus,
      title: 'Book trial or extra lesson',
      meta: 'Extra lessons ₹450 · Free reschedule ≥3h',
      toast: 'trial lesson',
    },
    {
      id: 'rto-status',
      icon: ShieldCheck,
      title: 'Check RTO licence dates',
      meta: '30-day wait & 6-month LL expiry tracker',
      toast: 'rto dates tracker',
    },
    {
      id: 'gst-invoice',
      icon: FileText,
      title: 'View GST invoice & dues',
      meta: '50% join / balance before test · 0% RTO fee',
      toast: 'gst invoice',
    },
    {
      id: 'breakdown',
      icon: AlertTriangle,
      title: 'Report a breakdown',
      meta: 'Move today’s slot & alert your learner',
      urgent: true,
      toast: 'breakdown',
    },
  ],
  corporate: [
    {
      id: 'bulk-slots',
      icon: CalendarPlus,
      title: 'Schedule team shifts',
      meta: 'Zero double-booking · 6 AM–8 PM daily',
      toast: 'schedule slot',
    },
    {
      id: 'fleet-compliance',
      icon: ShieldCheck,
      title: 'Vehicle compliance log',
      meta: 'Insurance, PUC, fitness & service alerts',
      toast: 'breakdown',
    },
    {
      id: 'corp-gst',
      icon: FileText,
      title: 'Consolidated GST billing',
      meta: 'FY invoices, Cash/Card/UPI & CSV export',
      toast: 'gst billing',
    },
    {
      id: 'fleet-breakdown',
      icon: AlertTriangle,
      title: 'Report a breakdown',
      meta: 'Reassign car in seconds & trace fines',
      urgent: true,
      toast: 'breakdown fine',
    },
  ],
};

export default function QuickActions({ segment, authUser, onSelectNavTab, onOpenModal, onAction }) {
  const roleCfg = authUser ? getRoleConfig(authUser.role) : null;

  if (roleCfg) {
    return (
      <section className="fg-quick-section" aria-label="Role quick actions">
        <div
          className="fg-quick-grid"
          style={
            roleCfg.quickActions.length === 2
              ? { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }
              : undefined
          }
        >
          {roleCfg.quickActions.map((item) => {
            const Icon = ICON_MAP[item.icon] || FileText;
            return (
              <button
                key={item.id}
                type="button"
                className={`fg-quick-tile ${item.urgent ? 'is-urgent' : ''}`}
                onClick={() => {
                  if (item.modal) {
                    onOpenModal(item.modal);
                  } else if (item.tab) {
                    onSelectNavTab(item.tab);
                  }
                }}
              >
                <span className="fg-quick-icon" aria-hidden="true">
                  <Icon size={20} strokeWidth={2} />
                </span>
                <span className="fg-quick-text">
                  <span className="fg-quick-title">{item.title}</span>
                  <span className="fg-quick-meta">{item.meta}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  const items = PUBLIC_SHORTCUTS[segment] || PUBLIC_SHORTCUTS.personal;

  return (
    <section className="fg-quick-section" aria-label="Quick actions">
      <div className="fg-quick-grid">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={`fg-quick-tile ${item.urgent ? 'is-urgent' : ''}`}
              onClick={() => onAction(item.toast)}
            >
              <span className="fg-quick-icon" aria-hidden="true">
                <Icon size={20} strokeWidth={2} />
              </span>
              <span className="fg-quick-text">
                <span className="fg-quick-title">{item.title}</span>
                <span className="fg-quick-meta">{item.meta}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
