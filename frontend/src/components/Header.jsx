import React, { useState } from 'react';
import { LogOut, Menu, User, X } from 'lucide-react';
import { getRoleConfig } from '../lib/roleConfig.js';

const PUBLIC_NAV_ITEMS = [
  { label: 'Courses', href: '#courses' },
  { label: 'Scheduling', href: '#scheduling' },
  { label: 'Fleet & Safety', href: '#fleet' },
  { label: 'RTO & Mock Tests', href: '#rto' },
  { label: 'Billing & GST', href: '#billing' },
  { label: 'Locations', href: '#locations' },
];

export default function Header({
  segment,
  authUser,
  showLandingView,
  onToggleSegment,
  onSelectNavTab,
  onOpenModal,
  onToggleHomeView,
  onLogout,
  onAction,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const roleCfg = authUser ? getRoleConfig(authUser.role) : null;

  const showBreakdown = !roleCfg || roleCfg.urgentLinks.breakdown;
  const showReschedule = !roleCfg || roleCfg.urgentLinks.reschedule;
  const showSupport = !roleCfg || roleCfg.urgentLinks.support;

  const urgentLinks = [
    showBreakdown && {
      key: 'breakdown',
      label: 'Report a breakdown',
      onClick: () =>
        roleCfg
          ? onOpenModal({ type: 'breakdown', initialTab: 'breakdown' })
          : onAction('breakdown'),
    },
    showReschedule && {
      key: 'reschedule',
      label: 'Urgent reschedule',
      onClick: () =>
        roleCfg
          ? onSelectNavTab('schedule')
          : onAction('Urgent reschedule — free ≥3h before lesson start (3-hour rule).'),
    },
    showSupport && {
      key: 'support',
      label: 'Help and support',
      onClick: () =>
        roleCfg ? onOpenModal({ type: 'chat' }) : onAction('help and support'),
    },
  ].filter(Boolean);

  return (
    <header className="fg-header" role="banner">
      {/* Tier 1: Top Utility Strip (low visual weight) */}
      <div className="fg-utility-strip">
        <div className="fg-utility-inner">
          <div className="fg-segment-prompt">
            {authUser ? (
              <>
                <span>
                  Signed in as <strong>{authUser.name}</strong> ({roleCfg.label})
                </span>
                <span className="fg-utility-pipe" aria-hidden="true" />
                <button
                  type="button"
                  className="fg-utility-link"
                  onClick={onToggleHomeView}
                >
                  {showLandingView ? 'Go to My Workspace' : 'Back to Home'}
                </button>
              </>
            ) : (
              <>
                <span>
                  {segment === 'personal'
                    ? 'Training a team or fleet?'
                    : 'Learning for yourself or family?'}
                </span>
                <button
                  type="button"
                  className="fg-utility-link"
                  onClick={onToggleSegment}
                >
                  {segment === 'personal'
                    ? 'Switch to Corporate & Fleet'
                    : 'Switch to Personal Learners'}
                </button>
              </>
            )}
          </div>

          <nav className="fg-utility-actions" aria-label="Urgent and support links">
            {urgentLinks.map((link, idx) => (
              <React.Fragment key={link.key}>
                {idx > 0 && <span className="fg-utility-pipe" aria-hidden="true" />}
                <button
                  type="button"
                  className="fg-utility-link"
                  onClick={link.onClick}
                >
                  {link.label}
                </button>
              </React.Fragment>
            ))}
          </nav>
        </div>
      </div>

      {/* Tier 2: Main Navigation Row (high visual weight, no dropdown chevrons) */}
      <div className="fg-main-nav-inner">
        <div className="fg-nav-left">
          <a
            href="#top"
            className="fg-logo"
            aria-label="FirstGear Driving School Home"
            onClick={(e) => {
              if (authUser && !showLandingView) {
                e.preventDefault();
                onToggleHomeView();
              }
            }}
          >
            <svg
              className="fg-logo-mark"
              viewBox="0 0 32 32"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <rect x="2" y="2" width="28" height="28" rx="7" fill="#0A111F" />
              <circle cx="16" cy="16" r="7.5" stroke="#FFD200" strokeWidth="2.6" />
              <path
                d="M16 8.5V16M16 16L10.5 19.5M16 16L21.5 19.5"
                stroke="#FFD200"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>
            <span className="fg-logo-text">FirstGear</span>
          </a>

          <nav aria-label="Primary navigation">
            <ul className="fg-nav-links">
              {roleCfg
                ? roleCfg.navLinks.map((item) => (
                    <li key={item.label}>
                      <button
                        type="button"
                        className="fg-nav-link"
                        style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
                        onClick={() => {
                          if (item.modal) {
                            onOpenModal(item.modal);
                          } else {
                            onSelectNavTab(item.tab);
                          }
                        }}
                      >
                        {item.label}
                      </button>
                    </li>
                  ))
                : PUBLIC_NAV_ITEMS.map((item) => (
                    <li key={item.label}>
                      <a href={item.href} className="fg-nav-link">
                        {item.label}
                      </a>
                    </li>
                  ))}
            </ul>
          </nav>
        </div>

        <div className="fg-nav-right">
          <span className="fg-nav-divider" aria-hidden="true" />
          {authUser ? (
            <button
              type="button"
              className="fg-account-btn"
              onClick={onLogout}
              aria-label={`Logout ${authUser.name}`}
            >
              <LogOut size={19} strokeWidth={2.2} aria-hidden="true" />
              <span>Logout</span>
            </button>
          ) : (
            <button
              type="button"
              className="fg-account-btn"
              onClick={() => onOpenModal({ type: 'login' })}
            >
              <User size={20} strokeWidth={2} aria-hidden="true" />
              <span>Account</span>
            </button>
          )}

          <button
            type="button"
            className="fg-mobile-toggle"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Drawer */}
      <div className={`fg-mobile-drawer ${mobileOpen ? 'is-open' : ''}`}>
        <ul className="fg-mobile-links">
          {roleCfg
            ? roleCfg.navLinks.map((item) => (
                <li key={item.label}>
                  <button
                    type="button"
                    style={{
                      display: 'block',
                      width: '100%',
                      textAlign: 'left',
                      padding: '10px 4px',
                      fontSize: '1rem',
                      fontWeight: 700,
                      background: 'none',
                      border: 'none',
                      borderBottom: '1px solid rgba(10, 17, 31, 0.12)',
                      cursor: 'pointer',
                    }}
                    onClick={() => {
                      setMobileOpen(false);
                      if (item.modal) {
                        onOpenModal(item.modal);
                      } else {
                        onSelectNavTab(item.tab);
                      }
                    }}
                  >
                    {item.label}
                  </button>
                </li>
              ))
            : PUBLIC_NAV_ITEMS.map((item) => (
                <li key={item.label}>
                  <a href={item.href} onClick={() => setMobileOpen(false)}>
                    {item.label}
                  </a>
                </li>
              ))}
        </ul>
      </div>
    </header>
  );
}
