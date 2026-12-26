import React, { useState } from 'react';
import { LogOut, Menu, User, X } from 'lucide-react';

const PUBLIC_NAV_ITEMS = [
  { label: 'Courses', href: '#courses' },
  { label: 'How It Works', href: '#journey' },
  { label: 'Features', href: '#features' },
  { label: 'FAQ', href: '#faq' },
  { label: 'Contact', href: '#contact' },
];

export default function Header({ authUser, onOpenModal, onToggleHomeView, onLogout }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="fg-header" role="banner">
      <div className="fg-main-nav-inner">
        <div className="fg-nav-left">
          <a href="#top" className="fg-logo" aria-label="FirstGear Driving School Home">
            <span className="fg-logo-mark" aria-hidden="true">FG</span>
            <span className="fg-logo-text">FIRSTGEAR</span>
          </a>

          <nav className="fg-nav-links" aria-label="Primary navigation">
            {PUBLIC_NAV_ITEMS.map((item) => (
              <a key={item.href} href={item.href} className="fg-nav-link">
                {item.label}
              </a>
            ))}
          </nav>
        </div>

        <div className="fg-nav-right">
          {authUser ? (
            <>
              <button type="button" className="fg-nav-cta" onClick={onToggleHomeView}>
                <User size={15} />
                <span>My Workspace</span>
              </button>
              <button type="button" className="fg-nav-login" onClick={onLogout}>
                <LogOut size={16} />
                <span>Sign out</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="fg-nav-login"
                onClick={() => onOpenModal({ type: 'login' })}
              >
                <User size={16} />
                <span>Sign in</span>
              </button>
              <button
                type="button"
                className="fg-nav-cta"
                onClick={() => onOpenModal({ type: 'signup' })}
              >
                Get Started
              </button>
            </>
          )}

          <button
            type="button"
            className="fg-mobile-toggle"
            aria-label="Toggle menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav className="fg-mobile-menu" aria-label="Mobile navigation">
          {PUBLIC_NAV_ITEMS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="fg-mobile-link"
              onClick={() => setMobileOpen(false)}
            >
              {item.label}
            </a>
          ))}
          {authUser ? (
            <button
              type="button"
              className="fg-mobile-link"
              onClick={() => {
                setMobileOpen(false);
                onToggleHomeView();
              }}
            >
              My Workspace
            </button>
          ) : (
            <>
              <button
                type="button"
                className="fg-mobile-link"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenModal({ type: 'login' });
                }}
              >
                Sign in
              </button>
              <button
                type="button"
                className="fg-mobile-link"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenModal({ type: 'signup' });
                }}
              >
                Get Started
              </button>
            </>
          )}
        </nav>
      )}
    </header>
  );
}
