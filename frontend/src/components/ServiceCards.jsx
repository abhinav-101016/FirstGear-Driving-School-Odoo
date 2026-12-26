import React from 'react';
import { ArrowRight, CheckCircle2, FileCheck2, ShieldCheck } from 'lucide-react';

const SERVICE_CARDS = {
  personal: [
    {
      id: 'car-learner',
      kind: 'photo',
      image: '/images/hero-car-licence.jpg',
      alt: 'Instructor guiding a learner driver at the steering wheel inside a dual-control car',
      mediaStyle: { objectPosition: '76% 32%', transform: 'scale(1.18)' },
      eyebrow: 'Most Popular',
      title: 'Car Learner',
      metric: '₹7,500 · 20 × 45 min lessons',
      summary: 'Dual-control car training with home pick-up, theory classes, and 4 simulator sessions.',
      cta: 'Explore Car Learner',
      toast: 'car learner',
    },
    {
      id: 'car-plus-licence',
      kind: 'graphic',
      eyebrow: 'End-to-End RTO',
      title: 'Car + Licence',
      metric: '₹10,500 · ₹1,500 govt fee at 0% GST',
      summary: 'Everything in Car Learner plus licence paperwork, RTO booking, and your practised car on test day.',
      cta: 'Explore Car + Licence',
      toast: 'car + licence',
      graphic: {
        badge: 'RTO Pipeline Included',
        heading: 'Practised car\non test day.',
        chips: ['Docs collected once', '30-day LL wait tracked', '0% GST govt fee'],
      },
    },
    {
      id: 'scooter-refresher',
      kind: 'photo',
      image: '/images/hero-two-wheeler.jpg',
      alt: 'Confident learner standing beside a matte charcoal scooter on a sunlit training track',
      mediaStyle: { objectPosition: '66% 34%', transform: 'scale(1.15)' },
      eyebrow: 'Two-Wheeler & Refreshers',
      title: 'Scooter & Refresher',
      metric: '₹3,500 scooter · ₹700 refresher',
      summary: '10 scooter rides with road signs class, or 60-minute confidence sessions for licence holders.',
      cta: 'View scooter & refreshers',
      toast: 'two-wheeler',
    },
  ],
  corporate: [
    {
      id: 'defensive-car',
      kind: 'photo',
      image: '/images/hero-car-licence.jpg',
      alt: 'Instructor conducting a dual-control defensive driving evaluation',
      mediaStyle: { objectPosition: '76% 32%', transform: 'scale(1.18)' },
      eyebrow: 'Driver Onboarding',
      title: 'Defensive Car Assessments',
      metric: '₹700 · 60 min structured check',
      summary: 'Standardised city driving checks covering clutch control, hill starts, and reverse parking.',
      cta: 'Schedule team checks',
      toast: 'corporate enrollment',
    },
    {
      id: 'fleet-rto',
      kind: 'graphic',
      eyebrow: 'Compliance & Licensing',
      title: 'RTO & Fine Attribution',
      metric: '100% timestamped trip logs',
      summary: 'Keep every driver licence valid and trace any red-light fine back to the exact shift.',
      cta: 'Inspect compliance tools',
      toast: 'fine tracer',
      graphic: {
        badge: 'Fleet Guardrail',
        heading: 'Every fine traced\nto the exact shift.',
        chips: ['Insurance & PUC alerts', 'Breakdown swap log', 'FY GST invoices'],
      },
    },
    {
      id: 'city-refresher',
      kind: 'photo',
      image: '/images/hero-two-wheeler.jpg',
      alt: 'Employee rider prepared for urban safety navigation',
      mediaStyle: { objectPosition: '66% 34%', transform: 'scale(1.15)' },
      eyebrow: 'Executive & Shift Teams',
      title: 'City Confidence Program',
      metric: 'From ₹450 / extra session',
      summary: 'Flexible morning and evening slots with zero instructor overlap and consolidated GST billing.',
      cta: 'Request custom quote',
      toast: 'gst billing',
    },
  ],
};

export default function ServiceCards({ segment, onAction }) {
  const cards = SERVICE_CARDS[segment] || SERVICE_CARDS.personal;

  return (
    <section id="courses" className="fg-band fg-band-surface" aria-labelledby="courses-heading">
      <div className="fg-container">
        <div className="fg-section-head">
          <div>
            <p className="fg-section-eyebrow">
              {segment === 'personal' ? 'Courses & Fees' : 'Corporate & Fleet Programs'}
            </p>
            <h2 id="courses-heading" className="fg-section-title">
              {segment === 'personal'
                ? 'Simple courses with upfront GST pricing.'
                : 'Built for busy city teams and shift schedules.'}
            </h2>
          </div>
          <button
            type="button"
            className="fg-inline-verify"
            onClick={() =>
              onAction('gst split')
            }
          >
            See basis of fee &amp; GST split
          </button>
        </div>

        <div className="fg-service-grid">
          {cards.map((card) => (
            <article key={card.id} className="fg-service-card">
              <div className="fg-service-media-wrap">
                {card.kind === 'photo' ? (
                  <img
                    src={card.image}
                    alt={card.alt}
                    className="fg-service-media"
                    style={card.mediaStyle}
                    loading="lazy"
                  />
                ) : (
                  <div className="fg-service-graphic" aria-hidden="true">
                    <div className="fg-graphic-top">
                      <span className="fg-graphic-icon">
                        {card.id === 'car-plus-licence' ? (
                          <FileCheck2 size={20} strokeWidth={2.2} />
                        ) : (
                          <ShieldCheck size={20} strokeWidth={2.2} />
                        )}
                      </span>
                      <span className="fg-graphic-kicker">{card.graphic.badge}</span>
                    </div>
                    <div className="fg-graphic-title">
                      {card.graphic.heading.split('\n').map((line, i) => (
                        <React.Fragment key={i}>
                          {line}
                          {i === 0 && <br />}
                        </React.Fragment>
                      ))}
                    </div>
                    <div className="fg-graphic-chips">
                      {card.graphic.chips.map((chip) => (
                        <span key={chip} className="fg-graphic-chip">
                          <CheckCircle2 size={12} strokeWidth={2.4} />
                          {chip}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                <span className="fg-service-pill">{card.eyebrow}</span>
              </div>

              <div className="fg-service-body">
                <h3 className="fg-service-title">{card.title}</h3>
                <p className="fg-service-metric">{card.metric}</p>
                <p className="fg-service-summary">{card.summary}</p>
                <button
                  type="button"
                  className="fg-card-link"
                  onClick={() => onAction(card.toast)}
                >
                  <span>{card.cta}</span>
                  <ArrowRight size={16} strokeWidth={2.4} aria-hidden="true" />
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
