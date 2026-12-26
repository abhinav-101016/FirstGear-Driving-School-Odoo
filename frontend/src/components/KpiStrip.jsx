import React from 'react';

const STATS = [
  {
    value: '~120',
    label: 'New learners monthly',
    detail: 'Students, office workers & families across Pune',
  },
  {
    value: '12 + 6',
    label: 'Dual-control fleet',
    detail: '12 dual-brake cars & 6 training scooters',
  },
  {
    value: '10',
    label: 'Trained instructors',
    detail: 'Morning & evening shifts; women instructors available',
  },
  {
    value: '6 AM–8 PM',
    label: 'Daily operating hours',
    detail: '3-hour free reschedule window on every booking',
  },
];

export default function KpiStrip({ onAction }) {
  return (
    <section id="fleet" className="fg-band fg-band-canvas" aria-label="FirstGear capacity and metrics">
      <div className="fg-container">
        <div className="fg-kpi-grid">
          {STATS.map((stat) => (
            <div key={stat.label} className="fg-kpi-item">
              <div className="fg-kpi-value">{stat.value}</div>
              <div className="fg-kpi-label">{stat.label}</div>
              <div className="fg-kpi-detail">{stat.detail}</div>
            </div>
          ))}
        </div>

        <div className="fg-kpi-footnote">
          <span>
            Live fleet health, insurance/PUC expiry alerts, and monthly revenue reports are
            maintained inside FirstGear’s isolated microservices.
          </span>
          <button
            type="button"
            className="fg-inline-verify"
            onClick={() =>
              onAction('operational metrics')
            }
          >
            View operational metrics overview
          </button>
        </div>
      </div>
    </section>
  );
}
