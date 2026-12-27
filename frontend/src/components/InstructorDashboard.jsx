import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  LogOut,
  Menu,
  RefreshCw,
  Search,
  UserCog,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import PasswordInput from './PasswordInput.jsx';
import CourseBuilderPanel from './CourseBuilderPanel.jsx';
import EmptyState from './EmptyState.jsx';
import {
  changePassword,
  completeSlot,
  dispatchBreakdownSwap,
  fileToDocumentPayload,
  getLearnerProgress,
  getMyInstructorProfile,
  listInstructorPayouts,
  listSlots,
  listVehicles,
  logLessonProgress,
  updateMyInstructorProfile,
  uploadUserDocument,
} from '../lib/api.js';

const INSTRUCTOR_TABS = [
  { id: 'schedule', label: 'My Schedule', icon: Calendar },
  { id: 'courses', label: 'Course Builder', icon: BookOpen },
  { id: 'skills', label: 'Skill Logger', icon: ClipboardCheck },
  { id: 'breakdown', label: 'Breakdowns', icon: Wrench },
  { id: 'payout', label: 'Payouts', icon: Wallet },
  { id: 'profile', label: 'Profile & Password', icon: UserCog },
];

const CORE_SKILLS = [
  { key: 'steering', label: 'Steering & lane control' },
  { key: 'clutch_brake', label: 'Clutch & brake control' },
  { key: 'gear_shifting', label: 'Gear shifting' },
  { key: 'reverse_parking', label: 'Reverse parking' },
  { key: 'hill_start', label: 'Hill start' },
  { key: 'traffic_awareness', label: 'Traffic awareness' },
  { key: 'signalling', label: 'Indicators & mirrors' },
  { key: 'road_signs', label: 'Road signs' },
];

function fmtInr(val) {
  return `₹${Number(val || 0).toLocaleString('en-IN')}`;
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function shortDate(d) {
  if (!d) return '—';
  return String(d).slice(0, 10);
}

function initials(name = '') {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('') || 'IN'
  );
}

function defaultSkillRatings() {
  return CORE_SKILLS.reduce((acc, s) => {
    acc[s.key] = { rating: 3, status: 'PRACTICING' };
    return acc;
  }, {});
}

export default function InstructorDashboard({
  authUser,
  activeTab,
  gatewayOnline,
  onSelectTab,
  onUpdateUser,
  onGoHome,
  onLogout,
  onNotify,
}) {
  const defaultTab = authUser.mustChangePassword ? 'profile' : 'schedule';
  const tab = INSTRUCTOR_TABS.some((t) => t.id === activeTab) ? activeTab : defaultTab;
  const currentTab = INSTRUCTOR_TABS.find((t) => t.id === tab);

  const [loading, setLoading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [banner, setBanner] = useState(null);

  // Schedule
  const [slots, setSlots] = useState([]);
  const [dateFilter, setDateFilter] = useState('');

  // Skill Logger + Shared Progress Lookup
  const [skillSlotId, setSkillSlotId] = useState('');
  const [skillMeta, setSkillMeta] = useState({
    learnerId: '',
    learnerName: '',
    lessonDate: todayStr(),
    overallRating: 3,
    notes: '',
    nextFocus: '',
  });
  const [skillRatings, setSkillRatings] = useState(defaultSkillRatings);
  const [lookupLearnerId, setLookupLearnerId] = useState('');
  const [learnerProgress, setLearnerProgress] = useState(null);

  // Breakdown
  const [vehicles, setVehicles] = useState([]);
  const [bdForm, setBdForm] = useState({
    vehicleId: '',
    date: todayStr(),
    reason: '',
    odometerKm: '',
    estimatedCostInr: 0,
  });

  // Payouts
  const [payouts, setPayouts] = useState([]);
  const [payoutBlockedReason, setPayoutBlockedReason] = useState('');

  // Profile & Password
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [profileForm, setProfileForm] = useState({
    fullName: authUser.name || '',
    phone: authUser.phone || '',
    email: authUser.email || '',
    gender: 'MALE',
    dateOfBirth: '',
    address: '',
    emergencyContact: '',
    licenceNumber: '',
    licenceExpiry: '',
    experienceYears: 2,
    shift: 'MORNING',
    vehicleSpecialization: 'CAR',
  });
  const [licenceFile, setLicenceFile] = useState(null);
  const [idProofFile, setIdProofFile] = useState(null);

  const loadData = useCallback(async (opts = {}) => {
    setLoading(true);
    if (!opts.preserveBanner) setBanner(null);
    try {
      if (tab === 'schedule') {
        const res = await listSlots(dateFilter ? { date: dateFilter } : {});
        setSlots(res?.data || []);
      } else if (tab === 'skills') {
        const res = await listSlots();
        const list = res?.data || [];
        setSlots(list);
      } else if (tab === 'breakdown') {
        const res = await listVehicles();
        const list = res?.data || [];
        setVehicles(list);
        if (list.length && !bdForm.vehicleId) {
          setBdForm((p) => ({ ...p, vehicleId: list[0].vehicle_id }));
        }
      } else if (tab === 'payout') {
        setPayoutBlockedReason('');
        try {
          const res = await listInstructorPayouts();
          setPayouts(res?.payouts || []);
        } catch (err) {
          if (err.status === 403) {
            setPayoutBlockedReason(err.message || 'Change your temporary password first to view payouts.');
          } else {
            throw err;
          }
        }
      } else if (tab === 'profile') {
        const res = await getMyInstructorProfile().catch(() => null);
        const prof = res?.data || res?.profile || null;
        if (prof) {
          setProfileForm((p) => ({
            ...p,
            fullName: prof.full_name || prof.fullName || p.fullName,
            phone: prof.phone || p.phone,
            email: prof.email || p.email,
            gender: prof.gender || p.gender,
            dateOfBirth: shortDate(prof.date_of_birth || prof.dateOfBirth) === '—' ? '' : shortDate(prof.date_of_birth || prof.dateOfBirth),
            address: prof.address || '',
            emergencyContact: prof.emergency_contact || prof.emergencyContact || '',
            licenceNumber: prof.licence_number || prof.licenceNumber || '',
            licenceExpiry: shortDate(prof.licence_expiry || prof.licenceExpiry) === '—' ? '' : shortDate(prof.licence_expiry || prof.licenceExpiry),
            experienceYears: prof.experience_years ?? prof.experienceYears ?? 0,
            shift: prof.shift || p.shift,
            vehicleSpecialization: prof.vehicle_specialization || prof.vehicleSpecialization || p.vehicleSpecialization,
          }));
        }
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to load data.' });
    } finally {
      setLoading(false);
    }
  }, [tab, dateFilter, bdForm.vehicleId]);

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // Keep authUser.profileComplete in sync with onboarding.instructor_profiles
  useEffect(() => {
    if (authUser.profileComplete !== false) return;
    getMyInstructorProfile()
      .then((res) => {
        const prof = res?.data || res?.profile || null;
        if (prof?.profile_complete || prof?.profileComplete) {
          onUpdateUser?.({ profileComplete: true });
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser.id, authUser.profileComplete]);

  // --- Handlers ---
  const handleCompleteSlot = async (slotId) => {
    setBanner(null);
    try {
      await completeSlot(slotId, 'Completed by instructor');
      onNotify?.('Lesson marked completed.');
      loadData({ preserveBanner: true });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleSelectSlotForSkills = (slotId) => {
    setSkillSlotId(slotId);
    const match = slots.find((s) => s.id === slotId);
    if (match) {
      setSkillMeta((p) => ({
        ...p,
        learnerId: match.learner_id || '',
        learnerName: match.learner_name || '',
        lessonDate: shortDate(match.slot_date) === '—' ? todayStr() : shortDate(match.slot_date),
      }));
    }
  };

  const handleLogSkills = async (e) => {
    e.preventDefault();
    if (!skillSlotId.trim()) {
      setBanner({ type: 'error', text: 'Select a lesson slot or paste a Slot ID.' });
      return;
    }
    setBanner(null);
    try {
      const skills = CORE_SKILLS.map((s) => ({
        skill: s.key,
        rating: Number(skillRatings[s.key]?.rating || 3),
        status: skillRatings[s.key]?.status || 'PRACTICING',
      }));
      const nextFocusAreas = skillMeta.nextFocus
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
      await logLessonProgress(skillSlotId.trim(), {
        learnerId: skillMeta.learnerId.trim(),
        learnerName: skillMeta.learnerName.trim(),
        lessonDate: skillMeta.lessonDate,
        skills,
        overallRating: Number(skillMeta.overallRating),
        notes: skillMeta.notes.trim() || undefined,
        nextFocusAreas,
      });
      setBanner({ type: 'ok', text: `Saved skill progress for ${skillMeta.learnerName}.` });
      if (skillMeta.learnerId.trim()) {
        const res = await getLearnerProgress(skillMeta.learnerId.trim()).catch(() => null);
        setLearnerProgress(res?.data || null);
        setLookupLearnerId(skillMeta.learnerId.trim());
      }
      setSkillMeta((p) => ({ ...p, notes: '', nextFocus: '' }));
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleLookupProgress = async (e) => {
    e.preventDefault();
    if (!lookupLearnerId.trim()) return;
    setBanner(null);
    try {
      const res = await getLearnerProgress(lookupLearnerId.trim());
      setLearnerProgress(res?.data || null);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleReportBreakdown = async (e) => {
    e.preventDefault();
    if (!bdForm.vehicleId) return;
    setBanner(null);
    try {
      const payload = {
        date: bdForm.date,
        reason: bdForm.reason.trim() || 'Reported by instructor',
        estimatedCostInr: Number(bdForm.estimatedCostInr || 0),
      };
      if (bdForm.odometerKm !== '') payload.odometerKm = Number(bdForm.odometerKm);
      await dispatchBreakdownSwap(bdForm.vehicleId, payload);
      setBanner({
        type: 'ok',
        text: `Breakdown reported for ${bdForm.vehicleId}. Vehicle Manager & Scheduling notified.`,
      });
      setBdForm((p) => ({ ...p, reason: '', odometerKm: '', estimatedCostInr: 0 }));
      loadData({ preserveBanner: true });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (pwForm.newPassword.length < 8) {
      setBanner({ type: 'error', text: 'New password must be at least 8 characters.' });
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setBanner({ type: 'error', text: 'New passwords do not match.' });
      return;
    }
    setBanner(null);
    try {
      await changePassword(pwForm.currentPassword, pwForm.newPassword);
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      onUpdateUser?.({ mustChangePassword: false });
      setBanner({ type: 'ok', text: 'Password updated. All instructor features including Payouts are now unlocked.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setBanner(null);
    try {
      const payload = {
        fullName: profileForm.fullName.trim(),
        phone: profileForm.phone.trim(),
        email: profileForm.email.trim(),
        gender: profileForm.gender,
        address: profileForm.address.trim(),
        licenceNumber: profileForm.licenceNumber.trim(),
        licenceExpiry: profileForm.licenceExpiry,
        experienceYears: Number(profileForm.experienceYears || 0),
        shift: profileForm.shift,
        vehicleSpecialization: profileForm.vehicleSpecialization,
      };
      if (profileForm.dateOfBirth) payload.dateOfBirth = profileForm.dateOfBirth;
      if (profileForm.emergencyContact.trim()) payload.emergencyContact = profileForm.emergencyContact.trim();

      await updateMyInstructorProfile(payload);
      const targetUserId = authUser.userId || authUser.id;
      if (licenceFile && targetUserId) {
        const docPayload = await fileToDocumentPayload(licenceFile, 'DRIVING_LICENCE', {
          docNumber: payload.licenceNumber,
          expiryDate: payload.licenceExpiry,
        });
        await uploadUserDocument(targetUserId, docPayload);
      }
      if (idProofFile && targetUserId) {
        const idPayload = await fileToDocumentPayload(idProofFile, 'ID_PROOF');
        await uploadUserDocument(targetUserId, idPayload);
      }
      onUpdateUser?.({ profileComplete: true, name: payload.fullName });
      setBanner({
        type: 'ok',
        text: licenceFile ? 'Instructor profile and licence document saved.' : 'Instructor profile saved.',
      });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const scheduledCount = slots.filter((s) => s.status === 'SCHEDULED').length;
  const completedCount = slots.filter((s) => s.status === 'COMPLETED').length;
  const totalPayoutPaid = payouts
    .filter((p) => p.status === 'PAID')
    .reduce((sum, p) => sum + Number(p.netInr || 0), 0);
  const totalHoursLogged = payouts.reduce((sum, p) => sum + Number(p.totalHours || 0), 0);

  return (
    <div className="fg-ops">
      {/* Sidebar */}
      <aside className={`fg-ops-sb ${menuOpen ? 'is-open' : ''}`}>
        <div className="fg-ops-brand">
          <span className="fg-ops-mark">FG</span>
          <span className="fg-ops-wordmark">FIRSTGEAR</span>
          <span className="fg-ops-env">Inst.</span>
          <button
            type="button"
            className="fg-ops-menu-btn"
            aria-label="Toggle navigation menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>

        <nav className="fg-ops-nav" aria-label="Instructor navigation">
          <div className="fg-ops-nav-label">Instructor</div>
          {INSTRUCTOR_TABS.map((t) => {
            const Icon = t.icon;
            const needsAction =
              t.id === 'profile' && (authUser.mustChangePassword || !authUser.profileComplete);
            return (
              <button
                key={t.id}
                type="button"
                className={`fg-ops-nav-btn ${tab === t.id ? 'is-active' : ''}`}
                onClick={() => {
                  onSelectTab(t.id);
                  setMenuOpen(false);
                }}
              >
                <Icon size={15} />
                <span>{t.label}</span>
                {needsAction && (
                  <span
                    style={{
                      marginLeft: 'auto',
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: '#ea580c',
                    }}
                    title="Action required"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="fg-ops-sb-foot">
          <div className="fg-ops-user">
            <span className="fg-ops-avatar">{initials(authUser.name)}</span>
            <div style={{ minWidth: 0 }}>
              <div className="fg-ops-user-name">{authUser.name}</div>
              <div className="fg-ops-user-mail">{authUser.loginId || authUser.email}</div>
            </div>
          </div>
          <div className="fg-ops-sb-actions">
            <button type="button" className="fg-ops-sb-btn" onClick={onLogout}>
              <LogOut size={12} /> Sign out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="fg-ops-main">
        <header className="fg-ops-topbar">
          <div className="fg-ops-crumb">
            <span className="fg-ops-crumb-root">FirstGear Instructor</span>
            <span className="fg-ops-crumb-sep">/</span>
            <h1 className="fg-ops-crumb-cur">{currentTab?.label}</h1>
          </div>
          <div className="fg-ops-top-right">
            <span className={`fg-ops-status ${gatewayOnline ? 'is-live' : ''}`}>
              <span className="fg-ops-status-dot" />
              {gatewayOnline ? 'Live' : 'Offline'}
            </span>
            <button type="button" className="fg-ops-btn" onClick={() => loadData()} disabled={loading}>
              <RefreshCw size={13} />
              <span>{loading ? 'Syncing' : 'Refresh'}</span>
            </button>
          </div>
        </header>

        <main className="fg-ops-body">
          {(authUser.mustChangePassword || !authUser.profileComplete) && tab !== 'profile' && (
            <div className="fg-ops-alert is-profile">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <AlertTriangle size={18} color="#ea580c" />
                <span>
                  <strong>
                    {authUser.mustChangePassword
                      ? 'First login: change your temporary password to unlock payouts.'
                      : 'Complete your instructor profile (licence, shift & specialization).'}
                  </strong>
                </span>
              </div>
              <button
                type="button"
                className="fg-ops-btn is-primary is-sm"
                onClick={() => onSelectTab('profile')}
              >
                Open Profile &amp; Password
              </button>
            </div>
          )}

          {banner && (
            <div
              className={`fg-ops-alert ${
                banner.type === 'error' ? 'is-error' : banner.type === 'ok' ? 'is-ok' : ''
              }`}
              role="alert"
            >
              <AlertTriangle size={14} />
              <span>{banner.text}</span>
            </div>
          )}

          {/* ================= 1. MY SCHEDULE ================= */}
          {tab === 'schedule' && (
            <>
              <section className="fg-ops-strip">
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Assigned Slots</span>
                  <span className="fg-ops-cell-val">{slots.length}</span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Upcoming</span>
                  <span className="fg-ops-cell-val is-accent">{scheduledCount}</span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Completed</span>
                  <span className="fg-ops-cell-val">{completedCount}</span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Account Status</span>
                  <span className="fg-ops-cell-val is-sm">
                    {authUser.mustChangePassword ? 'Temp Password' : 'Active'}
                  </span>
                </div>
              </section>

              <div className="fg-ops-toolbar">
                <div className="fg-ops-toolbar-group">
                  <input
                    type="date"
                    className="fg-ops-input"
                    style={{ width: 160 }}
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value)}
                  />
                  <button type="button" className="fg-ops-btn" onClick={() => setDateFilter(todayStr())}>
                    Today
                  </button>
                  {dateFilter && (
                    <button type="button" className="fg-ops-btn" onClick={() => setDateFilter('')}>
                      Show All
                    </button>
                  )}
                  <button type="button" className="fg-ops-btn is-dark" onClick={() => loadData()}>
                    Apply
                  </button>
                </div>
              </div>

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Assigned Learners &amp; Lesson Slots</h2>
                  <span className="fg-ops-panel-meta">{slots.length} slots</span>
                </div>
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead>
                      <tr>
                        <th>Date / Time</th>
                        <th>Learner</th>
                        <th>Vehicle</th>
                        <th>Pick-Up</th>
                        <th>Status</th>
                        <th className="is-r">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {slots.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="fg-ops-empty-row">
                            No lessons assigned yet.
                          </td>
                        </tr>
                      ) : (
                        slots.map((s) => (
                          <tr key={s.id}>
                            <td className="fg-ops-num">
                              <strong>{shortDate(s.slot_date)}</strong>{' '}
                              {String(s.start_time || '').slice(0, 5)}–{String(s.end_time || '').slice(0, 5)}
                            </td>
                            <td>
                              <strong>{s.learner_name || s.learner_id}</strong>
                              <div className="fg-ops-panel-meta">{s.slot_type}</div>
                            </td>
                            <td className="fg-ops-mono">{s.vehicle_id}</td>
                            <td>{s.pickup_required ? (s.pickup_address || 'Yes') : 'School'}</td>
                            <td>
                              <span
                                className={`fg-ops-tag ${
                                  s.status === 'COMPLETED'
                                    ? 'is-ok'
                                    : s.status === 'NEEDS_SUBSTITUTE'
                                    ? 'is-bad'
                                    : 'is-warn'
                                }`}
                              >
                                {s.status}
                              </span>
                            </td>
                            <td className="is-r">
                              <div className="fg-ops-toolbar-group" style={{ justifyContent: 'flex-end' }}>
                                {s.status === 'SCHEDULED' && (
                                  <button
                                    type="button"
                                    className="fg-ops-btn is-primary is-sm"
                                    onClick={() => handleCompleteSlot(s.id)}
                                  >
                                    <CheckCircle2 size={12} /> Complete
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="fg-ops-btn is-sm"
                                  onClick={() => {
                                    handleSelectSlotForSkills(s.id);
                                    onSelectTab('skills');
                                  }}
                                >
                                  Log Skills
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* ================= 2. POST-LESSON SKILL LOGGER ================= */}
          {tab === 'skills' && (
            <div className="fg-ops-2col">
              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Log Lesson Skills</h2>
                  <span className="fg-ops-panel-meta">Shared with parent &amp; substitute</span>
                </div>
                <div className="fg-ops-panel-body">
                  <form className="fg-ops-form-stack" onSubmit={handleLogSkills}>
                    <div className="fg-ops-field">
                      <label>Pick Assigned Slot (or paste Slot ID)</label>
                      <select
                        className="fg-ops-select"
                        value={slots.some((s) => s.id === skillSlotId) ? skillSlotId : ''}
                        onChange={(e) => handleSelectSlotForSkills(e.target.value)}
                      >
                        <option value="">Select slot...</option>
                        {slots.map((s) => (
                          <option key={s.id} value={s.id}>
                            {shortDate(s.slot_date)} {String(s.start_time || '').slice(0, 5)} — {s.learner_name || s.learner_id}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="fg-ops-form-grid is-2">
                      <div className="fg-ops-field">
                        <label>Slot ID *</label>
                        <input className="fg-ops-input" value={skillSlotId} onChange={(e) => setSkillSlotId(e.target.value)} required />
                      </div>
                      <div className="fg-ops-field">
                        <label>Lesson Date *</label>
                        <input type="date" className="fg-ops-input" value={skillMeta.lessonDate} onChange={(e) => setSkillMeta({ ...skillMeta, lessonDate: e.target.value })} required />
                      </div>
                    </div>
                    <div className="fg-ops-form-grid is-2">
                      <div className="fg-ops-field">
                        <label>Learner ID *</label>
                        <input className="fg-ops-input" value={skillMeta.learnerId} onChange={(e) => setSkillMeta({ ...skillMeta, learnerId: e.target.value })} required />
                      </div>
                      <div className="fg-ops-field">
                        <label>Learner Name *</label>
                        <input className="fg-ops-input" value={skillMeta.learnerName} onChange={(e) => setSkillMeta({ ...skillMeta, learnerName: e.target.value })} required />
                      </div>
                    </div>

                    <div style={{ border: '1px solid #e5e7eb', borderRadius: 6, overflow: 'hidden' }}>
                      <table className="fg-ops-table">
                        <thead>
                          <tr><th>Skill</th><th>Rating (1–5)</th><th>Status</th></tr>
                        </thead>
                        <tbody>
                          {CORE_SKILLS.map((sk) => (
                            <tr key={sk.key}>
                              <td>{sk.label}</td>
                              <td>
                                <select
                                  className="fg-ops-select"
                                  style={{ width: 64, height: 28 }}
                                  value={skillRatings[sk.key]?.rating ?? 3}
                                  onChange={(e) =>
                                    setSkillRatings({
                                      ...skillRatings,
                                      [sk.key]: { ...skillRatings[sk.key], rating: Number(e.target.value) },
                                    })
                                  }
                                >
                                  {[1, 2, 3, 4, 5].map((n) => (
                                    <option key={n} value={n}>{n} / 5</option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <select
                                  className="fg-ops-select"
                                  style={{ width: 128, height: 28 }}
                                  value={skillRatings[sk.key]?.status || 'PRACTICING'}
                                  onChange={(e) =>
                                    setSkillRatings({
                                      ...skillRatings,
                                      [sk.key]: { ...skillRatings[sk.key], status: e.target.value },
                                    })
                                  }
                                >
                                  <option value="NEEDS_WORK">NEEDS_WORK</option>
                                  <option value="PRACTICING">PRACTICING</option>
                                  <option value="CONFIDENT">CONFIDENT</option>
                                </select>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="fg-ops-form-grid is-2">
                      <div className="fg-ops-field">
                        <label>Overall Rating (1–5)</label>
                        <select className="fg-ops-select" value={skillMeta.overallRating} onChange={(e) => setSkillMeta({ ...skillMeta, overallRating: Number(e.target.value) })}>
                          {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} / 5</option>)}
                        </select>
                      </div>
                      <div className="fg-ops-field">
                        <label>Next Focus (comma-separated)</label>
                        <input className="fg-ops-input" placeholder="hill_start, reverse_parking" value={skillMeta.nextFocus} onChange={(e) => setSkillMeta({ ...skillMeta, nextFocus: e.target.value })} />
                      </div>
                    </div>
                    <div className="fg-ops-field">
                      <label>Notes</label>
                      <input className="fg-ops-input" placeholder="Steering solid; practice clutch hold on slope." value={skillMeta.notes} onChange={(e) => setSkillMeta({ ...skillMeta, notes: e.target.value })} />
                    </div>
                    <button type="submit" className="fg-ops-btn is-primary">Save Lesson Progress</button>
                  </form>
                </div>
              </div>

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">View Learner History</h2>
                  <form className="fg-ops-toolbar-group" onSubmit={handleLookupProgress}>
                    <input
                      className="fg-ops-input"
                      style={{ width: 170 }}
                      placeholder="Learner ID"
                      value={lookupLearnerId}
                      onChange={(e) => setLookupLearnerId(e.target.value)}
                    />
                    <button type="submit" className="fg-ops-btn is-sm">
                      <Search size={12} /> View
                    </button>
                  </form>
                </div>
                <div className="fg-ops-panel-body">
                  {!learnerProgress ? (
                    <div className="fg-ops-panel-meta">
                      Look up a learner to review skills logged by previous instructors before stepping in.
                    </div>
                  ) : (
                    <div className="fg-ops-form-stack">
                      <div>
                        <strong>Total logs:</strong> {learnerProgress.totalLessonsLogged ?? (learnerProgress.logs || []).length} ·{' '}
                        <strong>Avg rating:</strong> {learnerProgress.averageRating ?? '—'}
                      </div>
                      {(learnerProgress.logs || []).slice(0, 6).map((lg) => (
                        <div key={lg.id} style={{ borderTop: '1px solid #f3f4f6', paddingTop: 8 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <strong className="fg-ops-num">{shortDate(lg.lesson_date)}</strong>
                            <span className="fg-ops-tag">{lg.overall_rating}/5</span>
                          </div>
                          {lg.notes && <div className="fg-ops-panel-meta">{lg.notes}</div>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ================= 3. REPORT VEHICLE BREAKDOWN ================= */}
          {tab === 'breakdown' && (
            <div className="fg-ops-panel">
              <div className="fg-ops-panel-head">
                <h2 className="fg-ops-panel-title">Report Vehicle Breakdown</h2>
                <span className="fg-ops-panel-meta">Immediately alerts Vehicle Manager &amp; flags affected lessons</span>
              </div>
              <div className="fg-ops-panel-body">
                <form className="fg-ops-form-grid" onSubmit={handleReportBreakdown}>
                  <div className="fg-ops-field">
                    <label>Assigned Vehicle *</label>
                    <select className="fg-ops-select" value={bdForm.vehicleId} onChange={(e) => setBdForm({ ...bdForm, vehicleId: e.target.value })} required>
                      <option value="">Select vehicle...</option>
                      {vehicles.map((v) => (
                        <option key={v.vehicle_id} value={v.vehicle_id}>
                          {v.vehicle_id} — {v.label} ({v.status})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="fg-ops-field">
                    <label>Date *</label>
                    <input type="date" className="fg-ops-input" value={bdForm.date} onChange={(e) => setBdForm({ ...bdForm, date: e.target.value })} required />
                  </div>
                  <div className="fg-ops-field">
                    <label>Odometer (km)</label>
                    <input type="number" min="0" className="fg-ops-input" value={bdForm.odometerKm} onChange={(e) => setBdForm({ ...bdForm, odometerKm: e.target.value })} />
                  </div>
                  <div className="fg-ops-field">
                    <label>Est. Cost (₹)</label>
                    <input type="number" min="0" className="fg-ops-input" value={bdForm.estimatedCostInr} onChange={(e) => setBdForm({ ...bdForm, estimatedCostInr: e.target.value })} />
                  </div>
                  <div className="fg-ops-field" style={{ gridColumn: 'span 3' }}>
                    <label>Issue / Reason *</label>
                    <input className="fg-ops-input" placeholder="e.g. Car 7 won't start at learner gate" value={bdForm.reason} onChange={(e) => setBdForm({ ...bdForm, reason: e.target.value })} required />
                  </div>
                  <button type="submit" className="fg-ops-btn is-primary">Report Breakdown</button>
                </form>
              </div>
            </div>
          )}

          {/* ================= 4. HOURS & PAYOUTS ================= */}
          {tab === 'courses' && (
            <CourseBuilderPanel onBanner={setBanner} onNotify={onNotify} />
          )}

          {tab === 'payout' && (
            <>
              <section className="fg-ops-strip">
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Total Hours</span>
                  <span className="fg-ops-cell-val">{totalHoursLogged.toFixed(1)}h</span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Paid Out</span>
                  <span className="fg-ops-cell-val">{fmtInr(totalPayoutPaid)}</span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Records</span>
                  <span className="fg-ops-cell-val">{payouts.length}</span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Status</span>
                  <span className="fg-ops-cell-val is-sm">{payoutBlockedReason ? 'Locked' : 'Active'}</span>
                </div>
              </section>

              {payoutBlockedReason ? (
                <div className="fg-ops-alert">
                  <AlertTriangle size={14} />
                  <span>
                    {payoutBlockedReason}{' '}
                    <button type="button" className="fg-ops-btn is-sm" style={{ marginLeft: 8 }} onClick={() => onSelectTab('profile')}>
                      Change Password Now
                    </button>
                  </span>
                </div>
              ) : (
                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">My Payout History</h2>
                    <span className="fg-ops-panel-meta">Verified teaching hours</span>
                  </div>
                  <div className="fg-ops-table-wrap">
                    <table className="fg-ops-table">
                      <thead>
                        <tr><th>Period</th><th className="is-r">Hours</th><th className="is-r">Rate/hr</th><th className="is-r">Gross</th><th className="is-r">Deductions</th><th className="is-r">Net</th><th>Status</th></tr>
                      </thead>
                      <tbody>
                        {payouts.length === 0 ? (
                          <tr><td colSpan={7} className="fg-ops-empty-row"><EmptyState title="No payouts generated yet." hint="Completed teaching hours are tallied by Admin at the end of each cycle." /></td></tr>
                        ) : (
                          payouts.map((p) => (
                            <tr key={p.id}>
                              <td className="fg-ops-num">{p.periodStart} → {p.periodEnd}</td>
                              <td className="is-r">{p.totalHours}h</td>
                              <td className="is-r">{fmtInr(p.hourlyRateInr)}</td>
                              <td className="is-r">{fmtInr(p.grossInr)}</td>
                              <td className="is-r">{fmtInr(p.deductionsInr)}</td>
                              <td className="is-r"><strong>{fmtInr(p.netInr)}</strong></td>
                              <td><span className={`fg-ops-tag ${p.status === 'PAID' ? 'is-ok' : 'is-warn'}`}>{p.status}</span></td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {/* ================= 5. FIRST-LOGIN PASSWORD & SELF-SERVICE PROFILE ================= */}
          {tab === 'profile' && (
            <div className="fg-ops-split">
              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Change Password</h2>
                  {authUser.mustChangePassword && <span className="fg-ops-tag is-warn">Required</span>}
                </div>
                <div className="fg-ops-panel-body">
                  <form className="fg-ops-form-stack" onSubmit={handleChangePassword}>
                    <div className="fg-ops-field">
                      <label>Current Password</label>
                      <PasswordInput className="fg-ops-input" value={pwForm.currentPassword} onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })} required />
                    </div>
                    <div className="fg-ops-field">
                      <label>New Password (min 8 chars)</label>
                      <PasswordInput className="fg-ops-input" value={pwForm.newPassword} onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })} required />
                    </div>
                    <div className="fg-ops-field">
                      <label>Confirm New Password</label>
                      <PasswordInput className="fg-ops-input" value={pwForm.confirmPassword} onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })} required />
                    </div>
                    <button type="submit" className="fg-ops-btn is-primary">Update Password</button>
                  </form>
                </div>
              </div>

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Self-Service Profile</h2>
                  <span className={`fg-ops-tag ${authUser.profileComplete ? 'is-ok' : 'is-warn'}`}>
                    {authUser.profileComplete ? 'Complete' : 'Incomplete'}
                  </span>
                </div>
                <div className="fg-ops-panel-body">
                  <form className="fg-ops-form-stack" onSubmit={handleSaveProfile}>
                    <div className="fg-ops-form-grid is-2">
                      <div className="fg-ops-field"><label>Full Name *</label><input className="fg-ops-input" value={profileForm.fullName} onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })} required /></div>
                      <div className="fg-ops-field"><label>Phone *</label><input className="fg-ops-input" value={profileForm.phone} onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })} required /></div>
                      <div className="fg-ops-field"><label>Email *</label><input type="email" className="fg-ops-input" value={profileForm.email} onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })} required /></div>
                      <div className="fg-ops-field">
                        <label>Gender</label>
                        <select className="fg-ops-select" value={profileForm.gender} onChange={(e) => setProfileForm({ ...profileForm, gender: e.target.value })}>
                          <option value="MALE">Male</option>
                          <option value="FEMALE">Female</option>
                          <option value="OTHER">Other</option>
                          <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
                        </select>
                      </div>
                      <div className="fg-ops-field"><label>Date of Birth</label><input type="date" className="fg-ops-input" value={profileForm.dateOfBirth} onChange={(e) => setProfileForm({ ...profileForm, dateOfBirth: e.target.value })} /></div>
                      <div className="fg-ops-field"><label>Emergency Contact</label><input className="fg-ops-input" placeholder="+91..." value={profileForm.emergencyContact} onChange={(e) => setProfileForm({ ...profileForm, emergencyContact: e.target.value })} /></div>
                      <div className="fg-ops-field"><label>Driving Licence # *</label><input className="fg-ops-input" placeholder="MH12 20200012345" value={profileForm.licenceNumber} onChange={(e) => setProfileForm({ ...profileForm, licenceNumber: e.target.value })} required /></div>
                      <div className="fg-ops-field"><label>Licence Expiry *</label><input type="date" className="fg-ops-input" value={profileForm.licenceExpiry} onChange={(e) => setProfileForm({ ...profileForm, licenceExpiry: e.target.value })} required /></div>
                      <div className="fg-ops-field">
                        <label>Preferred Shift</label>
                        <select className="fg-ops-select" value={profileForm.shift} onChange={(e) => setProfileForm({ ...profileForm, shift: e.target.value })}>
                          <option value="MORNING">Morning</option>
                          <option value="EVENING">Evening</option>
                          <option value="BOTH">Both</option>
                        </select>
                      </div>
                      <div className="fg-ops-field">
                        <label>Specialization</label>
                        <select className="fg-ops-select" value={profileForm.vehicleSpecialization} onChange={(e) => setProfileForm({ ...profileForm, vehicleSpecialization: e.target.value })}>
                          <option value="CAR">Car</option>
                          <option value="SCOOTER">Scooter</option>
                          <option value="BOTH">Both</option>
                        </select>
                      </div>
                      <div className="fg-ops-field"><label>Experience (years)</label><input type="number" min="0" max="50" className="fg-ops-input" value={profileForm.experienceYears} onChange={(e) => setProfileForm({ ...profileForm, experienceYears: e.target.value })} /></div>
                    </div>
                    <div className="fg-ops-field">
                      <label>Home Address *</label>
                      <input className="fg-ops-input" placeholder="Street, Area, Pune" value={profileForm.address} onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })} required />
                    </div>
                    <div className="fg-ops-form-grid is-2">
                      <div className="fg-ops-field">
                        <label>Driving Licence Copy {authUser.profileComplete ? '(optional update)' : '*'}</label>
                        <input type="file" className="fg-ops-input" accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={(e) => setLicenceFile(e.target.files?.[0] || null)} required={!authUser.profileComplete} />
                        {licenceFile && <small style={{ opacity: 0.75 }}>{licenceFile.name}</small>}
                      </div>
                      <div className="fg-ops-field">
                        <label>ID Proof (Aadhaar / PAN, optional)</label>
                        <input type="file" className="fg-ops-input" accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={(e) => setIdProofFile(e.target.files?.[0] || null)} />
                        {idProofFile && <small style={{ opacity: 0.75 }}>{idProofFile.name}</small>}
                      </div>
                    </div>
                    <button type="submit" className="fg-ops-btn is-primary">Save Profile</button>
                  </form>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
