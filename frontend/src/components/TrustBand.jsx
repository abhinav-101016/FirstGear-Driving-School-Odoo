import React from 'react';
import { CheckCircle2, Star } from 'lucide-react';

export default function TrustBand({ onAction }) {
  return (
    <section className="fg-band fg-band-canvas fg-trust-band" aria-label="Learner ratings and trust">
      <div className="fg-container fg-trust-inner">
        <div className="fg-trust-badge-row">
          <span className="fg-trust-score-label">Rated Excellent</span>
          <div className="fg-stars" aria-label="4.8 out of 5 stars">
            {[0, 1, 2, 3, 4].map((idx) => (
              <span key={idx} className="fg-star-box" aria-hidden="true">
                <Star size={16} fill="#FFD200" stroke="#0A111F" strokeWidth={1.8} />
              </span>
            ))}
          </div>
          <span className="fg-trust-score-num">4.8 / 5</span>
        </div>

        <p className="fg-trust-summary">
          Based on <strong>1,420+ verified Pune learners</strong> who completed Car Learner,
          Car + Licence, or Two-Wheeler training and shared post-test feedback.
        </p>

        <div className="fg-trust-meta">
          <span className="fg-trust-verified">
            <CheckCircle2 size={15} strokeWidth={2.2} aria-hidden="true" />
            Verified post-RTO pass reviews
          </span>
          <span className="fg-trust-sep" aria-hidden="true">
            |
          </span>
          <button
            type="button"
            className="fg-inline-verify"
            onClick={() =>
              onAction('pass rate analytics')
            }
          >
            See how pass rates are measured
          </button>
        </div>
      </div>
    </section>
  );
}
