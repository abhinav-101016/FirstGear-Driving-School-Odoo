import React, { useCallback, useEffect, useState } from 'react';
import Header from './components/Header.jsx';
import HeroSplit from './components/HeroSplit.jsx';
import QuickActions from './components/QuickActions.jsx';
import ServiceCards from './components/ServiceCards.jsx';
import TrustBand from './components/TrustBand.jsx';
import AppSpotlight from './components/AppSpotlight.jsx';
import KpiStrip from './components/KpiStrip.jsx';
import Footer from './components/Footer.jsx';
import FloatingActions from './components/FloatingActions.jsx';
import PortalModals from './components/PortalModals.jsx';
import RoleWorkspace from './components/RoleWorkspace.jsx';
import { checkGatewayHealth } from './lib/api.js';
import { getRoleConfig, isModalAllowedForRole } from './lib/roleConfig.js';

function resolveModalFromMessage(message) {
  const m = String(message || '').toLowerCase();
  if (m.includes('breakdown') || m.includes('fine') || m.includes('swap') || m.includes('car 7')) {
    return { type: 'breakdown' };
  }
  if (m.includes('mock test') || (m.includes('rto') && (m.includes('date') || m.includes('tracker') || m.includes('pipeline')))) {
    return { type: 'rto' };
  }
  if (m.includes('gst') || m.includes('invoice') || m.includes('fee breakdown') || m.includes('billing') || m.includes('split payment')) {
    return { type: 'gst' };
  }
  if (m.includes('chat') || m.includes('help and support') || m.includes('support')) {
    return { type: 'chat' };
  }
  if (m.includes('account') || m.includes('analytics') || m.includes('operational metrics') || m.includes('pass rate') || m.includes('staff') || m.includes('admin')) {
    return { type: 'login' };
  }
  if (m.includes('two-wheeler') || m.includes('scooter')) {
    return { type: 'booking', courseCode: 'TWO_WHEELER', mode: 'register' };
  }
  if (m.includes('refresher')) {
    return { type: 'booking', courseCode: 'REFRESHER', mode: 'register' };
  }
  if (m.includes('trial') || m.includes('extra lesson')) {
    return { type: 'booking', courseCode: 'TRIAL', mode: 'register' };
  }
  if (m.includes('car learner')) {
    return { type: 'booking', courseCode: 'CAR_LEARNER', mode: 'register' };
  }
  if (m.includes('car + licence') || m.includes('book') || m.includes('slot') || m.includes('enroll') || m.includes('corporate') || m.includes('lead') || m.includes('reschedule')) {
    return { type: 'booking', courseCode: 'CAR_PLUS_LICENCE', mode: 'register' };
  }
  return null;
}

export default function App() {
  const [segment, setSegment] = useState('personal');
  const [authUser, setAuthUser] = useState(null);
  const [showLandingView, setShowLandingView] = useState(false);
  const [activeTab, setActiveTab] = useState(null);
  const [activeModal, setActiveModal] = useState(null);
  const [gatewayOnline, setGatewayOnline] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    let mounted = true;
    checkGatewayHealth().then((res) => {
      if (mounted) setGatewayOnline(res.online);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const id = setTimeout(() => setToast(''), 3400);
    return () => clearTimeout(id);
  }, [toast]);

  const handleOpenModal = useCallback(
    (modalSpec) => {
      if (!modalSpec) return;
      if (authUser && !isModalAllowedForRole(modalSpec.type, authUser.role)) {
        return; // Strictly block unauthorized modal opens
      }
      setActiveModal(modalSpec);
    },
    [authUser]
  );

  const handleAction = useCallback(
    (message) => {
      const target = resolveModalFromMessage(message);
      if (target) {
        handleOpenModal(target);
      } else if (message) {
        setToast(message);
      }
    },
    [handleOpenModal]
  );

  const handleLogin = (userObj) => {
    const cfg = getRoleConfig(userObj.role);
    setAuthUser(userObj);
    setActiveTab(cfg.workspaceTabs[0].id);
    setShowLandingView(false);
    setActiveModal(null);
    setToast(`Signed in as ${userObj.name} (${cfg.label}).`);
  };

  const handleLogout = () => {
    setAuthUser(null);
    setShowLandingView(false);
    setActiveTab(null);
    setActiveModal(null);
    setToast('Signed out.');
  };

  const handleSelectNavTab = (tabId) => {
    if (!authUser) return;
    setShowLandingView(false);
    setActiveTab(tabId);
  };

  const handleToggleSegment = () => {
    setSegment((prev) => {
      const next = prev === 'personal' ? 'corporate' : 'personal';
      setToast(
        next === 'corporate'
          ? 'Switched to Corporate & Fleet view.'
          : 'Switched to Personal Learners view.'
      );
      return next;
    });
  };

  const isPublicView = !authUser || showLandingView;

  return (
    <>
      <Header
        segment={segment}
        authUser={authUser}
        showLandingView={showLandingView}
        onToggleSegment={handleToggleSegment}
        onSelectNavTab={handleSelectNavTab}
        onOpenModal={handleOpenModal}
        onToggleHomeView={() => setShowLandingView((prev) => !prev)}
        onLogout={handleLogout}
        onAction={handleAction}
      />

      <main>
        {isPublicView ? (
          <>
            <HeroSplit segment={segment} onAction={handleAction} />
            <QuickActions segment={segment} onAction={handleAction} />
            <ServiceCards segment={segment} onAction={handleAction} />
            <TrustBand onAction={handleAction} />
            <AppSpotlight onAction={handleAction} />
            <KpiStrip onAction={handleAction} />
          </>
        ) : (
          <RoleWorkspace
            authUser={authUser}
            activeTab={activeTab}
            gatewayOnline={gatewayOnline}
            onSelectTab={setActiveTab}
            onOpenModal={handleOpenModal}
            onProfileComplete={() =>
              setAuthUser((prev) => (prev ? { ...prev, profileComplete: true } : prev))
            }
            onNotify={setToast}
          />
        )}
      </main>

      <Footer authUser={authUser} onAction={handleAction} />
      <FloatingActions
        authUser={authUser}
        onOpenModal={handleOpenModal}
        onAction={handleAction}
      />

      <PortalModals
        activeModal={activeModal}
        authUser={authUser}
        gatewayOnline={gatewayOnline}
        onLogin={handleLogin}
        onClose={() => setActiveModal(null)}
        onNotify={setToast}
      />

      {toast && (
        <div className="fg-toast" role="status" aria-live="polite">
          <span className="fg-toast-dot" aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}
    </>
  );
}
