import React from 'react';

const HERO_CARDS = {
  personal: [
    {
      id: 'car-licence',
      image: '/images/hero-car-licence.jpg',
      alt: 'Learner driver and driving instructor inside a dual-control training car in Pune',
      badge: 'Car + RTO Licence',
      headline: ['Learn in one car.', 'Pass on first try.'],
      subtitle:
        '20 dual-control lessons with home pick-up, theory & 4 simulator sessions — plus your practised car on RTO test day.',
      ctaLabel: 'Explore car courses',
      toast: 'car learner',
    },
    {
      id: 'two-wheeler',
      image: '/images/hero-two-wheeler.jpg',
      alt: 'Confident learner holding a helmet beside a matte charcoal scooter at a training track',
      badge: 'Scooter, Trial & Refresher',
      headline: ['Start confident.', 'Ride Pune solo.'],
      subtitle:
        '10 scooter lessons + road signs class for ₹3,500, nervous-beginner trial rides, or 60-min refreshers at ₹700.',
      ctaLabel: 'Book trial or scooter',
      toast: 'two-wheeler',
    },
  ],
  corporate: [
    {
      id: 'fleet-safety',
      image: '/images/hero-car-licence.jpg',
      alt: 'Corporate driver safety assessment inside a dual-control training vehicle',
      badge: 'Corporate Fleet Training',
      headline: ['Safer drivers for', 'your city fleet.'],
      subtitle:
        'Standardised 60-minute defensive driving assessments, GST-compliant FY invoicing, and centralised attendance tracking.',
      ctaLabel: 'Request fleet plan',
      toast: 'corporate enrollment',
    },
    {
      id: 'compliance-rto',
      image: '/images/hero-two-wheeler.jpg',
      alt: 'Two-wheeler rider prepared for defensive road safety evaluation',
      badge: 'Last-Mile Rider Readiness',
      headline: ['Zero-conflict slots', 'for every shift.'],
      subtitle:
        'Train delivery teams from 06:00–20:00 daily with automated RTO expiry alerts, live logs, and split billing.',
      ctaLabel: 'View fleet pricing',
      toast: 'gst billing',
    },
  ],
};

export default function HeroSplit({ segment, onAction }) {
  const cards = HERO_CARDS[segment] || HERO_CARDS.personal;

  return (
    <section id="top" className="fg-hero-section" aria-label="Featured driving programs">
      <div className="fg-hero-grid">
        {cards.map((card) => (
          <article key={card.id} className="fg-hero-card">
            <img
              src={card.image}
              alt={card.alt}
              className="fg-hero-media"
              loading="eager"
            />
            <div className="fg-hero-scrim" aria-hidden="true" />
            <div className="fg-hero-content">
              <span className="fg-trust-pill">{card.badge}</span>
              <h1 className="fg-hero-title">
                {card.headline[0]}
                <br />
                {card.headline[1]}
              </h1>
              <p className="fg-hero-subtitle">{card.subtitle}</p>
              <button
                type="button"
                className="btn-primary fg-hero-cta"
                onClick={() => onAction(card.toast)}
              >
                {card.ctaLabel}
              </button>
            </div>
          </article>
        ))}
      </div>

      {/* Anchored legal & pricing transparency disclaimer block */}
      <div className="fg-disclaimer-strip" role="note" aria-label="Pricing and policy disclosures">
        <p className="fg-disclaimer-copy">
          <strong>Transparent GST &amp; RTO pricing:</strong> Car + Licence (₹10,500) separates
          FirstGear’s taxable training fee (₹9,000 + applicable GST) from the pass-through
          government RTO fee (₹1,500 at 0% GST). Split payments accepted via Cash, Card, or UPI
          (50% on joining, balance before test). Lessons run 6 AM–8 PM daily; cancel free ≥3 hours
          ahead (&lt;3h counts as used). Extra lessons ₹450 each. Woman instructors available on
          request.
        </p>
        <button
          type="button"
          className="fg-utility-link fg-disclaimer-link"
          onClick={() =>
            onAction('fee breakdown')
          }
        >
          See full fee breakdown
        </button>
      </div>
    </section>
  );
}
