import React, { useCallback, useEffect, useState } from 'react';
import Header from './components/Header.jsx';
import HeroSplit from './components/HeroSplit.jsx';
import ServiceCards from './components/ServiceCards.jsx';
import TrustBand from './components/TrustBand.jsx';
import Footer from './components/Footer.jsx';
import {
  FaqSection,
  FeatureShowcase,
  JourneySection,
  StatsBand,
} from './components/LandingSections.jsx';
import PortalModals from './components/PortalModals.jsx';
import AdminDashboard from './components/AdminDashboard.jsx';
import FleetDashboard from './components/FleetDashboard.jsx';
import OfficeStaffDashboard from './components/OfficeStaffDashboard.jsx';
import InstructorDashboard from './components/InstructorDashboard.jsx';
import UserDashboard from './components/UserDashboard.jsx';
import RoleWorkspace from './components/RoleWorkspace.jsx';
import {
  checkGatewayHealth,
  clearStoredSession,
  fetchCurrentUser,
  getStoredSession,
  logoutUser,
} from './lib/api.js';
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
    const session = getStoredSession();
    if (session?.accessToken) {
      fetchCurrentUser()
        .then((user) => {
          if (!mounted || !user) return;
          const cfg = getRoleConfig(user.role);
          if (!cfg) return;
          setAuthUser({
            id: user.id || user.userId,
            name: user.fullName || user.name || user.email,
            email: user.email,
            phone: user.phone || '',
            loginId: user.loginId || '',
            role: user.role,
            linkedLearnerId: user.linkedLearnerId || (user.linkedLearnerIds && user.linkedLearnerIds[0]) || null,
            mustChangePassword: Boolean(user.mustChangePassword),
            profileComplete: user.profileComplete !== false,
          });
          setActiveTab(user.role === 'INSTRUCTOR' && user.mustChangePassword ? 'profile' : cfg.workspaceTabs[0].id);
        })
        .catch(() => {
          clearStoredSession();
        });
    }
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
    if (!cfg) {
      setToast(`Unsupported role: ${userObj.role}`);
      return;
    }
    setAuthUser(userObj);
    setActiveTab(userObj.role === 'INSTRUCTOR' && userObj.mustChangePassword ? 'profile' : cfg.workspaceTabs[0].id);
    setShowLandingView(false);
    setActiveModal(null);
    setToast(`Signed in as ${userObj.name} (${cfg.label}).`);
  };

  const handleLogout = async () => {
    await logoutUser();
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
      {isPublicView ? (
        <>
          <Header
            authUser={authUser}
            onOpenModal={handleOpenModal}
            onToggleHomeView={() => setShowLandingView((prev) => !prev)}
            onLogout={handleLogout}
          />
          <main id="top">
            <HeroSplit
              segment={segment}
              onAction={handleAction}
            />
            <StatsBand />
            <div id="courses">
              <ServiceCards segment={segment} onAction={handleAction} />
            </div>
            <JourneySection />
            <FeatureShowcase />
            <TrustBand />
            <FaqSection />
          </main>
          <Footer />
        </>
      ) : authUser.role === 'ADMIN' ? (
        <AdminDashboard
          key={authUser.id}
          authUser={authUser}
          activeTab={activeTab}
          gatewayOnline={gatewayOnline}
          onSelectTab={setActiveTab}
          onGoHome={() => setShowLandingView(true)}
          onLogout={handleLogout}
          onNotify={setToast}
        />
      ) : authUser.role === 'FLEET_STAFF' ? (
        <FleetDashboard
          key={authUser.id}
          authUser={authUser}
          activeTab={activeTab}
          gatewayOnline={gatewayOnline}
          onSelectTab={setActiveTab}
          onGoHome={() => setShowLandingView(true)}
          onLogout={handleLogout}
          onNotify={setToast}
        />
      ) : authUser.role === 'OFFICE_STAFF' || authUser.role === 'FIELD_STAFF' ? (
        <OfficeStaffDashboard
          key={authUser.id}
          authUser={authUser}
          activeTab={activeTab}
          gatewayOnline={gatewayOnline}
          onSelectTab={setActiveTab}
          onUpdateUser={(patch) => setAuthUser((prev) => (prev ? { ...prev, ...patch } : prev))}
          onGoHome={() => setShowLandingView(true)}
          onLogout={handleLogout}
          onNotify={setToast}
        />
      ) : authUser.role === 'INSTRUCTOR' ? (
        <InstructorDashboard
          key={authUser.id}
          authUser={authUser}
          activeTab={activeTab}
          gatewayOnline={gatewayOnline}
          onSelectTab={setActiveTab}
          onUpdateUser={(patch) => setAuthUser((prev) => (prev ? { ...prev, ...patch } : prev))}
          onGoHome={() => setShowLandingView(true)}
          onLogout={handleLogout}
          onNotify={setToast}
        />
      ) : ['SELF', 'PARENT', 'CHILD'].includes(authUser.role) ? (
        <UserDashboard
          key={authUser.id}
          authUser={authUser}
          activeTab={activeTab}
          gatewayOnline={gatewayOnline}
          onSelectTab={setActiveTab}
          onUpdateUser={(patch) => setAuthUser((prev) => (prev ? { ...prev, ...patch } : prev))}
          onGoHome={() => setShowLandingView(true)}
          onLogout={handleLogout}
          onNotify={setToast}
        />
      ) : (
        <RoleWorkspace
          key={authUser.id}
          authUser={authUser}
          activeTab={activeTab}
          gatewayOnline={gatewayOnline}
          onSelectTab={setActiveTab}
          onOpenModal={handleOpenModal}
          onGoHome={() => setShowLandingView(true)}
          onLogout={handleLogout}
          onNotify={setToast}
        />
      )}

      <PortalModals
        activeModal={activeModal}
        authUser={authUser}
        gatewayOnline={gatewayOnline}
        onLogin={handleLogin}
        onSwitchModal={handleOpenModal}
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
