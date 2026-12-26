import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

const DISCLOSURES = [
  {
    id: 'courses-fees',
    title: 'Our courses, inclusions & fee split',
    content: (
      <div className="fg-accordion-grid">
        <div>
          <strong>Two-Wheeler — ₹3,500</strong>
          <p>10 riding lessons × 30 minutes on a training scooter plus a road signs class.</p>
        </div>
        <div>
          <strong>Car Learner — ₹7,500</strong>
          <p>
            20 driving lessons × 45 minutes in a dual-control car, home pick-up, theory classes,
            and 4 simulator sessions.
          </p>
        </div>
        <div>
          <strong>Car + Licence — ₹10,500</strong>
          <p>
            Includes Car Learner plus licence forms, RTO test booking, and your practised school
            car on test day (₹9,000 taxable training fee + ₹1,500 government RTO fee at 0% GST).
          </p>
        </div>
        <div>
          <strong>Refresher &amp; Extra Lessons</strong>
          <p>
            Refresher lessons are ₹700 per 60-minute session for licence holders. Extra lessons
            after a course or failed test are ₹450 each.
          </p>
        </div>
      </div>
    ),
  },
  {
    id: 'good-to-know',
    title: 'Good to know — cancellations, RTO dates & payment rules',
    content: (
      <ul className="fg-disclosure-list">
        <li>
          <strong>3-hour cancellation rule:</strong> Reschedule or cancel free at least 3 hours
          before your slot. Cancellations under 3 hours count as used (late cancel).
        </li>
        <li>
          <strong>RTO timeline:</strong> Learners must wait at least 30 days after Learner’s
          Licence (LL) issue before the driving test. An LL expires after 6 months; reminders are
          sent automatically.
        </li>
        <li>
          <strong>Split payments &amp; GST:</strong> Pay by Cash, Card, or UPI (e.g. 50% on joining
          and balance before test). Government RTO fees are shown separately with 0% GST.
        </li>
        <li>
          <strong>Minor / child account protection:</strong> Accounts marked <code>CHILD</code>{' '}
          can view timetables and progress notes, while all billing and payment screens are
          strictly restricted to the paying <code>PARENT</code> or <code>ADMIN</code> role.
        </li>
      </ul>
    ),
  },
];

const LINK_COLUMNS = [
  {
    heading: 'Courses',
    links: [
      'Car Learner (₹7,500)',
      'Car + Licence (₹10,500)',
      'Two-Wheeler (₹3,500)',
      'Refresher (₹700)',
      'Trial lesson first',
    ],
  },
  {
    heading: 'Scheduling & Safety',
    links: [
      'Book a 6 AM–8 PM slot',
      'Home pick-up zones',
      'Woman instructor request',
      'Report a breakdown',
      'LL practice mock tests',
    ],
  },
  {
    heading: 'Billing & Office',
    links: [
      'GST invoice lookup',
      'Split payment options',
      'Extra lesson (₹450)',
      'Corporate & fleet plans',
      'RTO status tracker',
    ],
  },
  {
    heading: 'FirstGear Pune',
    links: [
      'About our 12-car fleet',
      'Instructor standards',
      'Staff & admin portal',
      'Help and support',
      'Training locations',
    ],
  },
];

export default function Footer({ authUser, onAction }) {
  const [openId, setOpenId] = useState(null);
  const role = authUser ? authUser.role : null;
  const hideBilling = role === 'CHILD' || role === 'INSTRUCTOR' || role === 'FIELD_STAFF';

  const visibleDisclosures = hideBilling
    ? DISCLOSURES.filter((d) => d.id !== 'courses-fees' && (role !== 'CHILD' || d.id !== 'good-to-know'))
    : DISCLOSURES;

  const visibleColumns = (hideBilling
    ? LINK_COLUMNS.filter((c) => c.heading !== 'Billing & Office')
    : LINK_COLUMNS
  ).map((col) => {
    if (role !== 'CHILD') return col;
    return {
      ...col,
      links: col.links.filter(
        (l) => !l.toLowerCase().includes('breakdown') && !l.toLowerCase().includes('gst')
      ),
    };
  });

  const toggle = (id) => setOpenId((prev) => (prev === id ? null : id));

  return (
    <footer id="locations" className="fg-footer" role="contentinfo">
      <div className="fg-container">
        {/* Progressive Disclosure Accordions */}
        <div className="fg-accordions" id="billing">
          {visibleDisclosures.map((item) => {
            const isOpen = openId === item.id;
            return (
              <div key={item.id} className="fg-accordion-item">
                <button
                  type="button"
                  className="fg-accordion-trigger"
                  aria-expanded={isOpen}
                  aria-controls={`panel-${item.id}`}
                  onClick={() => toggle(item.id)}
                >
                  <span>{item.title}</span>
                  <ChevronDown
                    size={20}
                    strokeWidth={2.2}
                    className={`fg-accordion-chevron ${isOpen ? 'is-open' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <div id={`panel-${item.id}`} className="fg-accordion-panel">
                    {item.content}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Multi-Column Sitemap Directory */}
        <div
          className="fg-footer-dir"
          id="rto"
          style={hideBilling ? { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' } : undefined}
        >
          {visibleColumns.map((col) => (
            <div key={col.heading} className="fg-footer-col">
              <h3 className="fg-footer-heading">{col.heading}</h3>
              <ul className="fg-footer-links">
                {col.links.map((label) => (
                  <li key={label}>
                    <button
                      type="button"
                      className="fg-footer-link"
                      onClick={() => onAction(label)}
                    >
                      {label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Legal Baseline */}
        <div className="fg-footer-base">
          <div className="fg-footer-brand">
            <span className="fg-footer-wordmark">FIRSTGEAR</span>
            <span className="fg-footer-copy">
              © {new Date().getFullYear()} FirstGear Driving School, Pune. Built on schema-isolated
              Node.js microservices.
            </span>
          </div>

          <div className="fg-footer-legal">
            <button type="button" className="fg-footer-legal-link" onClick={() => onAction('Privacy policy overview.')}>
              Privacy Policy
            </button>
            <span className="fg-legal-pipe" aria-hidden="true">|</span>
            {role !== 'CHILD' && (
              <>
                <button type="button" className="fg-footer-legal-link" onClick={() => onAction('Terms & GST fee split policy.')}>
                  Terms &amp; GST
                </button>
                <span className="fg-legal-pipe" aria-hidden="true">|</span>
              </>
            )}
            <button type="button" className="fg-footer-legal-link" onClick={() => onAction('RTO pass-through disclaimer.')}>
              RTO Disclaimer
            </button>
            <span className="fg-legal-pipe" aria-hidden="true">|</span>
            <a href="#top" className="fg-footer-legal-link fg-back-top">
              Back to top ↑
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
