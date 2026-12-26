import React, { useState } from 'react';
import {
  CalendarCheck2,
  ChevronDown,
  ClipboardCheck,
  PhoneCall,
  ShieldCheck,
} from 'lucide-react';

export function StatsBand() {
  const stats = [
    { num: '120+', label: 'New learners every month' },
    { num: '12', label: 'Dual-control training cars' },
    { num: '6', label: 'Training scooters' },
    { num: '10', label: 'Certified instructors' },
    { num: '6 AM – 8 PM', label: 'Daily flexible slots' },
  ];

  return (
    <section className="fg-stats-band" aria-label="FirstGear at a glance">
      <div className="fg-stats-inner">
        {stats.map((s, idx) => (
          <div key={s.label} className={`fg-stat-item fg-anim-up fg-anim-delay-${idx % 4}`}>
            <span className="fg-stat-num">{s.num}</span>
            <span className="fg-stat-label">{s.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function JourneySection() {
  const steps = [
    {
      num: '01',
      icon: PhoneCall,
      title: 'Enquire or Book a Trial',
      desc: 'Walk in, call, or register online in one minute. Nervous beginners can try a single ride before joining a full course.',
    },
    {
      num: '02',
      icon: CalendarCheck2,
      title: 'One Constant Instructor',
      desc: 'Get the same dual-control car and instructor locked for all 10–20 lessons — with home pick-up and female instructor options.',
    },
    {
      num: '03',
      icon: ClipboardCheck,
      title: 'Track Skills & Mock Tests',
      desc: 'Every lesson logs steering, reverse parking, and hill start progress so you and your parents always know test readiness.',
    },
    {
      num: '04',
      icon: ShieldCheck,
      title: 'RTO Test & Licence',
      desc: 'We track the 30-day wait and send automatic LL expiry reminders 2 days before and on expiry day — with your practiced car on test day.',
    },
  ];

  return (
    <section id="journey" className="fg-lp-section is-surface" aria-label="How FirstGear works">
      <div className="fg-lp-inner">
        <div className="fg-lp-head fg-anim-up">
          <span className="fg-lp-eyebrow">Your Journey</span>
          <h2 className="fg-lp-title">From first call to driving away with a licence.</h2>
          <p className="fg-lp-sub">
            One seamless digital workflow replaces messy WhatsApp chats, whiteboard timetables, and forgotten RTO dates.
          </p>
        </div>

        <div className="fg-journey-wrap">
          <svg className="fg-journey-road" viewBox="0 0 1200 28" preserveAspectRatio="none" aria-hidden="true">
            <line x1="0" y1="14" x2="1200" y2="14" stroke="#cbd5e1" strokeWidth="4" strokeLinecap="round" />
            <line x1="0" y1="14" x2="1200" y2="14" stroke="#0A111F" strokeWidth="3" className="fg-road-dash" />
          </svg>

          <div className="fg-journey-grid">
            {steps.map((step, idx) => {
              const Icon = step.icon;
              return (
                <article key={step.num} className={`fg-step-card fg-anim-up fg-anim-delay-${idx}`}>
                  <div className="fg-step-top">
                    <div className="fg-step-icon">
                      <Icon size={22} />
                    </div>
                    <span className="fg-step-num">{step.num}</span>
                  </div>
                  <h3>{step.title}</h3>
                  <p>{step.desc}</p>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

export function FeatureShowcase() {
  return (
    <section id="features" className="fg-lp-section is-dark" aria-label="Why learners choose FirstGear">
      <div className="fg-lp-inner">
        <div className="fg-lp-head fg-anim-up">
          <span className="fg-lp-eyebrow">Built for Confidence</span>
          <h2 className="fg-lp-title">No clashes. No guesswork. No missed RTO dates.</h2>
          <p className="fg-lp-sub">
            Real safeguards designed around how Pune learners actually train every morning and evening.
          </p>
        </div>

        <div className="fg-showcase-grid">
          {/* Card 1: Animated Conflict-Free Slot Grid */}
          <div className="fg-graphic-card fg-anim-up">
            <div className="fg-slot-visual" aria-hidden="true">
              <div className="fg-live-row">
                <span>Morning Shift · Car 4</span>
                <span className="fg-pulse-wrap">
                  <span className="fg-pulse-dot" /> ZERO CONFLICTS
                </span>
              </div>
              <div className="fg-slot-pills">
                <div className="fg-slot-pill is-booked">06:15 AM</div>
                <div className="fg-slot-pill">07:00 AM</div>
                <div className="fg-slot-pill is-booked">07:45 AM</div>
                <div className="fg-slot-pill">08:30 AM</div>
                <div className="fg-slot-pill is-booked">09:15 AM</div>
                <div className="fg-slot-pill">10:00 AM</div>
              </div>
            </div>
            <div>
              <h3>Hard Double-Booking Guard</h3>
              <p>
                Database-level locks ensure two learners never get the same car or instructor — plus free rescheduling up to 3 hours before your lesson.
              </p>
            </div>
          </div>

          {/* Card 2: Animated Skill Progress Bars */}
          <div className="fg-graphic-card fg-anim-up fg-anim-delay-1">
            <div className="fg-skill-visual" aria-hidden="true">
              {[
                { name: 'Steering & Lane Control', pct: '92%' },
                { name: 'Clutch & Brake Timing', pct: '84%' },
                { name: 'Reverse Parking', pct: '68%' },
                { name: 'Hill Start Confidence', pct: '74%' },
              ].map((s) => (
                <div key={s.name} className="fg-skill-row">
                  <div className="fg-skill-meta">
                    <span>{s.name}</span>
                    <strong>{s.pct}</strong>
                  </div>
                  <div className="fg-skill-track">
                    <div className="fg-skill-fill" style={{ '--target-w': s.pct }} />
                  </div>
                </div>
              ))}
            </div>
            <div>
              <h3>Live Skill Progress</h3>
              <p>
                Instructors log practiced skills after every session so parents, learners, and substitute instructors always pick up right where you left off.
              </p>
            </div>
          </div>

          {/* Card 3: Animated RTO Timeline */}
          <div className="fg-graphic-card fg-anim-up fg-anim-delay-2">
            <div className="fg-rto-visual" aria-hidden="true">
              <div className="fg-rto-node"><span className="fg-rto-dot" /> Documents verified once</div>
              <div className="fg-rto-node"><span className="fg-rto-dot" /> Learner’s Licence issued</div>
              <div className="fg-rto-node"><span className="fg-rto-dot" /> 30-day minimum wait tracked</div>
              <div className="fg-rto-node"><span className="fg-rto-dot" /> Auto alert: 2 days before &amp; expiry day</div>
              <div className="fg-rto-node"><span className="fg-rto-dot is-muted" /> Practiced car assigned on test day</div>
            </div>
            <div>
              <h3>Automated RTO Alerts</h3>
              <p>
                Never miss a Learner’s Licence expiry window again. Automatic reminders fire before the deadline so your driving test stays on schedule.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const FAQ_ITEMS = [
  {
    q: 'Can I take a trial lesson before joining a full course?',
    a: 'Yes! You can book a single 45-minute trial car lesson (or scooter session) first. If you enroll afterward, we convert your details cleanly with zero re-entry.',
  },
  {
    q: 'Do you offer home pick-up and female instructors?',
    a: 'Yes. Dual-control car courses include home pick-up across Pune zones, and learners can request a female instructor during slot selection.',
  },
  {
    q: 'What is your cancellation and rescheduling policy?',
    a: 'Cancel or move your slot for free at least 3 hours before lesson start time. Cancellations under 3 hours are marked late cancel and count as 1 lesson.',
  },
  {
    q: 'How do Parent and Child accounts work?',
    a: 'Parents own 100% of billing, payments, and child progress analytics. Dependent child accounts get full access to instructors, schedules, skill progress, and mock tests — with billing strictly disabled.',
  },
  {
    q: 'Are government RTO fees separated from school fees?',
    a: 'Always. In Car + Licence (₹10,500), government RTO fees (₹1,500) are shown separately from taxable school training fees on your GST invoice.',
  },
];

export function FaqSection() {
  const [openIdx, setOpenIdx] = useState(0);

  return (
    <section id="faq" className="fg-lp-section is-surface" aria-label="Frequently asked questions">
      <div className="fg-lp-inner">
        <div className="fg-lp-head">
          <span className="fg-lp-eyebrow">FAQ</span>
          <h2 className="fg-lp-title">Common questions before you start.</h2>
        </div>

        <div className="fg-faq-list">
          {FAQ_ITEMS.map((item, idx) => {
            const open = openIdx === idx;
            return (
              <div key={item.q} className={`fg-faq-item ${open ? 'is-open' : ''}`}>
                <button
                  type="button"
                  className="fg-faq-btn"
                  aria-expanded={open}
                  onClick={() => setOpenIdx(open ? -1 : idx)}
                >
                  <span>{item.q}</span>
                  <ChevronDown size={18} className="fg-faq-chevron" />
                </button>
                {open && <div className="fg-faq-answer">{item.a}</div>}
              </div>
            );
          })}
        </div>

        <div className="fg-cta-banner">
          <div>
            <h2>Ready to get behind the wheel?</h2>
            <p>Sign up as a self-paying learner or create a linked Parent + Child account in under 2 minutes.</p>
          </div>
          <div className="fg-cta-actions">
            <a href="#courses" className="fg-cta-dark-btn" style={{ textDecoration: 'none' }}>
              Compare Courses
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
