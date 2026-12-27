import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Car,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  IndianRupee,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Search,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import PasswordInput from './PasswordInput.jsx';
import NotificationsPanel from './NotificationsPanel.jsx';
import {
  approveInstructorPayout,
  createBillingPackage,
  createInstructorPayout,
  createStaffAccount,
  createVehicle,
  dispatchBreakdownSwap,
  downloadAnalyticsExport,
  getAnalyticsDashboard,
  getFleetAlerts,
  getLearnerInvoices,
  getRevenueReport,
  listAdminUsers,
  listAuditLogs,
  listBillingPackages,
  listInstructorPayouts,
  listVehicles,
  payInstructorPayout,
  recordOfflinePayment,
  setAdminUserStatus,
  traceTrafficFine,
} from '../lib/api.js';

const ADMIN_TABS = [
  { id: 'analytics', label: 'Overview', icon: BarChart3 },
  { id: 'billing', label: 'Sales & Dues', icon: IndianRupee },
  { id: 'staff', label: 'Staff & Users', icon: UserPlus },
  { id: 'payroll', label: 'Payroll', icon: Wallet },
  { id: 'fleet', label: 'Fleet', icon: Car },
  { id: 'notifications', label: 'Alerts & Queue', icon: Bell },
  { id: 'audits', label: 'Audit Log', icon: FileText },
];

const COURSE_LABELS = {
  TWO_WHEELER: 'Two-Wheeler',
  CAR_LEARNER: 'Car Learner',
  CAR_PLUS_LICENCE: 'Car + Licence',
  REFRESHER: 'Refresher',
  EXTRA_LESSONS: 'Extra Lessons',
};

function fmtInr(val) {
  return `₹${Number(val || 0).toLocaleString('en-IN')}`;
}

function initials(name = '') {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('') || 'AD'
  );
}

export default function AdminDashboard({
  authUser,
  activeTab,
  gatewayOnline,
  onSelectTab,
  onGoHome,
  onLogout,
  onNotify,
}) {
  const tab = ADMIN_TABS.some((t) => t.id === activeTab) ? activeTab : 'analytics';
  const currentTab = ADMIN_TABS.find((t) => t.id === tab);

  const [loading, setLoading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [banner, setBanner] = useState(null); // { type: 'warn' | 'error' | 'ok', text }
  const [range, setRange] = useState('monthly');

  // Overview state
  const [analytics, setAnalytics] = useState(null);
  const [revenue, setRevenue] = useState(null);

  // Sales & Dues state
  const [packages, setPackages] = useState([]);
  const [pkgForm, setPkgForm] = useState({
    code: '',
    name: '',
    vehicleType: 'CAR',
    lessonCount: 10,
    lessonDurationMinutes: 45,
    schoolFeeInr: 5000,
    rtoFeeInr: 0,
    gstRateBps: 1800,
  });
  const [lookupLearnerId, setLookupLearnerId] = useState('');
  const [learnerInvoices, setLearnerInvoices] = useState(null);
  const [payForm, setPayForm] = useState({
    invoiceId: '',
    learnerId: '',
    method: 'UPI',
    amountInr: '',
    reference: '',
  });

  // Staff & Users state
  const [users, setUsers] = useState([]);
  const [userRoleFilter, setUserRoleFilter] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState('');
  const [staffForm, setStaffForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    role: 'FLEET_STAFF',
    password: '',
  });
  const [staffBusy, setStaffBusy] = useState(false);

  // Payroll state
  const [payouts, setPayouts] = useState([]);
  const [payoutForm, setPayoutForm] = useState({
    instructorId: '',
    periodStart: new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10),
    periodEnd: new Date().toISOString().slice(0, 10),
    lessonsTaught: 0,
    totalMinutes: 600,
    hourlyRateInr: 350,
    deductionsInr: 0,
    notes: '',
  });
  const [payingId, setPayingId] = useState(null);
  const [payRefForm, setPayRefForm] = useState({ paymentMethod: 'UPI', paymentRef: '' });

  // Fleet state
  const [vehicles, setVehicles] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [vehicleForm, setVehicleForm] = useState({
    vehicleId: '',
    registrationNo: '',
    label: '',
    vehicleType: 'CAR',
  });
  const [fineQuery, setFineQuery] = useState({ vehicleId: '', timestamp: '' });
  const [fineResult, setFineResult] = useState(null);

  // Audit Log state
  const [audits, setAudits] = useState([]);
  const [auditFilters, setAuditFilters] = useState({
    eventType: '',
    sourceService: '',
    search: '',
    limit: 50,
  });
  const [expandedAuditId, setExpandedAuditId] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setBanner(null);
    try {
      if (tab === 'analytics') {
        const [dashRes, revRes] = await Promise.allSettled([
          getAnalyticsDashboard(range),
          getRevenueReport(),
        ]);
        setAnalytics(dashRes.status === 'fulfilled' ? dashRes.value?.data || null : null);
        setRevenue(revRes.status === 'fulfilled' ? revRes.value || null : null);
        if (dashRes.status === 'rejected' && revRes.status === 'rejected') {
          setBanner({ type: 'error', text: dashRes.reason?.message || 'Failed to load analytics.' });
        }
      } else if (tab === 'billing') {
        const [revRes, pkgRes] = await Promise.all([
          getRevenueReport().catch(() => null),
          listBillingPackages(true).catch(() => ({ packages: [] })),
        ]);
        setRevenue(revRes || null);
        setPackages(pkgRes?.packages || []);
      } else if (tab === 'staff') {
        const res = await listAdminUsers({
          role: userRoleFilter,
          isActive: userStatusFilter,
          limit: 100,
        });
        setUsers(res?.items || res?.users || []);
      } else if (tab === 'payroll') {
        const res = await listInstructorPayouts();
        setPayouts(res?.payouts || []);
      } else if (tab === 'fleet') {
        const [vRes, aRes] = await Promise.all([
          listVehicles(),
          getFleetAlerts().catch(() => ({ data: { vehicles: [] } })),
        ]);
        setVehicles(vRes?.data || []);
        setAlerts(aRes?.data?.vehicles || []);
      } else if (tab === 'audits') {
        const res = await listAuditLogs(auditFilters);
        setAudits(res?.data || []);
      } else if (tab === 'notifications') {
        // NotificationsPanel manages its own live state
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Request failed.' });
    } finally {
      setLoading(false);
    }
  }, [tab, range, userRoleFilter, userStatusFilter, auditFilters]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // --- Handlers ---
  const handleExport = async (format) => {
    try {
      await downloadAnalyticsExport(format, range);
      onNotify?.(`Downloaded ${range} ${format.toUpperCase()} report.`);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    setStaffBusy(true);
    setBanner(null);
    try {
      const payload = {
        fullName: staffForm.fullName.trim(),
        email: staffForm.email.trim(),
        phone: staffForm.phone.trim(),
        role: staffForm.role,
      };
      if (staffForm.password) payload.password = staffForm.password;
      const res = await createStaffAccount(payload);
      const tempNote = res?.temporaryPassword ? ` Temp password: ${res.temporaryPassword}` : '';
      setBanner({
        type: 'ok',
        text: `Created ${staffForm.role === 'FLEET_STAFF' ? 'Vehicle Manager' : 'Office Staff'} account (${staffForm.email}).${tempNote}`,
      });
      setStaffForm({ fullName: '', email: '', phone: '', role: 'FLEET_STAFF', password: '' });
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setStaffBusy(false);
    }
  };

  const handleToggleUserStatus = async (user) => {
    setBanner(null);
    try {
      await setAdminUserStatus(user.id, !user.isActive);
      onNotify?.(`${user.fullName || user.email} ${user.isActive ? 'deactivated' : 'activated'}.`);
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleCreatePackage = async (e) => {
    e.preventDefault();
    setBanner(null);
    try {
      await createBillingPackage({
        code: pkgForm.code.trim().toUpperCase(),
        name: pkgForm.name.trim(),
        vehicleType: pkgForm.vehicleType,
        lessonCount: Number(pkgForm.lessonCount),
        lessonDurationMinutes: Number(pkgForm.lessonDurationMinutes),
        schoolFeeInr: Number(pkgForm.schoolFeeInr),
        rtoFeeInr: Number(pkgForm.rtoFeeInr),
        gstRateBps: Number(pkgForm.gstRateBps),
      });
      setBanner({ type: 'ok', text: `Package ${pkgForm.code.toUpperCase()} saved.` });
      setPkgForm({
        code: '',
        name: '',
        vehicleType: 'CAR',
        lessonCount: 10,
        lessonDurationMinutes: 45,
        schoolFeeInr: 5000,
        rtoFeeInr: 0,
        gstRateBps: 1800,
      });
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleLookupInvoices = async (e) => {
    e.preventDefault();
    if (!lookupLearnerId.trim()) return;
    setBanner(null);
    try {
      const res = await getLearnerInvoices(lookupLearnerId.trim());
      setLearnerInvoices(res?.invoices || []);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleRecordOfflinePayment = async (e) => {
    e.preventDefault();
    setBanner(null);
    try {
      await recordOfflinePayment({
        invoiceId: payForm.invoiceId.trim(),
        learnerId: payForm.learnerId.trim() || undefined,
        method: payForm.method,
        amountInr: Number(payForm.amountInr),
        reference: payForm.reference.trim() || undefined,
      });
      setBanner({ type: 'ok', text: `Recorded ${payForm.method} payment of ${fmtInr(payForm.amountInr)}.` });
      setPayForm({ invoiceId: '', learnerId: '', method: 'UPI', amountInr: '', reference: '' });
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleCreatePayout = async (e) => {
    e.preventDefault();
    setBanner(null);
    try {
      await createInstructorPayout({
        instructorId: payoutForm.instructorId.trim(),
        periodStart: payoutForm.periodStart,
        periodEnd: payoutForm.periodEnd,
        lessonsTaught: Number(payoutForm.lessonsTaught),
        totalMinutes: Number(payoutForm.totalMinutes),
        hourlyRateInr: Number(payoutForm.hourlyRateInr),
        deductionsInr: Number(payoutForm.deductionsInr),
        notes: payoutForm.notes.trim() || undefined,
      });
      setBanner({ type: 'ok', text: 'Instructor payout created.' });
      setPayoutForm({ ...payoutForm, instructorId: '', notes: '' });
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleApprovePayout = async (id) => {
    setBanner(null);
    try {
      await approveInstructorPayout(id);
      onNotify?.('Payout approved.');
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handlePayPayout = async (id) => {
    if (!payRefForm.paymentRef.trim()) {
      setBanner({ type: 'error', text: 'Enter a payment reference before marking PAID.' });
      return;
    }
    setBanner(null);
    try {
      await payInstructorPayout(id, payRefForm);
      setPayingId(null);
      setPayRefForm({ paymentMethod: 'UPI', paymentRef: '' });
      onNotify?.('Payout marked PAID.');
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleAddVehicle = async (e) => {
    e.preventDefault();
    setBanner(null);
    try {
      await createVehicle(vehicleForm);
      setBanner({ type: 'ok', text: `Added vehicle ${vehicleForm.vehicleId}.` });
      setVehicleForm({ vehicleId: '', registrationNo: '', label: '', vehicleType: 'CAR' });
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleBreakdown = async (vehicleId) => {
    setBanner(null);
    try {
      const today = new Date().toISOString().slice(0, 10);
      await dispatchBreakdownSwap(vehicleId, { date: today, reason: 'Reported via Admin Console' });
      setBanner({ type: 'ok', text: `Breakdown flagged for ${vehicleId}.` });
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleTraceFine = async (e) => {
    e.preventDefault();
    setBanner(null);
    try {
      const res = await traceTrafficFine(fineQuery.vehicleId.trim(), fineQuery.timestamp.trim());
      setFineResult(res?.data || null);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  // --- Computed Overview metrics ---
  const kpis = analytics?.kpis || {};
  const revTotals = revenue?.totals || {};
  const totalRevenue = kpis.totalRevenueInr || revTotals.collectedInr || 0;
  const pendingDues = kpis.pendingDuesInr ?? revTotals.outstandingDuesInr ?? 0;
  const revByCourse = analytics?.revenueByCourse || {};
  const maxCourseRev = Math.max(1, ...Object.values(revByCourse).map(Number));
  const vehicleCosts = analytics?.vehicleCosts || [];
  const repeatBreakdowns = analytics?.repeatBreakdownVehicles || [];

  return (
    <div className="fg-ops">
      {/* Sidebar */}
      <aside className={`fg-ops-sb ${menuOpen ? 'is-open' : ''}`}>
        <div className="fg-ops-brand">
          <span className="fg-ops-mark">FG</span>
          <span className="fg-ops-wordmark">FIRSTGEAR</span>
          <span className="fg-ops-env">Admin</span>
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

        <nav className="fg-ops-nav" aria-label="Admin navigation">
          <div className="fg-ops-nav-label">Console</div>
          {ADMIN_TABS.map((t) => {
            const Icon = t.icon;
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
              </button>
            );
          })}
        </nav>

        <div className="fg-ops-sb-foot">
          <div className="fg-ops-user">
            <span className="fg-ops-avatar">{initials(authUser.name)}</span>
            <div style={{ minWidth: 0 }}>
              <div className="fg-ops-user-name">{authUser.name}</div>
              <div className="fg-ops-user-mail">{authUser.email}</div>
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
            <span className="fg-ops-crumb-root">FirstGear Pune</span>
            <span className="fg-ops-crumb-sep">/</span>
            <h1 className="fg-ops-crumb-cur">{currentTab?.label}</h1>
          </div>
          <div className="fg-ops-top-right">
            <span className={`fg-ops-status ${gatewayOnline ? 'is-live' : ''}`}>
              <span className="fg-ops-status-dot" />
              {gatewayOnline ? 'Live' : 'Offline'}
            </span>
            <button type="button" className="fg-ops-btn" onClick={loadData} disabled={loading}>
              <RefreshCw size={13} />
              <span>{loading ? 'Syncing' : 'Refresh'}</span>
            </button>
          </div>
        </header>

        <main className="fg-ops-body">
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

          {/* ================= 1. OVERVIEW / ANALYTICS ================= */}
          {tab === 'analytics' && (
            <>
              <div className="fg-ops-toolbar">
                <div className="fg-ops-seg" role="group" aria-label="Date range">
                  {[
                    { id: 'daily', label: 'Today' },
                    { id: 'weekly', label: '7 Days' },
                    { id: 'monthly', label: '30 Days' },
                  ].map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      className={range === r.id ? 'is-active' : ''}
                      onClick={() => setRange(r.id)}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
                <div className="fg-ops-toolbar-group">
                  <button type="button" className="fg-ops-btn" onClick={() => handleExport('csv')}>
                    <Download size={13} /> Export CSV
                  </button>
                  <button type="button" className="fg-ops-btn is-dark" onClick={() => handleExport('pdf')}>
                    <Download size={13} /> Export PDF
                  </button>
                </div>
              </div>

              <section className="fg-ops-strip" aria-label="Primary financial and pass metrics">
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">School Revenue</span>
                  <span className="fg-ops-cell-val">{fmtInr(totalRevenue)}</span>
                  <span className="fg-ops-cell-sub">
                    RTO fees: {fmtInr(kpis.totalGovtFeesInr ?? revTotals.rtoPassThroughInr)}
                  </span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Net Profit</span>
                  <span className="fg-ops-cell-val">{fmtInr(kpis.netProfitInr)}</span>
                  <span className="fg-ops-cell-sub">
                    Margin: {kpis.profitMarginPercent ?? 0}% · Costs: {fmtInr(kpis.totalVehicleCostInr)}
                  </span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Pending Dues</span>
                  <span className={`fg-ops-cell-val ${pendingDues > 0 ? 'is-accent' : ''}`}>
                    {fmtInr(pendingDues)}
                  </span>
                  <span className="fg-ops-cell-sub">
                    {(revenue?.openDues || []).length} learner(s) with balance
                  </span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">1st-Try Pass Rate</span>
                  <span className="fg-ops-cell-val">{kpis.firstTryPassRatePercent ?? 0}%</span>
                  <span className="fg-ops-cell-sub">
                    {kpis.rtoTestsPassedFirstTry ?? 0} / {kpis.rtoTestsTaken ?? 0} tests
                  </span>
                </div>
              </section>

              <section className="fg-ops-strip is-6" aria-label="Operational metrics">
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Enquiries</span>
                  <span className="fg-ops-cell-val is-sm">{kpis.totalEnquiries ?? 0}</span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Converted</span>
                  <span className="fg-ops-cell-val is-sm">{kpis.convertedEnrollments ?? 0}</span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Conv. Rate</span>
                  <span className="fg-ops-cell-val is-sm">{kpis.conversionRatePercent ?? 0}%</span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Lessons Done</span>
                  <span className="fg-ops-cell-val is-sm">{kpis.lessonsCompleted ?? 0}</span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Late Cancels</span>
                  <span className="fg-ops-cell-val is-sm">{kpis.lessonsLateCancelled ?? 0}</span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Breakdowns</span>
                  <span className="fg-ops-cell-val is-sm">{kpis.breakdownsCount ?? 0}</span>
                </div>
              </section>

              <div className="fg-ops-2col">
                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">Revenue by Course</h2>
                    <span className="fg-ops-panel-meta">Excl. govt RTO pass-through</span>
                  </div>
                  <div className="fg-ops-table-wrap">
                    <table className="fg-ops-table">
                      <thead>
                        <tr>
                          <th>Course</th>
                          <th style={{ width: '34%' }}>Share</th>
                          <th className="is-r">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.keys(COURSE_LABELS).map((code) => {
                          const amt = Number(revByCourse[code] || 0);
                          const pct = totalRevenue > 0 ? Math.round((amt / maxCourseRev) * 100) : 0;
                          return (
                            <tr key={code}>
                              <td>{COURSE_LABELS[code]}</td>
                              <td>
                                <div className="fg-ops-bar-track">
                                  <div className="fg-ops-bar-fill" style={{ width: `${pct}%` }} />
                                </div>
                              </td>
                              <td className="is-r">{fmtInr(amt)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">Vehicle Running Costs</h2>
                    <span className="fg-ops-panel-meta">
                      {repeatBreakdowns.length} repeat-breakdown alert(s)
                    </span>
                  </div>
                  <div className="fg-ops-table-wrap">
                    <table className="fg-ops-table">
                      <thead>
                        <tr>
                          <th>Vehicle</th>
                          <th className="is-r">Fuel</th>
                          <th className="is-r">Maint.</th>
                          <th className="is-r">Fines</th>
                          <th className="is-r">Breaks</th>
                          <th className="is-r">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {vehicleCosts.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="fg-ops-empty-row">
                              No vehicle cost entries in this window.
                            </td>
                          </tr>
                        ) : (
                          vehicleCosts.map((v) => (
                            <tr key={v.vehicleId}>
                              <td>
                                <strong>{v.vehicleId}</strong>
                                {v.breakdownCount >= 2 && (
                                  <span className="fg-ops-tag is-bad" style={{ marginLeft: 6 }}>
                                    Repeat
                                  </span>
                                )}
                              </td>
                              <td className="is-r">{fmtInr(v.fuelCostInr)}</td>
                              <td className="is-r">{fmtInr(v.maintenanceCostInr)}</td>
                              <td className="is-r">{fmtInr(v.fineCostInr)}</td>
                              <td className="is-r">{v.breakdownCount}</td>
                              <td className="is-r"><strong>{fmtInr(v.totalCostInr)}</strong></td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ================= 2. SALES, PACKAGES & DUES ================= */}
          {tab === 'billing' && (
            <>
              <section className="fg-ops-strip">
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Total Billed</span>
                  <span className="fg-ops-cell-val">{fmtInr(revTotals.billedInr)}</span>
                  <span className="fg-ops-cell-sub">GST: {fmtInr(revTotals.gstBilledInr)}</span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Collected</span>
                  <span className="fg-ops-cell-val">{fmtInr(revTotals.collectedInr)}</span>
                  <span className="fg-ops-cell-sub">
                    UPI {fmtInr(revenue?.byMethodInr?.UPI)} · Cash {fmtInr(revenue?.byMethodInr?.CASH)} · Card {fmtInr(revenue?.byMethodInr?.CARD)}
                  </span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Outstanding Dues</span>
                  <span className={`fg-ops-cell-val ${(revTotals.outstandingDuesInr || 0) > 0 ? 'is-accent' : ''}`}>
                    {fmtInr(revTotals.outstandingDuesInr)}
                  </span>
                  <span className="fg-ops-cell-sub">
                    {(revenue?.openDues || []).length} open accounts
                  </span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Net After Payroll</span>
                  <span className="fg-ops-cell-val">{fmtInr(revTotals.netSchoolRevenueInr)}</span>
                  <span className="fg-ops-cell-sub">
                    Paid out: {fmtInr(revTotals.instructorPayoutsPaidInr)}
                  </span>
                </div>
              </section>

              <div className="fg-ops-2col">
                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">Open Dues</h2>
                    <span className="fg-ops-panel-meta">{(revenue?.openDues || []).length} learners</span>
                  </div>
                  <div className="fg-ops-table-wrap">
                    <table className="fg-ops-table">
                      <thead>
                        <tr>
                          <th>Learner ID</th>
                          <th className="is-r">Open Invoices</th>
                          <th className="is-r">Balance Due</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(revenue?.openDues || []).length === 0 ? (
                          <tr>
                            <td colSpan={3} className="fg-ops-empty-row">
                              No pending balances.
                            </td>
                          </tr>
                        ) : (
                          revenue.openDues.map((d) => (
                            <tr key={d.learnerId}>
                              <td className="fg-ops-mono">{d.learnerId}</td>
                              <td className="is-r">{d.openInvoices}</td>
                              <td className="is-r"><strong>{fmtInr(d.balanceDueInr)}</strong></td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">Record Offline Payment</h2>
                    <span className="fg-ops-panel-meta">Cash / UPI / Card</span>
                  </div>
                  <div className="fg-ops-panel-body">
                    <form className="fg-ops-form-stack" onSubmit={handleRecordOfflinePayment}>
                      <div className="fg-ops-form-grid is-2">
                        <div className="fg-ops-field">
                          <label>Invoice ID</label>
                          <input
                            className="fg-ops-input"
                            placeholder="UUID"
                            value={payForm.invoiceId}
                            onChange={(e) => setPayForm({ ...payForm, invoiceId: e.target.value })}
                            required
                          />
                        </div>
                        <div className="fg-ops-field">
                          <label>Learner ID (optional)</label>
                          <input
                            className="fg-ops-input"
                            placeholder="UUID"
                            value={payForm.learnerId}
                            onChange={(e) => setPayForm({ ...payForm, learnerId: e.target.value })}
                          />
                        </div>
                      </div>
                      <div className="fg-ops-form-grid is-2">
                        <div className="fg-ops-field">
                          <label>Amount (₹)</label>
                          <input
                            type="number"
                            min="1"
                            className="fg-ops-input"
                            value={payForm.amountInr}
                            onChange={(e) => setPayForm({ ...payForm, amountInr: e.target.value })}
                            required
                          />
                        </div>
                        <div className="fg-ops-field">
                          <label>Method</label>
                          <select
                            className="fg-ops-select"
                            value={payForm.method}
                            onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}
                          >
                            <option value="UPI">UPI</option>
                            <option value="CASH">Cash</option>
                            <option value="CARD">Card</option>
                          </select>
                        </div>
                      </div>
                      <div className="fg-ops-field">
                        <label>Reference / Receipt Note</label>
                        <input
                          className="fg-ops-input"
                          placeholder="e.g. UPI-REF-12345"
                          value={payForm.reference}
                          onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })}
                        />
                      </div>
                      <div>
                        <button type="submit" className="fg-ops-btn is-primary">
                          Record Payment
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              </div>

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Lookup Learner Invoices</h2>
                  <form className="fg-ops-toolbar-group" onSubmit={handleLookupInvoices}>
                    <input
                      className="fg-ops-input"
                      style={{ width: '100%', maxWidth: 280 }}
                      placeholder="Paste Learner UUID"
                      value={lookupLearnerId}
                      onChange={(e) => setLookupLearnerId(e.target.value)}
                    />
                    <button type="submit" className="fg-ops-btn">
                      <Search size={13} /> Lookup
                    </button>
                  </form>
                </div>
                {learnerInvoices !== null && (
                  <div className="fg-ops-table-wrap">
                    <table className="fg-ops-table">
                      <thead>
                        <tr>
                          <th>Invoice #</th>
                          <th>Type</th>
                          <th>Status</th>
                          <th className="is-r">Total</th>
                          <th className="is-r">Paid</th>
                          <th className="is-r">Balance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {learnerInvoices.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="fg-ops-empty-row">
                              No invoices found for this learner.
                            </td>
                          </tr>
                        ) : (
                          learnerInvoices.map((inv) => (
                            <tr key={inv.id}>
                              <td className="fg-ops-mono">{inv.invoiceNumber || inv.id.slice(0, 8)}</td>
                              <td>{inv.invoiceType}</td>
                              <td>
                                <span className={`fg-ops-tag ${inv.status === 'PAID' ? 'is-ok' : 'is-warn'}`}>
                                  {inv.status}
                                </span>
                              </td>
                              <td className="is-r">{fmtInr(inv.totalInr)}</td>
                              <td className="is-r">{fmtInr(inv.paidInr)}</td>
                              <td className="is-r"><strong>{fmtInr(inv.balanceDueInr)}</strong></td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Course Packages &amp; Pricing</h2>
                  <span className="fg-ops-panel-meta">{packages.length} configured</span>
                </div>
                <div className="fg-ops-panel-body" style={{ borderBottom: '1px solid #e5e7eb' }}>
                  <form className="fg-ops-form-grid" onSubmit={handleCreatePackage}>
                    <div className="fg-ops-field">
                      <label>Code</label>
                      <input className="fg-ops-input" placeholder="CAR_LEARNER" value={pkgForm.code} onChange={(e) => setPkgForm({ ...pkgForm, code: e.target.value })} required />
                    </div>
                    <div className="fg-ops-field">
                      <label>Name</label>
                      <input className="fg-ops-input" placeholder="Car Learner" value={pkgForm.name} onChange={(e) => setPkgForm({ ...pkgForm, name: e.target.value })} required />
                    </div>
                    <div className="fg-ops-field">
                      <label>School Fee (₹)</label>
                      <input type="number" className="fg-ops-input" value={pkgForm.schoolFeeInr} onChange={(e) => setPkgForm({ ...pkgForm, schoolFeeInr: e.target.value })} required />
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                      <div className="fg-ops-field" style={{ flex: 1 }}>
                        <label>RTO Fee (₹)</label>
                        <input type="number" className="fg-ops-input" value={pkgForm.rtoFeeInr} onChange={(e) => setPkgForm({ ...pkgForm, rtoFeeInr: e.target.value })} />
                      </div>
                      <button type="submit" className="fg-ops-btn is-primary">
                        <Plus size={13} /> Save
                      </button>
                    </div>
                  </form>
                </div>
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Package</th>
                        <th>Vehicle</th>
                        <th className="is-r">Lessons</th>
                        <th className="is-r">School Fee</th>
                        <th className="is-r">RTO (0%)</th>
                        <th className="is-r">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {packages.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="fg-ops-empty-row">
                            No packages configured yet. Add one above.
                          </td>
                        </tr>
                      ) : (
                        packages.map((p) => (
                          <tr key={p.id}>
                            <td className="fg-ops-mono">{p.code}</td>
                            <td><strong>{p.name}</strong></td>
                            <td>{p.vehicleType}</td>
                            <td className="is-r">{p.lessonCount} × {p.lessonDurationMinutes}m</td>
                            <td className="is-r">{fmtInr(p.schoolFeeInr)}</td>
                            <td className="is-r">{fmtInr(p.rtoFeeInr)}</td>
                            <td className="is-r"><strong>{fmtInr(p.totalInr)}</strong></td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* ================= 3. STAFF & USERS ================= */}
          {tab === 'staff' && (
            <div className="fg-ops-split">
              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Provision Staff</h2>
                  <span className="fg-ops-panel-meta">Admin seed</span>
                </div>
                <div className="fg-ops-panel-body">
                  <form className="fg-ops-form-stack" onSubmit={handleCreateStaff}>
                    <div className="fg-ops-field">
                      <label>Staff Role</label>
                      <select
                        className="fg-ops-select"
                        value={staffForm.role}
                        onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })}
                      >
                        <option value="FLEET_STAFF">Vehicle / Fleet Manager (FLEET_STAFF)</option>
                        <option value="OFFICE_STAFF">Instructor &amp; Profiles Manager (OFFICE_STAFF)</option>
                      </select>
                    </div>
                    <div className="fg-ops-field">
                      <label>Full Name</label>
                      <input className="fg-ops-input" placeholder="e.g. Rajesh Kulkarni" value={staffForm.fullName} onChange={(e) => setStaffForm({ ...staffForm, fullName: e.target.value })} required />
                    </div>
                    <div className="fg-ops-field">
                      <label>Email</label>
                      <input type="email" className="fg-ops-input" placeholder="staff@firstgear.in" value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} required />
                    </div>
                    <div className="fg-ops-field">
                      <label>Phone</label>
                      <input className="fg-ops-input" placeholder="+919822000000" value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} required />
                    </div>
                    <div className="fg-ops-field">
                      <label>Temporary Password</label>
                      <PasswordInput
                        className="fg-ops-input"
                        placeholder="Auto-generated if blank"
                        value={staffForm.password}
                        onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                      />
                    </div>
                    <button type="submit" className="fg-ops-btn is-primary" disabled={staffBusy}>
                      <UserPlus size={13} /> {staffBusy ? 'Creating...' : 'Create Staff Account'}
                    </button>
                  </form>
                </div>
              </div>

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <h2 className="fg-ops-panel-title">Users &amp; Staff Directory</h2>
                    <span className="fg-ops-tag">{users.length}</span>
                  </div>
                  <div className="fg-ops-toolbar-group">
                    <select
                      className="fg-ops-select"
                      style={{ width: 150 }}
                      value={userRoleFilter}
                      onChange={(e) => setUserRoleFilter(e.target.value)}
                    >
                      <option value="">All roles</option>
                      <option value="ADMIN">ADMIN</option>
                      <option value="FLEET_STAFF">FLEET_STAFF</option>
                      <option value="OFFICE_STAFF">OFFICE_STAFF</option>
                      <option value="INSTRUCTOR">INSTRUCTOR</option>
                      <option value="PARENT">PARENT</option>
                      <option value="CHILD">CHILD</option>
                      <option value="SELF">SELF</option>
                    </select>
                    <select
                      className="fg-ops-select"
                      style={{ width: 120 }}
                      value={userStatusFilter}
                      onChange={(e) => setUserStatusFilter(e.target.value)}
                    >
                      <option value="">All statuses</option>
                      <option value="true">Active</option>
                      <option value="false">Disabled</option>
                    </select>
                  </div>
                </div>
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead>
                      <tr>
                        <th>Name / Email</th>
                        <th>Role</th>
                        <th>Phone</th>
                        <th>Status</th>
                        <th className="is-r">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="fg-ops-empty-row">
                            No matching accounts.
                          </td>
                        </tr>
                      ) : (
                        users.map((u) => (
                          <tr key={u.id}>
                            <td>
                              <strong>{u.fullName || '—'}</strong>
                              <div className="fg-ops-panel-meta">{u.email || u.loginId || '—'}</div>
                            </td>
                            <td><span className="fg-ops-tag">{u.role}</span></td>
                            <td className="fg-ops-num">{u.phone || '—'}</td>
                            <td>
                              <span className={`fg-ops-tag ${u.isActive ? 'is-ok' : 'is-bad'}`}>
                                {u.isActive ? 'Active' : 'Disabled'}
                              </span>
                            </td>
                            <td className="is-r">
                              {u.id !== authUser.id && (
                                <button
                                  type="button"
                                  className={`fg-ops-btn ${u.isActive ? 'is-danger' : 'is-sm'}`}
                                  onClick={() => handleToggleUserStatus(u)}
                                >
                                  {u.isActive ? 'Disable' : 'Enable'}
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================= 4. PAYROLL ================= */}
          {tab === 'payroll' && (
            <>
              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Generate Instructor Payout</h2>
                  <span className="fg-ops-panel-meta">Based on verified hours taught</span>
                </div>
                <div className="fg-ops-panel-body">
                  <form className="fg-ops-form-grid" onSubmit={handleCreatePayout}>
                    <div className="fg-ops-field">
                      <label>Instructor UUID</label>
                      <input className="fg-ops-input" placeholder="UUID" value={payoutForm.instructorId} onChange={(e) => setPayoutForm({ ...payoutForm, instructorId: e.target.value })} required />
                    </div>
                    <div className="fg-ops-field">
                      <label>Period Start</label>
                      <input type="date" className="fg-ops-input" value={payoutForm.periodStart} onChange={(e) => setPayoutForm({ ...payoutForm, periodStart: e.target.value })} required />
                    </div>
                    <div className="fg-ops-field">
                      <label>Period End</label>
                      <input type="date" className="fg-ops-input" value={payoutForm.periodEnd} onChange={(e) => setPayoutForm({ ...payoutForm, periodEnd: e.target.value })} required />
                    </div>
                    <div className="fg-ops-field">
                      <label>Total Minutes Taught</label>
                      <input type="number" min="1" className="fg-ops-input" value={payoutForm.totalMinutes} onChange={(e) => setPayoutForm({ ...payoutForm, totalMinutes: e.target.value })} required />
                    </div>
                    <div className="fg-ops-field">
                      <label>Lessons Count</label>
                      <input type="number" min="0" className="fg-ops-input" value={payoutForm.lessonsTaught} onChange={(e) => setPayoutForm({ ...payoutForm, lessonsTaught: e.target.value })} />
                    </div>
                    <div className="fg-ops-field">
                      <label>Hourly Rate (₹)</label>
                      <input type="number" min="1" className="fg-ops-input" value={payoutForm.hourlyRateInr} onChange={(e) => setPayoutForm({ ...payoutForm, hourlyRateInr: e.target.value })} required />
                    </div>
                    <div className="fg-ops-field">
                      <label>Deductions (₹)</label>
                      <input type="number" min="0" className="fg-ops-input" value={payoutForm.deductionsInr} onChange={(e) => setPayoutForm({ ...payoutForm, deductionsInr: e.target.value })} />
                    </div>
                    <button type="submit" className="fg-ops-btn is-primary">
                      <Plus size={13} /> Create Payout
                    </button>
                  </form>
                </div>
              </div>

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Payout Ledger</h2>
                  <span className="fg-ops-panel-meta">{payouts.length} records</span>
                </div>
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead>
                      <tr>
                        <th>Instructor</th>
                        <th>Period</th>
                        <th className="is-r">Hours</th>
                        <th className="is-r">Rate/hr</th>
                        <th className="is-r">Gross</th>
                        <th className="is-r">Deductions</th>
                        <th className="is-r">Net</th>
                        <th>Status</th>
                        <th className="is-r">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payouts.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="fg-ops-empty-row">
                            No instructor payouts created yet.
                          </td>
                        </tr>
                      ) : (
                        payouts.map((p) => (
                          <tr key={p.id}>
                            <td className="fg-ops-mono">{String(p.instructorId).slice(0, 12)}</td>
                            <td className="fg-ops-num">{p.periodStart} → {p.periodEnd}</td>
                            <td className="is-r">{p.totalHours}h</td>
                            <td className="is-r">{fmtInr(p.hourlyRateInr)}</td>
                            <td className="is-r">{fmtInr(p.grossInr)}</td>
                            <td className="is-r">{fmtInr(p.deductionsInr)}</td>
                            <td className="is-r"><strong>{fmtInr(p.netInr)}</strong></td>
                            <td>
                              <span
                                className={`fg-ops-tag ${
                                  p.status === 'PAID'
                                    ? 'is-ok'
                                    : p.status === 'APPROVED'
                                    ? 'is-warn'
                                    : ''
                                }`}
                              >
                                {p.status}
                              </span>
                            </td>
                            <td className="is-r">
                              {p.status === 'PENDING' && (
                                <button type="button" className="fg-ops-btn is-sm" onClick={() => handleApprovePayout(p.id)}>
                                  Approve
                                </button>
                              )}
                              {p.status === 'APPROVED' && payingId !== p.id && (
                                <button type="button" className="fg-ops-btn is-primary is-sm" onClick={() => setPayingId(p.id)}>
                                  Mark Paid
                                </button>
                              )}
                              {payingId === p.id && (
                                <div className="fg-ops-toolbar-group" style={{ justifyContent: 'flex-end' }}>
                                  <select
                                    className="fg-ops-select"
                                    style={{ width: 76, height: 28 }}
                                    value={payRefForm.paymentMethod}
                                    onChange={(e) => setPayRefForm({ ...payRefForm, paymentMethod: e.target.value })}
                                  >
                                    <option value="UPI">UPI</option>
                                    <option value="CASH">Cash</option>
                                    <option value="CARD">Card</option>
                                  </select>
                                  <input
                                    className="fg-ops-input"
                                    style={{ width: 110, height: 28 }}
                                    placeholder="Ref #"
                                    value={payRefForm.paymentRef}
                                    onChange={(e) => setPayRefForm({ ...payRefForm, paymentRef: e.target.value })}
                                  />
                                  <button type="button" className="fg-ops-btn is-primary is-sm" onClick={() => handlePayPayout(p.id)}>
                                    Confirm
                                  </button>
                                </div>
                              )}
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

          {/* ================= 5. FLEET ================= */}
          {tab === 'fleet' && (
            <>
              {alerts.length > 0 && (
                <div className="fg-ops-alert">
                  <AlertTriangle size={14} />
                  <span>
                    <strong>{alerts.length} vehicle alert(s):</strong>{' '}
                    {alerts.map((a) => `${a.vehicleId} (${a.alerts.map((x) => x.message).join(', ')})`).join(' · ')}
                  </span>
                </div>
              )}

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Add Vehicle</h2>
                  <span className="fg-ops-panel-meta">Cars &amp; scooters</span>
                </div>
                <div className="fg-ops-panel-body">
                  <form className="fg-ops-form-grid" onSubmit={handleAddVehicle}>
                    <div className="fg-ops-field">
                      <label>Vehicle ID</label>
                      <input className="fg-ops-input" placeholder="CAR-01" value={vehicleForm.vehicleId} onChange={(e) => setVehicleForm({ ...vehicleForm, vehicleId: e.target.value })} required />
                    </div>
                    <div className="fg-ops-field">
                      <label>Reg. Number</label>
                      <input className="fg-ops-input" placeholder="MH-12-FG-1001" value={vehicleForm.registrationNo} onChange={(e) => setVehicleForm({ ...vehicleForm, registrationNo: e.target.value })} required />
                    </div>
                    <div className="fg-ops-field">
                      <label>Model / Label</label>
                      <input className="fg-ops-input" placeholder="Swift Dual-Control" value={vehicleForm.label} onChange={(e) => setVehicleForm({ ...vehicleForm, label: e.target.value })} required />
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                      <div className="fg-ops-field" style={{ flex: 1 }}>
                        <label>Type</label>
                        <select className="fg-ops-select" value={vehicleForm.vehicleType} onChange={(e) => setVehicleForm({ ...vehicleForm, vehicleType: e.target.value })}>
                          <option value="CAR">Car</option>
                          <option value="SCOOTER">Scooter</option>
                        </select>
                      </div>
                      <button type="submit" className="fg-ops-btn is-primary">
                        <Plus size={13} /> Add
                      </button>
                    </div>
                  </form>
                </div>
              </div>

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Fleet Registry</h2>
                  <span className="fg-ops-panel-meta">{vehicles.length} vehicles</span>
                </div>
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead>
                      <tr>
                        <th>Vehicle</th>
                        <th>Reg. No</th>
                        <th>Type</th>
                        <th>Status</th>
                        <th className="is-r">Breakdowns</th>
                        <th className="is-r">Running Cost</th>
                        <th className="is-r">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vehicles.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="fg-ops-empty-row">
                            No vehicles registered yet.
                          </td>
                        </tr>
                      ) : (
                        vehicles.map((v) => (
                          <tr key={v.vehicle_id}>
                            <td>
                              <strong>{v.vehicle_id}</strong> — {v.label}
                            </td>
                            <td className="fg-ops-mono">{v.registration_no}</td>
                            <td>{v.vehicle_type}</td>
                            <td>
                              <span className={`fg-ops-tag ${v.status === 'AVAILABLE' ? 'is-ok' : 'is-bad'}`}>
                                {v.status}
                              </span>
                            </td>
                            <td className="is-r">{v.breakdown_count}</td>
                            <td className="is-r">{fmtInr(v.total_running_cost_inr)}</td>
                            <td className="is-r">
                              <button type="button" className="fg-ops-btn is-danger" onClick={() => handleBreakdown(v.vehicle_id)}>
                                Flag Breakdown
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Traffic Fine Attribution</h2>
                  <span className="fg-ops-panel-meta">Match timestamp against lesson slots</span>
                </div>
                <div className="fg-ops-panel-body">
                  <form className="fg-ops-form-grid" onSubmit={handleTraceFine}>
                    <div className="fg-ops-field">
                      <label>Vehicle ID</label>
                      <input className="fg-ops-input" placeholder="CAR-07" value={fineQuery.vehicleId} onChange={(e) => setFineQuery({ ...fineQuery, vehicleId: e.target.value })} required />
                    </div>
                    <div className="fg-ops-field" style={{ gridColumn: 'span 2' }}>
                      <label>Timestamp (ISO 8601)</label>
                      <input className="fg-ops-input" placeholder="2026-12-26T07:15:00+05:30" value={fineQuery.timestamp} onChange={(e) => setFineQuery({ ...fineQuery, timestamp: e.target.value })} required />
                    </div>
                    <button type="submit" className="fg-ops-btn is-dark">
                      Trace Driver
                    </button>
                  </form>
                  {fineResult && (
                    <div className="fg-ops-alert" style={{ marginTop: 12 }}>
                      {fineResult.trace?.matched
                        ? `Matched: ${fineResult.trace.driverRecord.instructorName} with learner ${fineResult.trace.driverRecord.learnerName}`
                        : 'No lesson slot matched that vehicle and timestamp.'}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* ================= 6. ALERTS & NOTIFICATION QUEUE ================= */}
          {tab === 'notifications' && <NotificationsPanel onNotify={onNotify} />}

          {/* ================= 7. IMMUTABLE AUDIT LOG ================= */}
          {tab === 'audits' && (
            <div className="fg-ops-panel">
              <div className="fg-ops-panel-head">
                <h2 className="fg-ops-panel-title">Immutable Audit Log</h2>
                <div className="fg-ops-toolbar-group">
                  <select
                    className="fg-ops-select"
                    style={{ width: 140 }}
                    value={auditFilters.sourceService}
                    onChange={(e) => setAuditFilters({ ...auditFilters, sourceService: e.target.value })}
                  >
                    <option value="">All services</option>
                    <option value="auth">auth</option>
                    <option value="onboarding">onboarding</option>
                    <option value="scheduling">scheduling</option>
                    <option value="billing">billing</option>
                    <option value="fleet">fleet</option>
                    <option value="notifications">notifications</option>
                  </select>
                  <input
                    className="fg-ops-input"
                    style={{ width: 170 }}
                    placeholder="Event type exact..."
                    value={auditFilters.eventType}
                    onChange={(e) => setAuditFilters({ ...auditFilters, eventType: e.target.value })}
                  />
                  <input
                    className="fg-ops-input"
                    style={{ width: 160 }}
                    placeholder="Search payload..."
                    value={auditFilters.search}
                    onChange={(e) => setAuditFilters({ ...auditFilters, search: e.target.value })}
                  />
                  <select
                    className="fg-ops-select"
                    style={{ width: 82 }}
                    value={auditFilters.limit}
                    onChange={(e) => setAuditFilters({ ...auditFilters, limit: Number(e.target.value) })}
                  >
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                    <option value={200}>200</option>
                  </select>
                </div>
              </div>
              <div className="fg-ops-table-wrap">
                <table className="fg-ops-table">
                  <thead>
                    <tr>
                      <th style={{ width: 28 }}></th>
                      <th>Timestamp</th>
                      <th>Event</th>
                      <th>Service</th>
                      <th>Actor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {audits.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="fg-ops-empty-row">
                          No audit events match the current filters.
                        </td>
                      </tr>
                    ) : (
                      audits.map((a) => {
                        const open = expandedAuditId === a.id;
                        return (
                          <React.Fragment key={a.id}>
                            <tr
                              style={{ cursor: 'pointer' }}
                              onClick={() => setExpandedAuditId(open ? null : a.id)}
                            >
                              <td>
                                {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                              </td>
                              <td className="fg-ops-num">
                                {new Date(a.occurred_at).toLocaleString()}
                              </td>
                              <td className="fg-ops-mono">{a.event_type}</td>
                              <td><span className="fg-ops-tag">{a.source_service}</span></td>
                              <td className="fg-ops-mono">{a.actor_id || 'SYSTEM'}</td>
                            </tr>
                            {open && (
                              <tr>
                                <td colSpan={5} style={{ background: '#f9fafb', padding: 12 }}>
                                  <pre className="fg-ops-code-pre">
                                    {JSON.stringify(a.payload || {}, null, 2)}
                                  </pre>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
