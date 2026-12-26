import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  UserPlus,
} from 'lucide-react';
import {
  ADMIN_METRICS,
  AUDIT_EVENTS,
  CANDIDATE_INSTRUCTORS,
  COURSES,
  INSTRUCTOR_TODAY_SCHEDULE,
  LEARNER_UPCOMING_SLOTS,
  LL_MOCK_QUESTIONS,
  SAMPLE_LEADS,
  VEHICLES,
} from '../lib/data.js';
import { getRoleConfig } from '../lib/roleConfig.js';
import QuickActions from './QuickActions.jsx';

/* Reusable inline LL Mock Test (used ONLY by CHILD and SELF) */
function InlineMockTest() {
  const [answers, setAnswers] = useState({});
  const [submitted, setSubmitted] = useState(false);

  const score = LL_MOCK_QUESTIONS.reduce(
    (sum, q, idx) => sum + (answers[idx] === q.answerIndex ? 1 : 0),
    0
  );
  const readiness = score >= 4 ? 'READY' : score >= 3 ? 'ALMOST_READY' : 'NOT_READY';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {submitted && (
        <div className={`fg-panel-card ${score >= 4 ? 'is-success' : ''}`}>
          <div className="fg-row-between">
            <strong>
              Score: {score} / {LL_MOCK_QUESTIONS.length}
            </strong>
            <span
              style={{
                fontWeight: 800,
                fontSize: '0.72rem',
                padding: '3px 10px',
                borderRadius: 999,
                background: '#0A111F',
                color: '#FFD200',
              }}
            >
              {readiness}
            </span>
          </div>
          <span style={{ fontSize: '0.82rem' }}>
            {score >= 4
              ? 'Ready for the real Learner’s Licence test.'
              : 'Review the explanations below and retry once more.'}
          </span>
        </div>
      )}

      {LL_MOCK_QUESTIONS.map((q, qIdx) => (
        <div key={q.id} className="fg-panel-card">
          <strong style={{ fontSize: '0.88rem' }}>
            {qIdx + 1}. {q.question}
          </strong>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {q.options.map((opt, oIdx) => {
              const isSelected = answers[qIdx] === oIdx;
              const cls = submitted
                ? oIdx === q.answerIndex
                  ? 'is-correct'
                  : isSelected
                  ? 'is-wrong'
                  : ''
                : isSelected
                ? 'is-selected'
                : '';
              return (
                <button
                  key={opt}
                  type="button"
                  className={`fg-quiz-option ${cls}`}
                  onClick={() => !submitted && setAnswers((p) => ({ ...p, [qIdx]: oIdx }))}
                >
                  {opt}
                </button>
              );
            })}
          </div>
          {submitted && (
            <span style={{ fontSize: '0.76rem', color: 'var(--color-muted)' }}>
              {q.explanation}
            </span>
          )}
        </div>
      ))}

      {!submitted ? (
        <button
          type="button"
          className="btn-primary"
          style={{ alignSelf: 'flex-start' }}
          disabled={Object.keys(answers).length < LL_MOCK_QUESTIONS.length}
          onClick={() => setSubmitted(true)}
        >
          Grade my mock test
        </button>
      ) : (
        <button
          type="button"
          className="fg-btn-outline"
          style={{ alignSelf: 'flex-start' }}
          onClick={() => {
            setAnswers({});
            setSubmitted(false);
          }}
        >
          Retry practice test
        </button>
      )}
    </div>
  );
}

/* Reusable RTO Dates calculator / tracker */
function InlineRtoDates({ readOnly = false }) {
  const [llDate, setLlDate] = useState('2026-12-01');
  const parsed = new Date(llDate);
  const validDate = !Number.isNaN(parsed.getTime());
  const minTestDate = validDate ? new Date(parsed.getTime() + 30 * 86400000) : null;
  const expiryDate = validDate ? new Date(parsed.getTime() + 180 * 86400000) : null;

  return (
    <div className="fg-panel-card">
      <strong style={{ fontSize: '0.94rem' }}>
        {readOnly ? 'Learner’s Licence & RTO Dates (Read-Only)' : 'RTO Pipeline Date Tracker'}
      </strong>
      {!readOnly ? (
        <div className="fg-field" style={{ maxWidth: 300 }}>
          <label htmlFor="ws-ll-date">Learner’s Licence (LL) issue date</label>
          <input
            id="ws-ll-date"
            type="date"
            className="fg-input"
            value={llDate}
            onChange={(e) => setLlDate(e.target.value)}
          />
        </div>
      ) : (
        <div style={{ fontSize: '0.84rem', color: 'var(--color-muted)' }}>
          LL Issued: <strong>01 Dec 2026</strong> · Practised vehicle: <strong>Car 4</strong>
        </div>
      )}
      {validDate && (
        <div className="fg-kv-grid">
          <div className="fg-kv-box">
            <span className="fg-kv-label">Earliest RTO test (30 days)</span>
            <span className="fg-kv-val">
              {minTestDate.toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })}
            </span>
          </div>
          <div className="fg-kv-box">
            <span className="fg-kv-label">LL expiry (6 months)</span>
            <span className="fg-kv-val">
              {expiryDate.toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

/* Reusable GST & Offline Payment / Invoice Panel (NEVER rendered for CHILD or INSTRUCTOR or FIELD_STAFF) */
function InlineBillingPanel({ allowOfflineEntry = false, onOpenGst, onNotify }) {
  const [courseCode, setCourseCode] = useState('CAR_PLUS_LICENCE');
  const [payMode, setPayMode] = useState('UPI');
  const [payAmount, setPayAmount] = useState('5250');
  const [receipts, setReceipts] = useState([
    { id: 'FG/2026-27/000142', learner: 'Ananya Patil', amount: '₹5,250', mode: 'UPI', status: 'PARTIALLY PAID' },
  ]);

  const selectedCourse = COURSES.find((c) => c.code === courseCode) || COURSES[1];

  const handleRecordPayment = (e) => {
    e.preventDefault();
    const id = `FG/2026-27/000${143 + receipts.length}`;
    setReceipts((prev) => [
      { id, learner: 'Walk-in / Linked Learner', amount: `₹${Number(payAmount || 0).toLocaleString('en-IN')}`, mode: payMode, status: 'RECORDED' },
      ...prev,
    ]);
    onNotify(`Offline ${payMode} payment recorded (${id}).`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="fg-panel-card">
        <div className="fg-row-between" style={{ flexWrap: 'wrap' }}>
          <strong style={{ fontSize: '0.94rem' }}>Invoice FG/2026-27/000142 · Car + Licence</strong>
          <button type="button" className="fg-btn-outline" onClick={onOpenGst}>
            Open GST Fee Split Calculator
          </button>
        </div>
        <div className="fg-kv-grid">
          <div className="fg-kv-box">
            <span className="fg-kv-label">Paid (UPI on join)</span>
            <span className="fg-kv-val">₹5,250</span>
          </div>
          <div className="fg-kv-box">
            <span className="fg-kv-label">Balance before test</span>
            <span className="fg-kv-val">₹5,250</span>
          </div>
        </div>
        <div style={{ fontSize: '0.8rem', color: 'var(--color-muted)' }}>
          Separates taxable training fee (<strong>₹9,000 + GST</strong>) from pass-through government RTO fee (<strong>₹1,500 at 0% GST</strong>).
        </div>
      </div>

      {allowOfflineEntry && (
        <form className="fg-panel-card fg-form" onSubmit={handleRecordPayment}>
          <strong style={{ fontSize: '0.92rem' }}>Record Offline Payment (Cash / Card / UPI)</strong>
          <div className="fg-kv-grid">
            <div className="fg-field">
              <label htmlFor="off-course">Course</label>
              <select
                id="off-course"
                className="fg-select"
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
              >
                {COURSES.slice(0, 4).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name} (₹{c.totalInr.toLocaleString('en-IN')})
                  </option>
                ))}
              </select>
            </div>
            <div className="fg-field">
              <label htmlFor="off-mode">Payment Mode</label>
              <select
                id="off-mode"
                className="fg-select"
                value={payMode}
                onChange={(e) => setPayMode(e.target.value)}
              >
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="CARD">Card</option>
              </select>
            </div>
          </div>
          <div className="fg-row-between" style={{ flexWrap: 'wrap' }}>
            <div className="fg-field" style={{ minWidth: 220, flex: 1 }}>
              <label htmlFor="off-amt">Amount (INR) · {selectedCourse.name}</label>
              <input
                id="off-amt"
                type="number"
                min="1"
                className="fg-input"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn-primary" style={{ alignSelf: 'flex-end' }}>
              Record Payment
            </button>
          </div>
          {receipts.map((r) => (
            <div key={r.id} className="fg-row-between" style={{ fontSize: '0.8rem', borderTop: '1px solid var(--color-border)', paddingTop: 8 }}>
              <span><strong>{r.id}</strong> · {r.mode}</span>
              <span><strong>{r.amount}</strong> ({r.status})</span>
            </div>
          ))}
        </form>
      )}
    </div>
  );
}

export default function RoleWorkspace({
  authUser,
  activeTab,
  gatewayOnline,
  onSelectTab,
  onOpenModal,
  onProfileComplete,
  onNotify,
}) {
  const roleCfg = getRoleConfig(authUser.role);

  /* Shared local state per isolated session */
  const [range, setRange] = useState('monthly');
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState('OFFICE_STAFF');
  const [seededStaff, setSeededStaff] = useState([]);

  const [candidates, setCandidates] = useState(CANDIDATE_INSTRUCTORS);
  const [selectedCandidateId, setSelectedCandidateId] = useState(CANDIDATE_INSTRUCTORS[0].id);
  const [evalScore, setEvalScore] = useState(8);
  const [evalResult, setEvalResult] = useState(null);

  const [leads, setLeads] = useState(SAMPLE_LEADS);

  const [skills, setSkills] = useState([
    { name: 'Steering & city traffic', status: 'Strong' },
    { name: 'Reverse parking', status: 'Focus next' },
    { name: 'Hill start & clutch', status: 'Focus next' },
  ]);
  const [newPassword, setNewPassword] = useState('');
  const [shift, setShift] = useState('MORNING');
  const [specialization, setSpecialization] = useState('CAR');

  const [cancelHours, setCancelHours] = useState(4);

  const metrics = ADMIN_METRICS[range];
  const selectedCandidate = candidates.find((c) => c.id === selectedCandidateId) || candidates[0];

  const exportCsv = () => {
    const csv = `Range,Revenue,PendingDues,Conversion,PassRate\n${range},"${metrics.revenue}","${metrics.pendingDues}",${metrics.conversion},${metrics.passRate}\n`;
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `firstgear-analytics-${range}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Exported firstgear-analytics-${range}.csv`);
  };

  const handleSeedStaff = (e) => {
    e.preventDefault();
    if (!staffName.trim()) return;
    setSeededStaff((prev) => [
      { name: staffName.trim(), role: staffRole, time: 'Just now' },
      ...prev,
    ]);
    onNotify(`Seeded ${staffRole} account for ${staffName.trim()}.`);
    setStaffName('');
  };

  const handleEvaluate = (outcome) => {
    const tempId = `INS-${Math.floor(100 + Math.random() * 900)}`;
    setCandidates((prev) =>
      prev.map((c) => (c.id === selectedCandidate.id ? { ...c, status: outcome } : c))
    );
    setEvalResult({
      outcome,
      candidate: selectedCandidate.name,
      score: evalScore,
      tempId,
      tempPass: outcome === 'PASS' ? `FG#${Math.floor(1000 + Math.random() * 8999)}` : null,
    });
    onNotify(
      outcome === 'PASS'
        ? `INSTRUCTOR_PASSED emitted → temp login ${tempId} generated.`
        : `${selectedCandidate.name} marked FAIL.`
    );
  };

  const toggleSkill = (idx) => {
    setSkills((prev) =>
      prev.map((s, i) =>
        i === idx ? { ...s, status: s.status === 'Strong' ? 'Focus next' : 'Strong' } : s
      )
    );
  };

  const handleCompleteInstructorProfile = (e) => {
    e.preventDefault();
    onProfileComplete();
    onNotify(`Password updated & profile completed (${shift} · ${specialization}).`);
  };

  return (
    <div style={{ minHeight: '72vh', backgroundColor: 'var(--color-canvas)' }}>
      {/* Workspace Header Band */}
      <section className="fg-band fg-band-surface" style={{ paddingTop: 32, paddingBottom: 28 }}>
        <div className="fg-container" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="fg-row-between" style={{ flexWrap: 'wrap' }}>
            <div>
              <span className="fg-eyebrow-dark">{roleCfg.label} Workspace</span>
              <h1 className="fg-section-title" style={{ marginTop: 8 }}>
                {roleCfg.workspaceTitle}
              </h1>
              <p className="fg-spotlight-lead" style={{ margin: '6px 0 0' }}>
                {roleCfg.workspaceSubtitle}
              </p>
            </div>
            <div className="fg-status-bar" style={{ minWidth: 260 }}>
              <span>API Gateway (:8080)</span>
              <span className={`fg-status-pill ${gatewayOnline ? 'is-live' : ''}`}>
                {gatewayOnline ? 'Live Connected' : 'Demo Preview Mode'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Filtered Role QuickActions */}
      <QuickActions
        authUser={authUser}
        onSelectNavTab={onSelectTab}
        onOpenModal={onOpenModal}
      />

      {/* Active Role Tab Bar & Content */}
      <section className="fg-container" style={{ paddingBottom: 72 }}>
        <div className="fg-tabs" role="tablist" aria-label={`${roleCfg.label} sections`}>
          {roleCfg.workspaceTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              className={`fg-tab ${activeTab === t.id ? 'is-active' : ''}`}
              onClick={() => onSelectTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div style={{ marginTop: 22, display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* =================== ADMIN =================== */}
          {authUser.role === 'ADMIN' && activeTab === 'analytics' && (
            <>
              <div className="fg-row-between" style={{ flexWrap: 'wrap' }}>
                <div className="fg-role-grid">
                  {['daily', 'weekly', 'monthly'].map((r) => (
                    <button
                      key={r}
                      type="button"
                      className={`fg-role-chip ${range === r ? 'is-active' : ''}`}
                      onClick={() => setRange(r)}
                    >
                      {r[0].toUpperCase() + r.slice(1)}
                    </button>
                  ))}
                </div>
                <button type="button" className="fg-btn-outline" onClick={exportCsv}>
                  <Download size={16} /> Export CSV
                </button>
              </div>
              <div className="fg-kpi-grid">
                <div className="fg-kpi-item">
                  <div className="fg-kpi-value">{metrics.revenue}</div>
                  <div className="fg-kpi-label">Revenue ({range})</div>
                </div>
                <div className="fg-kpi-item">
                  <div className="fg-kpi-value">{metrics.pendingDues}</div>
                  <div className="fg-kpi-label">Pending Dues</div>
                </div>
                <div className="fg-kpi-item">
                  <div className="fg-kpi-value">{metrics.conversion}</div>
                  <div className="fg-kpi-label">Enquiry Conversion</div>
                </div>
                <div className="fg-kpi-item">
                  <div className="fg-kpi-value">{metrics.passRate}</div>
                  <div className="fg-kpi-label">First-Try Pass Rate</div>
                </div>
              </div>
              <div className="fg-panel-card" style={{ fontSize: '0.88rem' }}>
                <div><strong>Top Course:</strong> {metrics.topCourse}</div>
                <div><strong>Fleet Running Cost:</strong> {metrics.fleetCost}</div>
                <div style={{ color: '#991b1b', fontWeight: 700 }}>
                  Repeat-breakdown flag: Car 7 (3 incidents this month)
                </div>
              </div>
            </>
          )}

          {authUser.role === 'ADMIN' && activeTab === 'audits' && (
            <div className="fg-panel-card">
              <strong style={{ fontSize: '0.94rem' }}>Immutable Audit Log (audit.audit_logs)</strong>
              {AUDIT_EVENTS.map((ev) => (
                <div key={ev.id} style={{ fontSize: '0.84rem', paddingBottom: 10, borderBottom: '1px solid var(--color-border)' }}>
                  <div className="fg-row-between">
                    <code style={{ fontWeight: 800, color: 'var(--color-ink)' }}>{ev.event}</code>
                    <span style={{ color: 'var(--color-muted)' }}>{ev.time}</span>
                  </div>
                  <div>{ev.detail}</div>
                  <div style={{ color: 'var(--color-muted)' }}>{ev.actor}</div>
                </div>
              ))}
            </div>
          )}

          {authUser.role === 'ADMIN' && activeTab === 'staff' && (
            <form className="fg-panel-card fg-form" onSubmit={handleSeedStaff}>
              <strong style={{ fontSize: '0.94rem' }}>Seed Staff Accounts (POST /api/admin/staff)</strong>
              <div className="fg-kv-grid">
                <input
                  className="fg-input"
                  placeholder="Staff full name"
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  required
                />
                <select
                  className="fg-select"
                  value={staffRole}
                  onChange={(e) => setStaffRole(e.target.value)}
                >
                  <option value="OFFICE_STAFF">OFFICE_STAFF</option>
                  <option value="FIELD_STAFF">FIELD_STAFF</option>
                </select>
              </div>
              <button type="submit" className="btn-primary" style={{ alignSelf: 'flex-start' }}>
                <UserPlus size={16} /> Seed Staff Account
              </button>
              {seededStaff.map((s, i) => (
                <div key={i} style={{ fontSize: '0.82rem' }}>
                  Created <strong>{s.name}</strong> ({s.role}) · {s.time}
                </div>
              ))}
            </form>
          )}

          {authUser.role === 'ADMIN' && activeTab === 'payroll' && (
            <div className="fg-panel-card">
              <strong style={{ fontSize: '0.94rem' }}>Instructor Payroll (GET /api/admin/payroll/instructors)</strong>
              {[
                { name: 'Rajesh Kulkarni', hrs: '94.5 hrs', pay: '₹33,075', status: 'APPROVED' },
                { name: 'Meera Joshi', hrs: '82.0 hrs', pay: '₹28,700', status: 'PENDING' },
                { name: 'Sanjay Bhosale', hrs: '76.5 hrs', pay: '₹26,775', status: 'PAID' },
              ].map((p) => (
                <div key={p.name} className="fg-row-between" style={{ fontSize: '0.88rem', paddingBottom: 8, borderBottom: '1px solid var(--color-border)' }}>
                  <span><strong>{p.name}</strong> · {p.hrs}</span>
                  <span><strong>{p.pay}</strong> ({p.status})</span>
                </div>
              ))}
            </div>
          )}

          {authUser.role === 'ADMIN' && activeTab === 'fleet' && (
            <div className="fg-panel-card">
              <div className="fg-row-between" style={{ flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '0.94rem' }}>Fleet Overview (12 dual-control cars &amp; 6 scooters)</strong>
                <button
                  type="button"
                  className="fg-btn-outline"
                  onClick={() => onOpenModal({ type: 'breakdown', initialTab: 'fleet' })}
                >
                  Open Fleet &amp; Breakdown Dispatch
                </button>
              </div>
              {VEHICLES.map((v) => (
                <div key={v.id} className="fg-row-between" style={{ fontSize: '0.84rem', paddingBottom: 8, borderBottom: '1px solid var(--color-border)' }}>
                  <div>
                    <strong>{v.label}</strong>
                    <div style={{ color: 'var(--color-muted)' }}>
                      Fuel MTD: {v.fuelMtd} · Insurance due: {v.insuranceDue} · Prior breakdowns: {v.breakdowns}
                    </div>
                  </div>
                  <span style={{ fontWeight: 800, fontSize: '0.7rem', padding: '4px 10px', borderRadius: 999, background: v.status === 'ACTIVE' || v.status === 'STANDBY' ? '#dcfce7' : '#fee2e2', color: v.status === 'ACTIVE' || v.status === 'STANDBY' ? '#166534' : '#991b1b' }}>
                    {v.status}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* =================== FIELD_STAFF =================== */}
          {authUser.role === 'FIELD_STAFF' && activeTab === 'queue' && (
            <div className="fg-panel-card">
              <strong style={{ fontSize: '0.94rem' }}>Pending Candidate Instructors Queue</strong>
              {candidates.map((c) => (
                <div key={c.id} className="fg-row-between" style={{ fontSize: '0.86rem', paddingBottom: 10, borderBottom: '1px solid var(--color-border)' }}>
                  <div>
                    <strong>{c.name}</strong> ({c.id})
                    <div style={{ color: 'var(--color-muted)', fontSize: '0.8rem' }}>
                      Vehicle: {c.vehicleType} · Experience: {c.experience}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontWeight: 800, fontSize: '0.72rem', padding: '4px 10px', borderRadius: 999, background: c.status === 'PASS' ? '#dcfce7' : c.status === 'FAIL' ? '#fee2e2' : '#FFD200', color: c.status === 'PASS' ? '#166534' : c.status === 'FAIL' ? '#991b1b' : '#0A111F' }}>
                      {c.status}
                    </span>
                    <button
                      type="button"
                      className="fg-btn-outline"
                      onClick={() => {
                        setSelectedCandidateId(c.id);
                        onSelectTab('evaluate');
                      }}
                    >
                      Evaluate
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {authUser.role === 'FIELD_STAFF' && activeTab === 'evaluate' && (
            <div className="fg-panel-card">
              <strong style={{ fontSize: '0.94rem' }}>Practical Skill Evaluation (POST /api/field/evaluations)</strong>
              <div className="fg-kv-grid">
                <div className="fg-field">
                  <label htmlFor="fld-cand">Candidate instructor</label>
                  <select
                    id="fld-cand"
                    className="fg-select"
                    value={selectedCandidateId}
                    onChange={(e) => setSelectedCandidateId(e.target.value)}
                  >
                    {candidates.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.vehicleType})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="fg-field">
                  <label htmlFor="fld-score">Road &amp; teaching score (/10)</label>
                  <input
                    id="fld-score"
                    type="number"
                    min="1"
                    max="10"
                    className="fg-input"
                    value={evalScore}
                    onChange={(e) => setEvalScore(Number(e.target.value) || 1)}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="btn-primary" onClick={() => handleEvaluate('PASS')}>
                  Mark PASS &amp; Generate Login
                </button>
                <button type="button" className="fg-btn-outline" onClick={() => handleEvaluate('FAIL')}>
                  Mark FAIL
                </button>
              </div>
              {evalResult && (
                <div className={`fg-panel-card ${evalResult.outcome === 'PASS' ? 'is-success' : 'is-danger'}`} style={{ fontSize: '0.84rem' }}>
                  <strong>
                    {evalResult.candidate}: {evalResult.outcome} ({evalResult.score}/10)
                  </strong>
                  {evalResult.outcome === 'PASS' ? (
                    <span>
                      Temp Login ID: <strong>{evalResult.tempId}</strong> · Temp Password:{' '}
                      <strong>{evalResult.tempPass}</strong> (<code>mustChangePassword: true</code>,{' '}
                      <code>profileComplete: false</code>).
                    </span>
                  ) : (
                    <span>No instructor credentials generated.</span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* =================== OFFICE_STAFF =================== */}
          {authUser.role === 'OFFICE_STAFF' && activeTab === 'enquiries' && (
            <div className="fg-panel-card">
              <strong style={{ fontSize: '0.94rem' }}>Unified Enquiry CRM (Phone / Walk-in / WhatsApp)</strong>
              {leads.map((l) => (
                <div key={l.id} className="fg-row-between" style={{ fontSize: '0.86rem', paddingBottom: 10, borderBottom: '1px solid var(--color-border)' }}>
                  <span>
                    <strong>{l.name}</strong> · {l.source} · {l.vehicle}
                  </span>
                  {l.status === 'CONVERTED' ? (
                    <span style={{ fontWeight: 800, color: '#166534' }}>CONVERTED</span>
                  ) : (
                    <button
                      type="button"
                      className="fg-skill-toggle-btn is-focus"
                      onClick={() => {
                        setLeads((prev) =>
                          prev.map((x) => (x.id === l.id ? { ...x, status: 'CONVERTED' } : x))
                        );
                        onNotify(`Converted ${l.name} with zero re-entry.`);
                      }}
                    >
                      Convert Trial →
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {authUser.role === 'OFFICE_STAFF' && activeTab === 'register' && (
            <div className="fg-panel-card">
              <strong style={{ fontSize: '0.94rem' }}>Dual-Track Registration (Track A: SELF · Track B: PARENT + CHILD)</strong>
              <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--color-muted)' }}>
                Launch the guided registration drawer to enroll adult learners or linked minor + paying parent accounts with once-only document collection.
              </p>
              <button
                type="button"
                className="btn-primary"
                style={{ alignSelf: 'flex-start' }}
                onClick={() => onOpenModal({ type: 'booking', mode: 'register' })}
              >
                <UserPlus size={16} /> Open Dual-Track Registration
              </button>
            </div>
          )}

          {authUser.role === 'OFFICE_STAFF' && activeTab === 'billing' && (
            <InlineBillingPanel
              allowOfflineEntry
              onOpenGst={() => onOpenModal({ type: 'gst' })}
              onNotify={onNotify}
            />
          )}

          {authUser.role === 'OFFICE_STAFF' && activeTab === 'rto' && (
            <InlineRtoDates />
          )}

          {/* =================== INSTRUCTOR =================== */}
          {authUser.role === 'INSTRUCTOR' && (
            <>
              {!authUser.profileComplete && (
                <form className="fg-panel-card fg-form" style={{ border: '2px solid var(--color-ink)' }} onSubmit={handleCompleteInstructorProfile}>
                  <strong style={{ fontSize: '0.94rem' }}>First-Login Setup Required (profileComplete: false)</strong>
                  <span style={{ fontSize: '0.82rem', color: 'var(--color-muted)' }}>
                    Set your new password, preferred shift, and vehicle specialization to unlock your full profile.
                  </span>
                  <div className="fg-kv-grid">
                    <div className="fg-field">
                      <label htmlFor="ins-new-pw">New password</label>
                      <input
                        id="ins-new-pw"
                        type="password"
                        className="fg-input"
                        required
                        placeholder="Minimum 8 characters"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                      />
                    </div>
                    <div className="fg-field">
                      <label htmlFor="ins-shift">Shift &amp; vehicle</label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <select id="ins-shift" className="fg-select" value={shift} onChange={(e) => setShift(e.target.value)}>
                          <option value="MORNING">MORNING</option>
                          <option value="EVENING">EVENING</option>
                        </select>
                        <select aria-label="Vehicle specialization" className="fg-select" value={specialization} onChange={(e) => setSpecialization(e.target.value)}>
                          <option value="CAR">CAR</option>
                          <option value="SCOOTER">SCOOTER</option>
                        </select>
                      </div>
                    </div>
                  </div>
                  <button type="submit" className="fg-btn-dark" style={{ alignSelf: 'flex-start' }}>
                    Complete First-Login Setup
                  </button>
                </form>
              )}

              {activeTab === 'schedule' && (
                <div className="fg-panel-card">
                  <div className="fg-row-between" style={{ flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '0.94rem' }}>Today’s Assigned Schedule · {authUser.assignedVehicle || 'Car 4'}</strong>
                    <button
                      type="button"
                      className="fg-btn-outline"
                      onClick={() => onOpenModal({ type: 'breakdown', initialTab: 'breakdown' })}
                    >
                      <AlertTriangle size={15} /> Report Vehicle Breakdown
                    </button>
                  </div>
                  {INSTRUCTOR_TODAY_SCHEDULE.map((sl) => (
                    <div key={sl.id} className="fg-row-between" style={{ fontSize: '0.86rem', paddingBottom: 8, borderBottom: '1px solid var(--color-border)' }}>
                      <div>
                        <strong>{sl.time} · {sl.learner}</strong>
                        <div style={{ fontSize: '0.78rem', color: 'var(--color-muted)' }}>
                          {sl.lesson} · Pick-up: {sl.pickup}
                        </div>
                      </div>
                      <span style={{ fontWeight: 800, fontSize: '0.7rem', padding: '4px 10px', borderRadius: 999, background: sl.status === 'COMPLETED' ? '#dcfce7' : '#FFD200', color: sl.status === 'COMPLETED' ? '#166534' : '#0A111F' }}>
                        {sl.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {activeTab === 'skills' && (
                <div className="fg-panel-card">
                  <strong style={{ fontSize: '0.94rem' }}>Interactive Post-Lesson Skill Logger</strong>
                  <span style={{ fontSize: '0.82rem', color: 'var(--color-muted)' }}>
                    Tap a rating to update shared progress for the learner and paying parent.
                  </span>
                  {skills.map((s, idx) => (
                    <div key={s.name} className="fg-row-between" style={{ fontSize: '0.88rem' }}>
                      <span>{s.name}</span>
                      <button
                        type="button"
                        className={`fg-skill-toggle-btn ${s.status === 'Strong' ? 'is-ready' : 'is-focus'}`}
                        onClick={() => toggleSkill(idx)}
                      >
                        {s.status}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {activeTab === 'payout' && (
                <div className="fg-kv-grid">
                  <div className="fg-kv-box">
                    <span className="fg-kv-label">Verified Hours Taught (MTD)</span>
                    <span className="fg-kv-val">94.5 hrs</span>
                  </div>
                  <div className="fg-kv-box">
                    <span className="fg-kv-label">Projected Payout</span>
                    <span className="fg-kv-val">₹33,075</span>
                  </div>
                </div>
              )}
            </>
          )}

          {/* =================== PARENT / CHILD / SELF =================== */}
          {(authUser.role === 'PARENT' || authUser.role === 'CHILD' || authUser.role === 'SELF') && activeTab === 'schedule' && (
            <>
              <div className="fg-panel-card is-dark">
                <div className="fg-row-between" style={{ flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '1rem' }}>
                    {authUser.role === 'PARENT' ? `${authUser.linkedChildName} · ` : ''}Car + Licence · Lesson 12 of 20
                  </strong>
                  <span style={{ background: '#FFD200', color: '#0A111F', fontSize: '0.72rem', fontWeight: 800, padding: '4px 10px', borderRadius: 999 }}>
                    8 remaining
                  </span>
                </div>
                <div className="fg-phone-progress-track" aria-hidden="true">
                  <div className="fg-phone-progress-fill" style={{ width: '60%' }} />
                </div>
                {authUser.role !== 'CHILD' && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, fontSize: '0.82rem' }}>
                    <label style={{ color: 'rgba(255,255,255,0.88)' }}>
                      3-hour cancellation simulator (hours ahead):
                      <input
                        type="number"
                        min="0"
                        max="24"
                        value={cancelHours}
                        onChange={(e) => setCancelHours(Number(e.target.value) || 0)}
                        style={{ width: 64, marginLeft: 8, padding: '4px 8px', borderRadius: 6, border: 'none', color: '#0A111F' }}
                      />
                    </label>
                    <span style={{ background: cancelHours < 3 ? '#fee2e2' : '#dcfce7', color: cancelHours < 3 ? '#991b1b' : '#166534', fontWeight: 800, padding: '4px 10px', borderRadius: 999 }}>
                      {cancelHours < 3 ? 'LATE_CANCEL (-1 lesson)' : 'Free reschedule'}
                    </span>
                  </div>
                )}
              </div>

              <div className="fg-panel-card">
                <div className="fg-row-between" style={{ flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '0.94rem' }}>Upcoming Scheduled Lessons</strong>
                  {authUser.role !== 'CHILD' && (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => onOpenModal({ type: 'booking', mode: 'extraLesson' })}
                    >
                      Book Extra Lesson (₹450)
                    </button>
                  )}
                </div>
                {LEARNER_UPCOMING_SLOTS.map((s) => (
                  <div key={s.id} className="fg-row-between" style={{ fontSize: '0.86rem', paddingBottom: 8, borderBottom: '1px solid var(--color-border)' }}>
                    <div>
                      <strong>{s.date} · {s.time}</strong>
                      <div style={{ fontSize: '0.78rem', color: 'var(--color-muted)' }}>
                        {s.instructor} · {s.vehicle} · {s.pickup}
                      </div>
                    </div>
                    <span style={{ fontWeight: 800, fontSize: '0.7rem', padding: '4px 10px', borderRadius: 999, background: 'var(--color-surface)', color: 'var(--color-ink)' }}>
                      {s.type}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}

          {(authUser.role === 'PARENT' || authUser.role === 'CHILD' || authUser.role === 'SELF') && activeTab === 'progress' && (
            <div className="fg-panel-card">
              <strong style={{ fontSize: '0.94rem' }}>Shared Skill Progress</strong>
              {skills.map((s) => (
                <div key={s.name} className="fg-row-between" style={{ fontSize: '0.88rem' }}>
                  <span>{s.name}</span>
                  <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '4px 10px', borderRadius: 999, background: s.status === 'Strong' ? '#dcfce7' : '#FFD200', color: s.status === 'Strong' ? '#166534' : '#0A111F' }}>
                    {s.status}
                  </span>
                </div>
              ))}
            </div>
          )}

          {(authUser.role === 'CHILD' || authUser.role === 'SELF') && activeTab === 'mockTest' && (
            <InlineMockTest />
          )}

          {(authUser.role === 'PARENT' || authUser.role === 'CHILD' || authUser.role === 'SELF') && activeTab === 'rto' && (
            <InlineRtoDates readOnly={authUser.role === 'CHILD'} />
          )}

          {(authUser.role === 'PARENT' || authUser.role === 'SELF') && activeTab === 'billing' && (
            <InlineBillingPanel
              onOpenGst={() => onOpenModal({ type: 'gst' })}
              onNotify={onNotify}
            />
          )}
        </div>
      </section>
    </div>
  );
}
