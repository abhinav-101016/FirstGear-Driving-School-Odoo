import React from 'react';

export default function Footer() {
  return (
    <footer id="contact" className="fg-lp-footer" role="contentinfo">
      <div className="fg-lp-footer-inner">
        <div className="fg-lp-footer-grid">
          <div className="fg-lp-footer-brand">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 9,
                  background: '#EA580C',
                  color: '#FFFFFF',
                  display: 'grid',
                  placeItems: 'center',
                  fontWeight: 800,
                  fontSize: 14,
                }}
              >
                FG
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-wordmark)',
                  fontSize: 22,
                  fontWeight: 800,
                  letterSpacing: '0.04em',
                }}
              >
                FIRSTGEAR
              </span>
            </div>
            <p>
              Pune’s digital-first driving school — dual-control cars, certified instructors,
              conflict-free scheduling, and end-to-end RTO assistance.
            </p>
          </div>

          <div className="fg-lp-footer-col">
            <h4>Courses</h4>
            <ul>
              <li><a href="#courses">Car Learner (₹7,500)</a></li>
              <li><a href="#courses">Car + Licence (₹10,500)</a></li>
              <li><a href="#courses">Two-Wheeler (₹3,500)</a></li>
              <li><a href="#courses">Refresher (₹700)</a></li>
            </ul>
          </div>

          <div className="fg-lp-footer-col">
            <h4>Explore</h4>
            <ul>
              <li><a href="#journey">How It Works</a></li>
              <li><a href="#features">Platform Features</a></li>
              <li><a href="#faq">FAQ</a></li>
            </ul>
          </div>

          <div className="fg-lp-footer-col">
            <h4>Contact</h4>
            <ul>
              <li>FC Road, Shivajinagar, Pune</li>
              <li>Open daily · 6:00 AM – 8:00 PM</li>
              <li>hello@firstgear.in</li>
              <li>+91 98000 00001</li>
            </ul>
          </div>
        </div>

        <div className="fg-lp-footer-bottom">
          <span>© 2026 FirstGear Driving School Pvt. Ltd., Pune</span>
          <span>All training vehicles are dual-control &amp; RTO compliant.</span>
        </div>
      </div>
    </footer>
  );
}
