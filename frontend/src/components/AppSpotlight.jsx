import React from 'react';
import { Calendar, Check, MapPin, Shield } from 'lucide-react';

const BENEFITS = [
  'Book or move your own 6 AM–8 PM slots with zero double-booking.',
  '20-lesson quota counts down automatically with day-before reminders.',
  'Parents and substitute instructors see every hill-start & parking note.',
  'Take mobile LL road-sign mock tests and track your 30-day RTO wait.',
];

/* Clean deterministic geometric QR code mark (stylised scannable graphic) */
function QrMark() {
  const squares = [
    [0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [0, 2], [1, 2], [2, 2],
    [6, 0], [7, 0], [8, 0], [6, 1], [8, 1], [6, 2], [7, 2], [8, 2],
    [0, 6], [1, 6], [2, 6], [0, 7], [2, 7], [0, 8], [1, 8], [2, 8],
    [4, 0], [4, 2], [5, 1], [4, 4], [5, 3], [6, 4], [8, 4], [3, 5],
    [5, 5], [7, 5], [4, 6], [6, 6], [8, 6], [5, 7], [7, 7], [4, 8], [8, 8],
  ];
  return (
    <svg
      width="72"
      height="72"
      viewBox="0 0 9 9"
      shapeRendering="crispEdges"
      className="fg-qr-svg"
      aria-label="QR code to open FirstGear Learner Portal"
    >
      <rect width="9" height="9" fill="#FFFFFF" />
      {squares.map(([x, y], i) => (
        <rect key={i} x={x} y={y} width="0.92" height="0.92" fill="#0A111F" />
      ))}
    </svg>
  );
}

export default function AppSpotlight({ onAction }) {
  return (
    <section id="scheduling" className="fg-band fg-band-surface" aria-labelledby="app-heading">
      <div className="fg-container fg-spotlight-grid">
        {/* Left: Bulleted benefits + QR & CTA */}
        <div className="fg-spotlight-copy">
          <span className="fg-eyebrow-dark">Learner &amp; Parent Portal</span>
          <h2 id="app-heading" className="fg-section-title fg-spotlight-title">
            One timetable. Every skill note shared.
          </h2>
          <p className="fg-spotlight-lead">
            No more WhatsApp reschedules or whiteboard mix-ups. Check your lesson countdown,
            woman-instructor availability, and RTO test readiness in seconds.
          </p>

          <ul className="fg-benefit-list">
            {BENEFITS.map((item) => (
              <li key={item} className="fg-benefit-item">
                <span className="fg-benefit-check" aria-hidden="true">
                  <Check size={14} strokeWidth={3} />
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="fg-spotlight-actions">
            <div className="fg-qr-card">
              <QrMark />
              <div className="fg-qr-text">
                <strong>Scan to sign in</strong>
                <span>E-sign once on your phone. Works for learners &amp; parents.</span>
              </div>
            </div>

            <button
              type="button"
              className="btn-primary"
              onClick={() =>
                onAction('rto mock test')
              }
            >
              Try mock test &amp; slots
            </button>
          </div>
        </div>

        {/* Right: Device Mockup displaying real FirstGear PDF scenario */}
        <div className="fg-spotlight-visual" aria-label="FirstGear app preview">
          <div className="fg-phone-frame">
            <div className="fg-phone-notch" aria-hidden="true" />
            <div className="fg-phone-screen">
              <div className="fg-phone-header">
                <span className="fg-phone-brand">FIRSTGEAR</span>
                <span className="fg-phone-role">SELF · Car + Licence</span>
              </div>

              <div className="fg-phone-card-dark">
                <div className="fg-phone-card-top">
                  <span>Course countdown</span>
                  <span className="fg-phone-pill-yellow">Lesson 12 / 20</span>
                </div>
                <div className="fg-phone-progress-track" aria-hidden="true">
                  <div className="fg-phone-progress-fill" style={{ width: '60%' }} />
                </div>
                <div className="fg-phone-meta-row">
                  <span>
                    <Calendar size={12} aria-hidden="true" /> Tomorrow · 7:00 AM
                  </span>
                  <span>
                    <MapPin size={12} aria-hidden="true" /> Home pick-up
                  </span>
                </div>
              </div>

              <div className="fg-phone-section-label">Shared skill progress</div>
              <div className="fg-phone-skill-list">
                <div className="fg-phone-skill">
                  <span>Steering &amp; traffic</span>
                  <span className="fg-skill-tag is-good">Strong</span>
                </div>
                <div className="fg-phone-skill">
                  <span>Reverse parking</span>
                  <span className="fg-skill-tag is-focus">Focus next</span>
                </div>
                <div className="fg-phone-skill">
                  <span>Hill start &amp; clutch</span>
                  <span className="fg-skill-tag is-focus">Focus next</span>
                </div>
              </div>

              <div className="fg-phone-rto-box">
                <Shield size={16} strokeWidth={2.2} aria-hidden="true" />
                <div>
                  <strong>LL mock test: Ready</strong>
                  <span>30-day RTO wait ends in 9 days · Car 4 reserved</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
