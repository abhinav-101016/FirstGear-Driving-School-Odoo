import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Calendar,
  Car,
  ClipboardCheck,
  FileText,
  Home,
  IndianRupee,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { getRoleConfig } from '../lib/roleConfig.js';
import PasswordInput from './PasswordInput.jsx';
import {
  cancelSlot,
  completeSlot,
  createStaffAccount,
  createVehicle,
  dispatchBreakdownSwap,
  evaluateCandidate,
  getAnalyticsDashboard,
  getFleetAlerts,
  getLearnerInvoices,
  getLearnerProgress,
  getMockTestQuestions,
  getRevenueReport,
  listAuditLogs,
  listBillingPackages,
  listInstructorPayouts,
  listInstructorProfiles,
  listLeads,
  listRtoApplications,
  listSlots,
  listVehicles,
  recordOfflinePayment,
  submitLeadOrBooking,
  submitMockTest,
  traceTrafficFine,
  updateRtoApplication,
} from '../lib/api.js';

const TAB_ICONS = {
  analytics: BarChart3,
  audits: FileText,
  staff: UserPlus,
  payroll: Wallet,
  fleet: Car,
  alerts: AlertTriangle,
  fines: ShieldCheck,
  instructors: Users,
  evaluate: ClipboardCheck,
  enquiries: Users,
  schedule: Calendar,
  skills: ClipboardCheck,
  progress: TrendingUp,
  mockTest: Award,
  rto: ShieldCheck,
  billing: IndianRupee,
  payout: Wallet,
};

function formatInr(val) {
  return `₹${Number(val || 0).toLocaleString('en-IN')}`;
}

function friendlyError(err) {
  if (!err) return '';
  if (err.status >= 500 || /unexpected internal error/i.test(err.message)) {
    return 'Database connection is pending for this module. Connect PostgreSQL to load live records.';
  }
  return err.message;
}

function EmptyState({ icon: Icon = FileText, title, description }) {
  return (
    <div className="fg-empty">
      <div className="fg-empty-icon">
        <Icon size={20} />
      </div>
      <h4>{title}</h4>
      <p>{description}</p>
    </div>
  );
}

function initials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('') || 'FG';
}

export default function RoleWorkspace({
  authUser,
  activeTab,
  gatewayOnline,
  onSelectTab,
  onGoHome,
  onLogout,
  onNotify,
}) {
  const cfg = getRoleConfig(authUser.role);
  const effectiveTab = activeTab || cfg.workspaceTabs[0].id;
  const currentTabMeta = cfg.workspaceTabs.find((t) => t.id === effectiveTab) || cfg.workspaceTabs[0];
  const effectiveLearnerId = authUser.linkedLearnerId || authUser.id;

  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(null); // { type: 'warn' | 'error', text }
  const [range, setRange] = useState('monthly');

  // Live PostgreSQL state (zero mock data)
  const [analytics, setAnalytics] = useState(null);
  const [revenue, setRevenue] = useState(null);
  const [audits, setAudits] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [instructors, setInstructors] = useState([]);
  const [leads, setLeads] = useState([]);
  const [slots, setSlots] = useState([]);
  const [progress, setProgress] = useState(null);
  const [rtoApps, setRtoApps] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [packages, setPackages] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [quizQuestions, setQuizQuestions] = useState([]);
  const [quizAnswers, setQuizAnswers] = useState({});
  const [quizResult, setQuizResult] = useState(null);

  // Forms
  const [staffForm, setStaffForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    role: 'FLEET_STAFF',
    password: '',
  });
  const [staffSubmitting, setStaffSubmitting] = useState(false);
  const [vehicleForm, setVehicleForm] = useState({
    vehicleId: '',
    registrationNo: '',
    label: '',
    vehicleType: 'CAR',
  });
  const [leadForm, setLeadForm] = useState({ fullName: '', phone: '', courseType: 'CAR_LEARNER', source: 'WALK_IN' });
  const [evalForm, setEvalForm] = useState({ candidateName: '', candidatePhone: '', score: 80, result: 'PASS' });
  const [fineQuery, setFineQuery] = useState({ vehicleId: '', timestamp: '' });
  const [fineResult, setFineResult] = useState(null);

  const loadTabData = useCallback(async () => {
    setLoading(true);
    setNotice(null);
    try {
      if (effectiveTab === 'analytics' && authUser.role === 'ADMIN') {
        const [dashRes, revRes] = await Promise.allSettled([
          getAnalyticsDashboard(range),
          getRevenueReport(),
        ]);
        setAnalytics(dashRes.status === 'fulfilled' ? dashRes.value?.data || null : null);
        setRevenue(revRes.status === 'fulfilled' ? revRes.value || null : null);
        if (dashRes.status === 'rejected') {
          setNotice({ type: 'warn', text: friendlyError(dashRes.reason) });
        }
      } else if (effectiveTab === 'audits' && authUser.role === 'ADMIN') {
        const res = await listAuditLogs(50);
        setAudits(res?.data || []);
      } else if (effectiveTab === 'payroll' && authUser.role === 'ADMIN') {
        const res = await listInstructorPayouts();
        setPayouts(res?.payouts || []);
      } else if (effectiveTab === 'fleet') {
        const res = await listVehicles();
        setVehicles(res?.data || []);
      } else if (effectiveTab === 'alerts') {
        const res = await getFleetAlerts();
        setAlerts(res?.data?.vehicles || []);
      } else if (effectiveTab === 'instructors') {
        const res = await listInstructorProfiles();
        setInstructors(res?.data || []);
      } else if (effectiveTab === 'enquiries') {
        const res = await listLeads();
        setLeads(res?.data || res?.leads || []);
      } else if (effectiveTab === 'schedule' || effectiveTab === 'skills') {
        const res = await listSlots();
        setSlots(res?.data || []);
      } else if (effectiveTab === 'progress') {
        const res = await getLearnerProgress(effectiveLearnerId);
        setProgress(res?.data || null);
      } else if (effectiveTab === 'rto') {
        const res = await listRtoApplications();
        setRtoApps(res?.data || []);
      } else if (effectiveTab === 'billing') {
        const [pkgs, invs] = await Promise.all([
          listBillingPackages().catch(() => ({ packages: [] })),
          authUser.role === 'OFFICE_STAFF' || authUser.role === 'ADMIN'
            ? Promise.resolve({ invoices: [] })
            : getLearnerInvoices(effectiveLearnerId).catch(() => ({ invoices: [] })),
        ]);
        setPackages(pkgs?.packages || []);
        setInvoices(invs?.invoices || []);
      } else if (effectiveTab === 'payout' && authUser.role === 'INSTRUCTOR') {
        const res = await listInstructorPayouts();
        setPayouts(res?.payouts || []);
      } else if (effectiveTab === 'mockTest') {
        const res = await getMockTestQuestions(5);
        setQuizQuestions(res?.data || []);
        setQuizAnswers({});
        setQuizResult(null);
      }
    } catch (err) {
      setNotice({ type: err.status >= 500 ? 'warn' : 'error', text: friendlyError(err) });
    } finally {
      setLoading(false);
    }
  }, [effectiveTab, authUser.role, effectiveLearnerId, range]);

  useEffect(() => {
    loadTabData();
  }, [loadTabData]);

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    setStaffSubmitting(true);
    setNotice(null);
    try {
      await createStaffAccount(staffForm);
      onNotify?.(`Created ${staffForm.role === 'FLEET_STAFF' ? 'Vehicle Manager' : 'Instructor & Profiles Manager'} account.`);
      setStaffForm({ fullName: '', email: '', phone: '', role: 'FLEET_STAFF', password: '' });
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    } finally {
      setStaffSubmitting(false);
    }
  };

  const handleAddVehicle = async (e) => {
    e.preventDefault();
    setNotice(null);
    try {
      await createVehicle(vehicleForm);
      onNotify?.(`Added vehicle ${vehicleForm.vehicleId}.`);
      setVehicleForm({ vehicleId: '', registrationNo: '', label: '', vehicleType: 'CAR' });
      loadTabData();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    }
  };

  const handleBreakdown = async (vehicleId) => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      await dispatchBreakdownSwap(vehicleId, { date: today, reason: 'Reported via dashboard' });
      onNotify?.(`Breakdown reported for ${vehicleId}.`);
      loadTabData();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    }
  };

  const handleAddLead = async (e) => {
    e.preventDefault();
    try {
      await submitLeadOrBooking(leadForm);
      onNotify?.(`Saved enquiry for ${leadForm.fullName}.`);
      setLeadForm({ fullName: '', phone: '', courseType: 'CAR_LEARNER', source: 'WALK_IN' });
      loadTabData();
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    }
  };

  const handleEvaluateCandidate = async (e) => {
    e.preventDefault();
    try {
      await evaluateCandidate(evalForm);
      onNotify?.(`Recorded ${evalForm.result} for ${evalForm.candidateName}.`);
      setEvalForm({ candidateName: '', candidatePhone: '', score: 80, result: 'PASS' });
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    }
  };

  const handleTraceFine = async (e) => {
    e.preventDefault();
    try {
      const res = await traceTrafficFine(fineQuery.vehicleId, fineQuery.timestamp);
      setFineResult(res?.data || null);
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    }
  };

  const handleSubmitQuiz = async () => {
    try {
      const answers = quizQuestions.map((q) => ({ questionId: q.id, selectedIndex: quizAnswers[q.id] ?? 0 }));
      const res = await submitMockTest({ learnerId: effectiveLearnerId, learnerName: authUser.name, answers });
      setQuizResult(res?.data || null);
      onNotify?.('Mock test submitted.');
    } catch (err) {
      setNotice({ type: 'error', text: friendlyError(err) });
    }
  };

  const kpis = analytics?.kpis;
  const revByCourse = analytics?.revenueByCourse || {};

  return (
    <div className="fg-app-shell">
      {/* Left Navigation Sidebar */}
      <aside className="fg-sidebar">
        <div className="fg-sb-brand">
          <div className="fg-sb-mark">FG</div>
          <div>
            <div className="fg-sb-wordmark">FIRSTGEAR</div>
            <div className="fg-sb-role-tag">{cfg.label}</div>
          </div>
        </div>

        <nav className="fg-sb-nav" aria-label="Workspace navigation">
          <div className="fg-sb-section-label">Workspace</div>
          {cfg.workspaceTabs.map((t) => {
            const Icon = TAB_ICONS[t.id] || FileText;
            const active = effectiveTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                className={`fg-sb-link ${active ? 'is-active' : ''}`}
                onClick={() => onSelectTab(t.id)}
              >
                <Icon size={17} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="fg-sb-footer">
          <div className="fg-sb-user">
            <div className="fg-sb-avatar">{initials(authUser.name)}</div>
            <div className="fg-sb-user-info">
              <div className="fg-sb-user-name">{authUser.name}</div>
              <div className="fg-sb-user-email">{authUser.email}</div>
            </div>
          </div>
          <div className="fg-sb-actions">
            <button type="button" className="fg-sb-action-btn" onClick={onGoHome}>
              <Home size={13} /> Site
            </button>
            <button type="button" className="fg-sb-action-btn" onClick={onLogout}>
              <LogOut size={13} /> Sign out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="fg-main">
        <header className="fg-topbar">
          <div>
            <h1 className="fg-topbar-title">{currentTabMeta?.label}</h1>
            <p className="fg-topbar-sub">{cfg.workspaceSubtitle}</p>
          </div>
          <div className="fg-topbar-right">
            <span className={`fg-conn-pill ${gatewayOnline ? 'is-live' : ''}`}>
              <span className="fg-conn-dot" />
              {gatewayOnline ? 'Gateway Online' : 'Gateway Offline'}
            </span>
            <button type="button" className="fg-icon-btn" onClick={loadTabData} disabled={loading}>
              <RefreshCw size={14} />
              <span>{loading ? 'Loading' : 'Refresh'}</span>
            </button>
          </div>
        </header>

        <main className="fg-content">
          {notice && (
            <div className={`fg-notice ${notice.type === 'error' ? 'is-error' : ''}`} role="alert">
              <AlertTriangle size={16} />
              <span>{notice.text}</span>
            </div>
          )}

          {/* ================= ADMIN: ANALYTICS ================= */}
          {effectiveTab === 'analytics' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <span style={{ fontSize: 13, color: 'var(--color-muted)' }}>
                  Key business metrics
                </span>
                <div className="fg-range-group">
                  {['daily', 'weekly', 'monthly'].map((r) => (
                    <button
                      key={r}
                      type="button"
                      className={`fg-range-btn ${range === r ? 'is-active' : ''}`}
                      onClick={() => setRange(r)}
                    >
                      {r === 'daily' ? 'Today' : r === 'weekly' ? '7 Days' : '30 Days'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="fg-kpi-grid">
                <div className="fg-kpi">
                  <div className="fg-kpi-top">
                    <span>Revenue</span>
                    <IndianRupee size={15} />
                  </div>
                  <div className="fg-kpi-val">{formatInr(kpis?.totalRevenueInr ?? revenue?.totalCollectedInr)}</div>
                  <div className="fg-kpi-meta">Govt RTO: {formatInr(kpis?.totalGovtFeesInr)}</div>
                </div>
                <div className="fg-kpi">
                  <div className="fg-kpi-top">
                    <span>Net Profit</span>
                    <TrendingUp size={15} />
                  </div>
                  <div className="fg-kpi-val">{formatInr(kpis?.netProfitInr)}</div>
                  <div className="fg-kpi-meta">Vehicle costs: {formatInr(kpis?.totalVehicleCostInr)}</div>
                </div>
                <div className="fg-kpi">
                  <div className="fg-kpi-top">
                    <span>Pending Dues</span>
                    <Wallet size={15} />
                  </div>
                  <div className="fg-kpi-val">{formatInr(kpis?.pendingDuesInr ?? revenue?.totalDueInr)}</div>
                  <div className="fg-kpi-meta">Outstanding balances</div>
                </div>
                <div className="fg-kpi">
                  <div className="fg-kpi-top">
                    <span>1st-Try Pass Rate</span>
                    <Award size={15} />
                  </div>
                  <div className="fg-kpi-val">{kpis?.firstTryPassRatePercent ?? 0}%</div>
                  <div className="fg-kpi-meta">Conversion: {kpis?.conversionRatePercent ?? 0}%</div>
                </div>
              </div>

              <div className="fg-card">
                <div className="fg-card-head">
                  <div>
                    <h2 className="fg-card-title">Revenue by Course</h2>
                    <p className="fg-card-desc">School fee collections excluding government RTO pass-through fees.</p>
                  </div>
                </div>
                {kpis ? (
                  <div className="fg-table-wrap">
                    <table className="fg-table">
                      <thead>
                        <tr><th>Course</th><th style={{ textAlign: 'right' }}>Revenue</th></tr>
                      </thead>
                      <tbody>
                        {Object.entries(revByCourse).map(([course, amount]) => (
                          <tr key={course}>
                            <td><strong>{course.replace(/_/g, ' ')}</strong></td>
                            <td style={{ textAlign: 'right' }}>{formatInr(amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <EmptyState
                    icon={BarChart3}
                    title="No analytics data yet"
                    description="As soon as enquiries, payments, lessons, and vehicle logs are recorded in PostgreSQL, totals appear here."
                  />
                )}
              </div>
            </>
          )}

          {/* ================= ADMIN: STAFF MANAGEMENT ================= */}
          {effectiveTab === 'staff' && (
            <div className="fg-split-2">
              <div className="fg-card">
                <div className="fg-card-head">
                  <div>
                    <h2 className="fg-card-title">Create Staff Account</h2>
                    <p className="fg-card-desc">Assign one of the two FirstGear staff responsibilities.</p>
                  </div>
                </div>

                <form className="fg-w-form" onSubmit={handleCreateStaff}>
                  <div className="fg-w-field">
                    <label>Staff Type</label>
                    <div className="fg-role-segment">
                      <button
                        type="button"
                        className={`fg-role-opt ${staffForm.role === 'FLEET_STAFF' ? 'is-selected' : ''}`}
                        onClick={() => setStaffForm({ ...staffForm, role: 'FLEET_STAFF' })}
                      >
                        <strong>Vehicle Manager</strong>
                        <span>Vehicles, logs, breakdowns &amp; fines</span>
                      </button>
                      <button
                        type="button"
                        className={`fg-role-opt ${staffForm.role === 'OFFICE_STAFF' ? 'is-selected' : ''}`}
                        onClick={() => setStaffForm({ ...staffForm, role: 'OFFICE_STAFF' })}
                      >
                        <strong>Instructor &amp; Profiles</strong>
                        <span>Instructors, CRM, RTO &amp; fees</span>
                      </button>
                    </div>
                  </div>

                  <div className="fg-grid-2">
                    <div className="fg-w-field">
                      <label htmlFor="sf-name">Full Name</label>
                      <input id="sf-name" className="fg-w-input" placeholder="e.g. Rajesh Kulkarni" value={staffForm.fullName} onChange={(e) => setStaffForm({ ...staffForm, fullName: e.target.value })} required />
                    </div>
                    <div className="fg-w-field">
                      <label htmlFor="sf-phone">Phone</label>
                      <input id="sf-phone" className="fg-w-input" placeholder="+91 98220 00000" value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} required />
                    </div>
                  </div>

                  <div className="fg-grid-2">
                    <div className="fg-w-field">
                      <label htmlFor="sf-email">Email</label>
                      <input id="sf-email" type="email" className="fg-w-input" placeholder="staff@firstgear.in" value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} required />
                    </div>
                    <div className="fg-w-field">
                      <label htmlFor="sf-pass">Temporary Password</label>
                      <PasswordInput id="sf-pass" className="fg-w-input" placeholder="Auto-generated if blank" value={staffForm.password} onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })} />
                    </div>
                  </div>

                  <div style={{ paddingTop: 4 }}>
                    <button type="submit" className="fg-w-btn" disabled={staffSubmitting}>
                      <UserPlus size={15} />
                      {staffSubmitting ? 'Creating...' : 'Create Staff Account'}
                    </button>
                  </div>
                </form>
              </div>

              <div className="fg-card">
                <div className="fg-card-head">
                  <div>
                    <h2 className="fg-card-title">Staff Permissions</h2>
                    <p className="fg-card-desc">Strict role isolation enforced by the API Gateway.</p>
                  </div>
                </div>

                <div className="fg-access-item">
                  <strong>Vehicle Manager (FLEET_STAFF)</strong>
                  <ul>
                    <li>Add/update cars &amp; scooters, fuel &amp; service logs</li>
                    <li>Report breakdowns &amp; trace traffic fines</li>
                    <li>Blocked from billing, profits &amp; audit logs</li>
                  </ul>
                </div>

                <div className="fg-access-item">
                  <strong>Instructor &amp; Profiles (OFFICE_STAFF)</strong>
                  <ul>
                    <li>Evaluate candidates &amp; manage instructor profiles</li>
                    <li>Manage enquiries, user signups, RTO &amp; offline fees</li>
                    <li>Blocked from profit analytics &amp; audit logs</li>
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* ================= ADMIN: AUDIT LOGS ================= */}
          {effectiveTab === 'audits' && (
            <div className="fg-card">
              <div className="fg-card-head">
                <div>
                  <h2 className="fg-card-title">Immutable Audit Trail</h2>
                  <p className="fg-card-desc">Append-only record of system events protected by database triggers.</p>
                </div>
                <span className="fg-badge">{audits.length} events</span>
              </div>

              {audits.length === 0 ? (
                <EmptyState
                  icon={FileText}
                  title="No audit events recorded"
                  description="Once PostgreSQL is connected and actions happen across services, they will appear here automatically."
                />
              ) : (
                <div className="fg-table-wrap">
                  <table className="fg-table">
                    <thead>
                      <tr><th>Time</th><th>Event</th><th>Service</th><th>Actor</th></tr>
                    </thead>
                    <tbody>
                      {audits.map((a) => (
                        <tr key={a.id}>
                          <td>{new Date(a.occurred_at).toLocaleString()}</td>
                          <td><code>{a.event_type}</code></td>
                          <td><span className="fg-badge">{a.source_service}</span></td>
                          <td>{a.actor_id || 'SYSTEM'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ================= ADMIN & INSTRUCTOR: PAYROLL / PAYOUT ================= */}
          {(effectiveTab === 'payroll' || effectiveTab === 'payout') && (
            <div className="fg-card">
              <div className="fg-card-head">
                <div>
                  <h2 className="fg-card-title">{effectiveTab === 'payroll' ? 'Instructor Payroll' : 'My Payouts'}</h2>
                  <p className="fg-card-desc">Calculated from verified completed teaching hours.</p>
                </div>
              </div>

              {payouts.length === 0 ? (
                <EmptyState
                  icon={Wallet}
                  title="No payouts generated yet"
                  description="Instructor payouts appear here once lessons are completed and payroll periods are generated."
                />
              ) : (
                <div className="fg-table-wrap">
                  <table className="fg-table">
                    <thead>
                      <tr><th>Instructor</th><th>Hours</th><th>Amount</th><th>Status</th></tr>
                    </thead>
                    <tbody>
                      {payouts.map((p) => (
                        <tr key={p.id}>
                          <td><strong>{p.instructorId}</strong></td>
                          <td>{p.hoursTaught ?? '—'}</td>
                          <td>{formatInr(p.amountInr)}</td>
                          <td><span className={`fg-badge ${p.status === 'PAID' ? 'is-ok' : 'is-warn'}`}>{p.status}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ================= ADMIN & FLEET_STAFF: FLEET ================= */}
          {effectiveTab === 'fleet' && (
            <>
              <div className="fg-card">
                <div className="fg-card-head">
                  <div>
                    <h2 className="fg-card-title">Add Vehicle</h2>
                    <p className="fg-card-desc">Register a dual-control car or scooter into the fleet schema.</p>
                  </div>
                </div>
                <form className="fg-grid-4" onSubmit={handleAddVehicle}>
                  <div className="fg-w-field">
                    <label>Vehicle ID</label>
                    <input className="fg-w-input" placeholder="CAR-01" value={vehicleForm.vehicleId} onChange={(e) => setVehicleForm({ ...vehicleForm, vehicleId: e.target.value })} required />
                  </div>
                  <div className="fg-w-field">
                    <label>Reg. No</label>
                    <input className="fg-w-input" placeholder="MH-12-FG-1001" value={vehicleForm.registrationNo} onChange={(e) => setVehicleForm({ ...vehicleForm, registrationNo: e.target.value })} required />
                  </div>
                  <div className="fg-w-field">
                    <label>Model / Label</label>
                    <input className="fg-w-input" placeholder="Swift Dual-Control" value={vehicleForm.label} onChange={(e) => setVehicleForm({ ...vehicleForm, label: e.target.value })} required />
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <select className="fg-w-input" value={vehicleForm.vehicleType} onChange={(e) => setVehicleForm({ ...vehicleForm, vehicleType: e.target.value })}>
                      <option value="CAR">Car</option>
                      <option value="SCOOTER">Scooter</option>
                    </select>
                    <button type="submit" className="fg-w-btn"><Plus size={15} /> Add</button>
                  </div>
                </form>
              </div>

              <div className="fg-card">
                <div className="fg-card-head">
                  <div>
                    <h2 className="fg-card-title">Fleet Vehicles</h2>
                    <p className="fg-card-desc">Live vehicle status, breakdowns, and running costs.</p>
                  </div>
                  <span className="fg-badge">{vehicles.length} vehicles</span>
                </div>
                {vehicles.length === 0 ? (
                  <EmptyState icon={Car} title="No vehicles registered" description="Add your first car or scooter above to start tracking fleet costs and breakdowns." />
                ) : (
                  <div className="fg-table-wrap">
                    <table className="fg-table">
                      <thead>
                        <tr><th>Vehicle</th><th>Reg No</th><th>Type</th><th>Status</th><th>Breakdowns</th><th>Cost</th><th></th></tr>
                      </thead>
                      <tbody>
                        {vehicles.map((v) => (
                          <tr key={v.vehicle_id}>
                            <td><strong>{v.vehicle_id}</strong> — {v.label}</td>
                            <td>{v.registration_no}</td>
                            <td>{v.vehicle_type}</td>
                            <td><span className={`fg-badge ${v.status === 'AVAILABLE' ? 'is-ok' : 'is-bad'}`}>{v.status}</span></td>
                            <td>{v.breakdown_count}</td>
                            <td>{formatInr(v.total_running_cost_inr)}</td>
                            <td style={{ textAlign: 'right' }}>
                              <button type="button" className="fg-w-btn is-danger" onClick={() => handleBreakdown(v.vehicle_id)}>Breakdown</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {/* ================= FLEET ALERTS ================= */}
          {effectiveTab === 'alerts' && (
            <div className="fg-card">
              <div className="fg-card-head">
                <h2 className="fg-card-title">Expiry &amp; Repeat-Breakdown Alerts</h2>
              </div>
              {alerts.length === 0 ? (
                <EmptyState icon={AlertTriangle} title="All vehicles clear" description="No upcoming insurance/PUC expiries, overdue services, or repeat breakdowns." />
              ) : (
                <div className="fg-table-wrap">
                  <table className="fg-table">
                    <thead><tr><th>Vehicle</th><th>Alerts</th></tr></thead>
                    <tbody>
                      {alerts.map((a) => (
                        <tr key={a.vehicleId}>
                          <td><strong>{a.vehicleId}</strong> — {a.label}</td>
                          <td>{a.alerts.map((x) => x.message).join(' • ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ================= TRAFFIC FINE TRACE ================= */}
          {effectiveTab === 'fines' && (
            <div className="fg-card">
              <div className="fg-card-head">
                <div>
                  <h2 className="fg-card-title">Traffic Fine Attribution</h2>
                  <p className="fg-card-desc">Match a fine timestamp against lesson slots to identify the driver on duty.</p>
                </div>
              </div>
              <form className="fg-grid-4" onSubmit={handleTraceFine}>
                <div className="fg-w-field">
                  <label>Vehicle ID</label>
                  <input className="fg-w-input" placeholder="CAR-07" value={fineQuery.vehicleId} onChange={(e) => setFineQuery({ ...fineQuery, vehicleId: e.target.value })} required />
                </div>
                <div className="fg-w-field" style={{ gridColumn: 'span 2' }}>
                  <label>Timestamp (ISO 8601)</label>
                  <input className="fg-w-input" placeholder="2026-12-26T07:15:00+05:30" value={fineQuery.timestamp} onChange={(e) => setFineQuery({ ...fineQuery, timestamp: e.target.value })} required />
                </div>
                <button type="submit" className="fg-w-btn">Trace Driver</button>
              </form>
              {fineResult && (
                <div className="fg-notice" style={{ marginTop: 14 }}>
                  {fineResult.matched
                    ? `Matched: ${fineResult.driverRecord.instructorName} with learner ${fineResult.driverRecord.learnerName}`
                    : 'No active lesson slot matched that vehicle and timestamp.'}
                </div>
              )}
            </div>
          )}

          {/* ================= INSTRUCTOR PROFILES ================= */}
          {effectiveTab === 'instructors' && (
            <div className="fg-card">
              <div className="fg-card-head">
                <h2 className="fg-card-title">Instructors</h2>
                <span className="fg-badge">{instructors.length} total</span>
              </div>
              {instructors.length === 0 ? (
                <EmptyState icon={Users} title="No instructors yet" description="Instructor profiles appear here after passing evaluation and completing onboarding." />
              ) : (
                <div className="fg-table-wrap">
                  <table className="fg-table">
                    <thead><tr><th>Instructor</th><th>Specialization</th><th>Gender</th><th>Shift</th></tr></thead>
                    <tbody>
                      {instructors.map((i) => (
                        <tr key={i.instructor_id}>
                          <td><strong>{i.instructor_name}</strong> ({i.instructor_id})</td>
                          <td>{i.vehicle_specialization}</td>
                          <td>{i.gender}</td>
                          <td>{i.shift_start}–{i.shift_end}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ================= CANDIDATE EVALUATIONS ================= */}
          {effectiveTab === 'evaluate' && (
            <div className="fg-card" style={{ maxWidth: 640 }}>
              <div className="fg-card-head">
                <div>
                  <h2 className="fg-card-title">Evaluate Instructor Candidate</h2>
                  <p className="fg-card-desc">Marking PASS triggers automatic instructor account provisioning.</p>
                </div>
              </div>
              <form className="fg-w-form" onSubmit={handleEvaluateCandidate}>
                <div className="fg-grid-2">
                  <div className="fg-w-field"><label>Candidate Name</label><input className="fg-w-input" value={evalForm.candidateName} onChange={(e) => setEvalForm({ ...evalForm, candidateName: e.target.value })} required /></div>
                  <div className="fg-w-field"><label>Phone</label><input className="fg-w-input" value={evalForm.candidatePhone} onChange={(e) => setEvalForm({ ...evalForm, candidatePhone: e.target.value })} required /></div>
                </div>
                <div className="fg-grid-2">
                  <div className="fg-w-field"><label>Score (0–100)</label><input type="number" className="fg-w-input" value={evalForm.score} onChange={(e) => setEvalForm({ ...evalForm, score: Number(e.target.value) })} /></div>
                  <div className="fg-w-field">
                    <label>Outcome</label>
                    <select className="fg-w-input" value={evalForm.result} onChange={(e) => setEvalForm({ ...evalForm, result: e.target.value })}>
                      <option value="PASS">PASS</option>
                      <option value="FAIL">FAIL</option>
                    </select>
                  </div>
                </div>
                <div><button type="submit" className="fg-w-btn">Save Evaluation</button></div>
              </form>
            </div>
          )}

          {/* ================= ENQUIRIES & CRM ================= */}
          {effectiveTab === 'enquiries' && (
            <>
              <div className="fg-card">
                <div className="fg-card-head"><h2 className="fg-card-title">Log Enquiry</h2></div>
                <form className="fg-grid-4" onSubmit={handleAddLead}>
                  <div className="fg-w-field"><label>Name</label><input className="fg-w-input" value={leadForm.fullName} onChange={(e) => setLeadForm({ ...leadForm, fullName: e.target.value })} required /></div>
                  <div className="fg-w-field"><label>Phone</label><input className="fg-w-input" value={leadForm.phone} onChange={(e) => setLeadForm({ ...leadForm, phone: e.target.value })} required /></div>
                  <div className="fg-w-field">
                    <label>Course</label>
                    <select className="fg-w-input" value={leadForm.courseType} onChange={(e) => setLeadForm({ ...leadForm, courseType: e.target.value })}>
                      <option value="TWO_WHEELER">Two-Wheeler</option>
                      <option value="CAR_LEARNER">Car Learner</option>
                      <option value="CAR_PLUS_LICENCE">Car + Licence</option>
                      <option value="REFRESHER">Refresher</option>
                    </select>
                  </div>
                  <button type="submit" className="fg-w-btn"><Plus size={15} /> Save Lead</button>
                </form>
              </div>
              <div className="fg-card">
                <div className="fg-card-head"><h2 className="fg-card-title">Enquiries</h2></div>
                {leads.length === 0 ? (
                  <EmptyState icon={Users} title="No enquiries yet" description="Log a walk-in, phone, or WhatsApp lead above." />
                ) : (
                  <div className="fg-table-wrap">
                    <table className="fg-table">
                      <thead><tr><th>Name</th><th>Phone</th><th>Status</th></tr></thead>
                      <tbody>
                        {leads.map((l) => (
                          <tr key={l.id || l.phone}>
                            <td><strong>{l.full_name || l.fullName}</strong></td>
                            <td>{l.phone}</td>
                            <td><span className="fg-badge">{l.status || 'NEW'}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {/* ================= SCHEDULE / SKILLS ================= */}
          {(effectiveTab === 'schedule' || effectiveTab === 'skills') && (
            <div className="fg-card">
              <div className="fg-card-head"><h2 className="fg-card-title">Lesson Schedule</h2></div>
              {slots.length === 0 ? (
                <EmptyState icon={Calendar} title="No lessons scheduled" description="Booked lesson slots will appear here in chronological order." />
              ) : (
                <div className="fg-table-wrap">
                  <table className="fg-table">
                    <thead><tr><th>Date &amp; Time</th><th>Learner</th><th>Instructor</th><th>Vehicle</th><th>Status</th><th></th></tr></thead>
                    <tbody>
                      {slots.map((s) => (
                        <tr key={s.id}>
                          <td><strong>{s.slot_date}</strong> • {s.start_time}–{s.end_time}</td>
                          <td>{s.learner_name}</td>
                          <td>{s.instructor_name}</td>
                          <td>{s.vehicle_id}</td>
                          <td><span className={`fg-badge ${s.status === 'COMPLETED' ? 'is-ok' : 'is-warn'}`}>{s.status}</span></td>
                          <td style={{ textAlign: 'right', display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                            {['ADMIN', 'INSTRUCTOR'].includes(authUser.role) && s.status === 'SCHEDULED' && (
                              <button type="button" className="fg-w-btn is-secondary" onClick={() => completeSlot(s.id, 'Completed').then(loadTabData)}>Done</button>
                            )}
                            {['ADMIN', 'OFFICE_STAFF', 'PARENT', 'SELF'].includes(authUser.role) && s.status === 'SCHEDULED' && (
                              <button type="button" className="fg-w-btn is-danger" onClick={() => cancelSlot(s.id, 'Cancelled').then(loadTabData)}>Cancel</button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ================= PROGRESS / CHILD ANALYTICS ================= */}
          {effectiveTab === 'progress' && (
            <div className="fg-card">
              <div className="fg-card-head"><h2 className="fg-card-title">Skill Progress &amp; Analytics</h2></div>
              {!progress || progress.totalLessonsLogged === 0 ? (
                <EmptyState icon={TrendingUp} title="No lesson progress yet" description="Ratings from instructors after each lesson will appear here." />
              ) : (
                <div className="fg-table-wrap">
                  <table className="fg-table">
                    <thead><tr><th>Skill</th><th>Latest Rating</th><th>Status</th></tr></thead>
                    <tbody>
                      {progress.skillSummary?.map((s) => (
                        <tr key={s.skill}>
                          <td><strong>{s.skill.replace(/_/g, ' ')}</strong></td>
                          <td>{s.latestRating}/5</td>
                          <td><span className={`fg-badge ${s.status === 'CONFIDENT' ? 'is-ok' : s.status === 'NEEDS_WORK' ? 'is-bad' : 'is-warn'}`}>{s.status}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ================= MOCK TEST ================= */}
          {effectiveTab === 'mockTest' && (
            <div className="fg-card">
              <div className="fg-card-head"><h2 className="fg-card-title">LL Practice Mock Test</h2></div>
              {quizQuestions.length === 0 ? (
                <EmptyState icon={Award} title="No questions loaded" description="Once mock test questions are added in PostgreSQL, practice quizzes appear here." />
              ) : (
                <div className="fg-w-form">
                  {quizQuestions.map((q, idx) => (
                    <div key={q.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <strong>{idx + 1}. {q.question_text}</strong>
                      {q.options.map((opt, oIdx) => (
                        <button key={opt} type="button" className={`fg-w-quiz-opt ${quizAnswers[q.id] === oIdx ? 'is-selected' : ''}`} onClick={() => setQuizAnswers((p) => ({ ...p, [q.id]: oIdx }))}>
                          {opt}
                        </button>
                      ))}
                    </div>
                  ))}
                  <div><button type="button" className="fg-w-btn" onClick={handleSubmitQuiz}>Submit Mock Test</button></div>
                  {quizResult && <div className="fg-notice">Score: <strong>{quizResult.attempt.score_percent}%</strong> • Readiness: <strong>{quizResult.readiness.status}</strong></div>}
                </div>
              )}
            </div>
          )}

          {/* ================= RTO PIPELINE ================= */}
          {effectiveTab === 'rto' && (
            <div className="fg-card">
              <div className="fg-card-head"><h2 className="fg-card-title">RTO Pipeline</h2></div>
              {rtoApps.length === 0 ? (
                <EmptyState icon={ShieldCheck} title="No RTO applications" description="Learner Licence (30-day wait & 6-month expiry) trackers will appear here." />
              ) : (
                <div className="fg-table-wrap">
                  <table className="fg-table">
                    <thead><tr><th>Learner</th><th>Stage</th><th>LL Issued</th><th>Min Test (+30d)</th><th>Expiry (+6m)</th><th></th></tr></thead>
                    <tbody>
                      {rtoApps.map((a) => (
                        <tr key={a.id}>
                          <td><strong>{a.learner_name}</strong></td>
                          <td><span className="fg-badge">{a.stage}</span></td>
                          <td>{a.ll_issued_date || 'Pending'}</td>
                          <td>{a.earliest_test_date || '—'}</td>
                          <td>{a.ll_expiry_date || '—'}</td>
                          <td style={{ textAlign: 'right', display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                            {['ADMIN', 'OFFICE_STAFF'].includes(authUser.role) && (
                              <>
                                <button type="button" className="fg-w-btn is-secondary" onClick={() => updateRtoApplication(a.id, { testResult: 'PASS' }).then(loadTabData)}>Pass</button>
                                <button type="button" className="fg-w-btn is-danger" onClick={() => updateRtoApplication(a.id, { testResult: 'FAIL' }).then(loadTabData)}>Fail</button>
                              </>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ================= BILLING & PAYMENTS (NEVER shown to CHILD or FLEET_STAFF) ================= */}
          {effectiveTab === 'billing' && (
            <div className="fg-split-2">
              <div className="fg-card">
                <div className="fg-card-head"><h2 className="fg-card-title">Invoices &amp; Payments</h2></div>
                {invoices.length === 0 ? (
                  <EmptyState icon={IndianRupee} title="No invoices yet" description="Course invoices and GST receipts will appear here." />
                ) : (
                  <div className="fg-table-wrap">
                    <table className="fg-table">
                      <thead><tr><th>Invoice</th><th>Status</th><th>Due</th><th></th></tr></thead>
                      <tbody>
                        {invoices.map((inv) => (
                          <tr key={inv.id}>
                            <td><strong>{inv.invoiceNumber}</strong></td>
                            <td><span className={`fg-badge ${inv.status === 'PAID' ? 'is-ok' : 'is-warn'}`}>{inv.status}</span></td>
                            <td>{formatInr(inv.balanceDueInr)}</td>
                            <td style={{ textAlign: 'right' }}>
                              {inv.balanceDueInr > 0 && (
                                <button type="button" className="fg-w-btn is-secondary" onClick={() => recordOfflinePayment({ invoiceId: inv.id, method: 'UPI', amountInr: inv.balanceDueInr }).then(loadTabData)}>
                                  Pay Now
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              <div className="fg-card">
                <div className="fg-card-head"><h2 className="fg-card-title">Course Packages</h2></div>
                {packages.length === 0 ? (
                  <EmptyState icon={FileText} title="No packages configured" description="Billing packages will appear once added." />
                ) : (
                  <div className="fg-table-wrap">
                    <table className="fg-table">
                      <tbody>
                        {packages.map((p) => (
                          <tr key={p.code}>
                            <td><strong>{p.name}</strong></td>
                            <td style={{ textAlign: 'right' }}>{formatInr(p.totalInr)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
