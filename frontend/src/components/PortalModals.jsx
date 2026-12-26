import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  LogIn,
  MessageSquare,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  CHAT_QUICK_REPLIES,
  COURSES,
  EXTRA_INSTRUCTORS,
  LL_MOCK_QUESTIONS,
  VEHICLES,
} from '../lib/data.js';
import {
  dispatchBreakdownSwap,
  fileToDocumentPayload,
  loginUser,
  registerParentChildUser,
  registerSelfUser,
  submitLeadOrBooking,
  traceTrafficFine,
} from '../lib/api.js';
import {
  isModalAllowedForRole,
} from '../lib/roleConfig.js';
import PasswordInput from './PasswordInput.jsx';

function GatewayBanner({ online }) {
  return (
    <div className="fg-status-bar">
      <span>API Gateway (:8080)</span>
      <span className={`fg-status-pill ${online ? 'is-live' : ''}`}>
        {online ? 'Live Connected' : 'Demo Preview Mode'}
      </span>
    </div>
  );
}

function ModalShell({ variant = 'drawer', darkHeader = false, eyebrow, title, onClose, footer, children }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className={`fg-modal-backdrop ${variant === 'dialog' ? 'is-center' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={variant === 'dialog' ? 'fg-dialog' : 'fg-drawer'}>
        <div className={`fg-modal-head ${darkHeader ? 'is-dark' : ''}`}>
          <div>
            {eyebrow && <p className="fg-modal-eyebrow">{eyebrow}</p>}
            <h2 className="fg-modal-title">{title}</h2>
          </div>
          <button type="button" className="fg-modal-close" onClick={onClose} aria-label="Close">
            <X size={20} strokeWidth={2.4} />
          </button>
        </div>
        <div className="fg-modal-body">{children}</div>
        {footer}
      </div>
    </div>
  );
}

/* ---------- 1. Separate Sign In & Sign Up Modals (Live JWT Auth against PostgreSQL) ---------- */
function normalizeAuthUser(u) {
  return {
    id: u.id || u.userId,
    name: u.fullName || u.name || u.email,
    email: u.email,
    phone: u.phone || '',
    loginId: u.loginId || '',
    role: u.role,
    linkedLearnerId: u.linkedLearnerId || (u.linkedLearnerIds && u.linkedLearnerIds[0]) || null,
    mustChangePassword: Boolean(u.mustChangePassword),
    profileComplete: u.profileComplete !== false,
  };
}

function SignInModal({ onLogin, onSwitchToSignup, onClose }) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const session = await loginUser(identifier.trim(), password);
      onLogin(normalizeAuthUser(session.user));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      variant="dialog"
      eyebrow="Welcome Back"
      title="Sign in to your account"
      onClose={onClose}
    >
      {error && (
        <div className="fg-panel-card" style={{ borderColor: '#dc2626', color: '#991b1b', fontSize: '0.84rem' }}>
          {error}
        </div>
      )}

      <form className="fg-form" onSubmit={handleLoginSubmit}>
        <div className="fg-field">
          <label htmlFor="login-id">Email, Phone or Login ID</label>
          <input
            id="login-id"
            className="fg-input"
            placeholder="e.g. admin@firstgear.in"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            required
          />
        </div>
        <div className="fg-field">
          <label htmlFor="login-pw">Password</label>
          <PasswordInput
            id="login-pw"
            className="fg-input"
            placeholder="Enter password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        <button type="submit" className="btn-primary" disabled={busy}>
          <LogIn size={17} /> {busy ? 'Signing in...' : 'Sign in'}
        </button>
      </form>

      <p style={{ fontSize: '0.82rem', color: 'var(--color-muted)', marginTop: 10, textAlign: 'center' }}>
        New to FirstGear?{' '}
        <button
          type="button"
          onClick={onSwitchToSignup}
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            color: 'var(--color-brand)',
            fontWeight: 700,
            textDecoration: 'underline',
            cursor: 'pointer',
          }}
        >
          Get Started
        </button>
      </p>

      <p style={{ fontSize: '0.74rem', color: 'var(--color-muted)', marginTop: 2, textAlign: 'center' }}>
        Staff &amp; Instructor accounts are provisioned by Admin from PostgreSQL.
      </p>
    </ModalShell>
  );
}

function SignUpModal({ initialAccountType = 'self', onLogin, onSwitchToLogin, onClose }) {
  const [accountType, setAccountType] = useState(initialAccountType === 'parent' ? 'parent' : 'self');
  useEffect(() => {
    setAccountType(initialAccountType === 'parent' ? 'parent' : 'self');
  }, [initialAccountType]);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [childName, setChildName] = useState('');
  const [childPhone, setChildPhone] = useState('');
  const [childEmail, setChildEmail] = useState('');
  const [childPassword, setChildPassword] = useState('');
  const [idProofFile, setIdProofFile] = useState(null);
  const [idDocNumber, setIdDocNumber] = useState('');
  const [addressProofFile, setAddressProofFile] = useState(null);
  const [photoFile, setPhotoFile] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const buildDocumentsPayload = async () => {
    if (!idProofFile) throw new Error('Please upload an ID Proof (Aadhaar, PAN, or Passport).');
    if (!addressProofFile) throw new Error('Please upload an Address Proof.');
    const docs = [
      await fileToDocumentPayload(idProofFile, 'ID_PROOF', { docNumber: idDocNumber }),
      await fileToDocumentPayload(addressProofFile, 'ADDRESS_PROOF'),
    ];
    if (photoFile) {
      docs.push(await fileToDocumentPayload(photoFile, 'PHOTO'));
    }
    return docs;
  };

  const handleSelfSignup = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const documents = await buildDocumentsPayload();
      const data = await registerSelfUser({
        fullName: fullName.trim(),
        email: identifier.trim(),
        phone: phone.trim(),
        password,
        documents,
      });
      onLogin(normalizeAuthUser(data.user));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleParentChildSignup = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const documents = await buildDocumentsPayload();
      const data = await registerParentChildUser({
        parent: {
          fullName: fullName.trim(),
          email: identifier.trim(),
          phone: phone.trim(),
          password,
        },
        child: {
          fullName: childName.trim(),
          phone: childPhone.trim(),
          ...(childEmail.trim() ? { email: childEmail.trim() } : {}),
          password: childPassword,
          documents,
        },
      });
      onLogin(normalizeAuthUser(data.parent || data.user));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const renderDocFields = (subjectLabel) => (
    <div style={{ borderTop: '1px solid var(--color-border, #e5e7eb)', paddingTop: 10, marginTop: 4, display: 'grid', gap: 8 }}>
      <strong style={{ fontSize: '0.84rem' }}>{subjectLabel} Documents (JPG, PNG, WEBP, or PDF · max 5 MB)</strong>
      <div className="fg-field">
        <label>ID Proof * (Aadhaar / PAN / Passport)</label>
        <input type="file" className="fg-input" accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={(e) => setIdProofFile(e.target.files?.[0] || null)} required />
        {idProofFile && <small style={{ color: 'var(--color-muted)' }}>{idProofFile.name} ({Math.ceil(idProofFile.size / 1024)} KB)</small>}
      </div>
      <div className="fg-field">
        <label>ID Reference / Masked Number (optional)</label>
        <input className="fg-input" placeholder="e.g. XXXX-XXXX-1234" value={idDocNumber} onChange={(e) => setIdDocNumber(e.target.value)} />
      </div>
      <div className="fg-field">
        <label>Address Proof *</label>
        <input type="file" className="fg-input" accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={(e) => setAddressProofFile(e.target.files?.[0] || null)} required />
        {addressProofFile && <small style={{ color: 'var(--color-muted)' }}>{addressProofFile.name} ({Math.ceil(addressProofFile.size / 1024)} KB)</small>}
      </div>
      <div className="fg-field">
        <label>Passport Photo (optional)</label>
        <input type="file" className="fg-input" accept=".jpg,.jpeg,.png,.webp" onChange={(e) => setPhotoFile(e.target.files?.[0] || null)} />
        {photoFile && <small style={{ color: 'var(--color-muted)' }}>{photoFile.name} ({Math.ceil(photoFile.size / 1024)} KB)</small>}
      </div>
    </div>
  );

  return (
    <ModalShell
      variant="dialog"
      eyebrow="Get Started"
      title="Create your FirstGear account"
      onClose={onClose}
    >
      <div className="fg-tabs" style={{ marginBottom: 12 }}>
        <button
          type="button"
          className={`fg-tab ${accountType === 'self' ? 'is-active' : ''}`}
          onClick={() => { setAccountType('self'); setError(''); }}
        >
          Self-Paying Learner
        </button>
        <button
          type="button"
          className={`fg-tab ${accountType === 'parent' ? 'is-active' : ''}`}
          onClick={() => { setAccountType('parent'); setError(''); }}
        >
          Parent + Child
        </button>
      </div>

      {error && (
        <div className="fg-panel-card" style={{ borderColor: '#dc2626', color: '#991b1b', fontSize: '0.84rem' }}>
          {error}
        </div>
      )}

      {accountType === 'self' && (
        <form className="fg-form" onSubmit={handleSelfSignup}>
          <div className="fg-field"><label>Full Name</label><input className="fg-input" value={fullName} onChange={(e) => setFullName(e.target.value)} required /></div>
          <div className="fg-field"><label>Email</label><input type="email" className="fg-input" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required /></div>
          <div className="fg-field"><label>Phone (+91...)</label><input className="fg-input" value={phone} onChange={(e) => setPhone(e.target.value)} required /></div>
          <div className="fg-field"><label>Password (min 8 chars)</label><PasswordInput className="fg-input" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
          {renderDocFields('Your')}
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Creating...' : 'Create Self-Paying Account'}</button>
        </form>
      )}

      {accountType === 'parent' && (
        <form className="fg-form" onSubmit={handleParentChildSignup}>
          <div className="fg-field"><label>Parent Name</label><input className="fg-input" value={fullName} onChange={(e) => setFullName(e.target.value)} required /></div>
          <div className="fg-field"><label>Parent Email</label><input type="email" className="fg-input" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required /></div>
          <div className="fg-field"><label>Parent Phone</label><input className="fg-input" value={phone} onChange={(e) => setPhone(e.target.value)} required /></div>
          <div className="fg-field"><label>Parent Password</label><PasswordInput className="fg-input" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
          <div className="fg-field"><label>Child Name</label><input className="fg-input" value={childName} onChange={(e) => setChildName(e.target.value)} required /></div>
          <div className="fg-field"><label>Child Phone</label><input className="fg-input" value={childPhone} onChange={(e) => setChildPhone(e.target.value)} required /></div>
          <div className="fg-field"><label>Child Email (optional — for email login)</label><input type="email" className="fg-input" placeholder="e.g. loki@gmail.com" value={childEmail} onChange={(e) => setChildEmail(e.target.value)} /></div>
          <div className="fg-field"><label>Child Password</label><PasswordInput className="fg-input" value={childPassword} onChange={(e) => setChildPassword(e.target.value)} required /></div>
          {renderDocFields("Child Learner's")}
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Creating...' : 'Create Parent + Child Accounts'}</button>
        </form>
      )}

      <p style={{ fontSize: '0.82rem', color: 'var(--color-muted)', marginTop: 10, textAlign: 'center' }}>
        Already have an account?{' '}
        <button
          type="button"
          onClick={onSwitchToLogin}
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            color: 'var(--color-brand)',
            fontWeight: 700,
            textDecoration: 'underline',
            cursor: 'pointer',
          }}
        >
          Sign in
        </button>
      </p>
    </ModalShell>
  );
}

/* ---------- 2. Booking / Dual-Track Registration / Extra Lesson ---------- */
function BookingDrawer({ gatewayOnline, initialCourseCode, mode = 'register', onClose, onNotify }) {
  const isExtraOnly = mode === 'extraLesson';
  const [track, setTrack] = useState('SELF');
  const [parentStepDone, setParentStepDone] = useState(false);
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [courseCode, setCourseCode] = useState(
    isExtraOnly ? 'EXTRA_LESSON' : initialCourseCode || 'CAR_PLUS_LICENCE'
  );
  const [selectedInstructor, setSelectedInstructor] = useState(EXTRA_INSTRUCTORS[0]?.id || '');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [slot, setSlot] = useState('07:00 AM (Morning)');
  const [pickup, setPickup] = useState(true);
  const [womanInstructor, setWomanInstructor] = useState(false);
  const [hasLL, setHasLL] = useState(false);
  const [splitPay, setSplitPay] = useState(true);
  const [result, setResult] = useState(null);

  const selected = COURSES.find((c) => c.code === courseCode) || COURSES[0];
  const showExtraInstructors = isExtraOnly || courseCode === 'EXTRA_LESSON';

  const handleSubmit = async (e) => {
    e.preventDefault();
    const res = await submitLeadOrBooking({
      track: isExtraOnly ? 'EXTRA_LESSON' : track,
      parent: !isExtraOnly && track === 'PARENT_CHILD' ? { name: parentName.trim(), phone: parentPhone.trim() } : null,
      fullName: name.trim(),
      phone: phone.trim(),
      courseCode,
      instructorId: showExtraInstructors ? selectedInstructor : undefined,
      preferredSlot: slot,
      homePickup: pickup,
      womanInstructor,
      hasLearnersLicence: hasLL,
      splitPayment: splitPay,
      source: 'WEBSITE',
    });
    setResult(res);
    onNotify(
      isExtraOnly
        ? `Extra lesson booked (${res.ref}).`
        : `${track} registration ${res.ref} saved (${res.mode.toUpperCase()}).`
    );
  };

  return (
    <ModalShell
      eyebrow={isExtraOnly ? 'Ad-Hoc Extra Lesson' : 'Dual-Track Registration'}
      title={isExtraOnly ? 'Book Extra Lesson (₹450)' : 'Enroll, Trial or Register'}
      onClose={onClose}
    >
      <GatewayBanner online={gatewayOnline} />

      {!isExtraOnly && (
        <div className="fg-tabs">
          <button
            type="button"
            className={`fg-tab ${track === 'SELF' ? 'is-active' : ''}`}
            onClick={() => {
              setTrack('SELF');
              setParentStepDone(false);
            }}
          >
            Track A: SELF (Single Form)
          </button>
          <button
            type="button"
            className={`fg-tab ${track === 'PARENT_CHILD' ? 'is-active' : ''}`}
            onClick={() => setTrack('PARENT_CHILD')}
          >
            Track B: PARENT + CHILD (2-Step)
          </button>
        </div>
      )}

      {result ? (
        <div className="fg-panel-card is-success">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800 }}>
            <CheckCircle2 size={18} />
            <span>Confirmed · {result.ref}</span>
          </div>
          <p style={{ margin: 0, fontSize: '0.84rem' }}>
            <strong>{selected.name}</strong> (₹{selected.totalInr.toLocaleString('en-IN')}) · {slot}.
          </p>
          <button type="button" className="fg-btn-dark" onClick={onClose}>
            Done
          </button>
        </div>
      ) : !isExtraOnly && track === 'PARENT_CHILD' && !parentStepDone ? (
        <div className="fg-form">
          <div className="fg-panel-card" style={{ fontSize: '0.82rem' }}>
            <strong>Step 1 of 2 — Mandatory Parent &amp; Billing Profile</strong>
            <span style={{ color: 'var(--color-muted)' }}>
              The parent account owns 100% of GST invoicing, dues, and payments for the minor learner.
            </span>
          </div>
          <div className="fg-field">
            <label htmlFor="p-name">Parent / guardian full name</label>
            <input
              id="p-name"
              className="fg-input"
              required
              placeholder="e.g. Suresh Kulkarni"
              value={parentName}
              onChange={(e) => setParentName(e.target.value)}
            />
          </div>
          <div className="fg-field">
            <label htmlFor="p-phone">Parent mobile number</label>
            <input
              id="p-phone"
              type="tel"
              className="fg-input"
              required
              placeholder="10-digit mobile"
              value={parentPhone}
              onChange={(e) => setParentPhone(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn-primary"
            disabled={!parentName.trim() || !parentPhone.trim()}
            onClick={() => setParentStepDone(true)}
          >
            Continue to Step 2 (Child Details) →
          </button>
        </div>
      ) : (
        <form className="fg-form" onSubmit={handleSubmit}>
          {!isExtraOnly && track === 'PARENT_CHILD' && (
            <div className="fg-status-bar">
              <span>Step 2 of 2 · Linked Parent: <strong>{parentName}</strong></span>
              <button type="button" className="fg-inline-verify" onClick={() => setParentStepDone(false)}>
                Edit Step 1
              </button>
            </div>
          )}

          {!isExtraOnly && (
            <div className="fg-field">
              <label htmlFor="fg-course">Course or lesson type</label>
              <select
                id="fg-course"
                className="fg-select"
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
              >
                {COURSES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name} — ₹{c.totalInr.toLocaleString('en-IN')} ({c.lessons} × {c.durationMin} min)
                  </option>
                ))}
              </select>
              <span style={{ fontSize: '0.76rem', color: 'var(--color-muted)' }}>
                {selected.inclusions}
              </span>
            </div>
          )}

          {showExtraInstructors && (
            <div className="fg-panel-card">
              <strong style={{ fontSize: '0.84rem' }}>Open instructors (primary floated to top)</strong>
              {EXTRA_INSTRUCTORS.map((ins) => (
                <label key={ins.id} className="fg-row-between" style={{ fontSize: '0.82rem', cursor: 'pointer' }}>
                  <span>
                    <input
                      type="radio"
                      name="extra-ins"
                      checked={selectedInstructor === ins.id}
                      onChange={() => setSelectedInstructor(ins.id)}
                      style={{ marginRight: 8 }}
                    />
                    <strong>{ins.name}</strong> · {ins.vehicle}
                  </span>
                  <span style={{ fontSize: '0.7rem', fontWeight: 800, color: ins.note.includes('Primary') ? '#166534' : 'var(--color-muted)' }}>
                    {ins.note}
                  </span>
                </label>
              ))}
            </div>
          )}

          {!isExtraOnly && (
            <div className="fg-kv-grid">
              <div className="fg-field">
                <label htmlFor="fg-name">{track === 'PARENT_CHILD' ? 'Child full name' : 'Learner full name'}</label>
                <input
                  id="fg-name"
                  className="fg-input"
                  required
                  placeholder="e.g. Ananya Patil"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="fg-field">
                <label htmlFor="fg-phone">Mobile number</label>
                <input
                  id="fg-phone"
                  className="fg-input"
                  required
                  type="tel"
                  placeholder="10-digit mobile"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="fg-field">
            <label htmlFor="fg-slot">Preferred slot (6:00 AM–8:00 PM)</label>
            <select id="fg-slot" className="fg-select" value={slot} onChange={(e) => setSlot(e.target.value)}>
              <option>06:15 AM (Early Morning)</option>
              <option>07:00 AM (Morning)</option>
              <option>08:30 AM (Pre-Office)</option>
              <option>05:00 PM (Evening)</option>
              <option>06:30 PM (Post-College)</option>
            </select>
          </div>

          <div className="fg-checkbox-row">
            <label className="fg-check-label">
              <input type="checkbox" checked={pickup} onChange={(e) => setPickup(e.target.checked)} />
              Home pick-up
            </label>
            <label className="fg-check-label">
              <input type="checkbox" checked={womanInstructor} onChange={(e) => setWomanInstructor(e.target.checked)} />
              Prefer woman instructor
            </label>
            {!isExtraOnly && (
              <>
                <label className="fg-check-label">
                  <input type="checkbox" checked={hasLL} onChange={(e) => setHasLL(e.target.checked)} />
                  Already hold LL
                </label>
                <label className="fg-check-label">
                  <input type="checkbox" checked={splitPay} onChange={(e) => setSplitPay(e.target.checked)} />
                  50% split payment
                </label>
              </>
            )}
          </div>

          <button type="submit" className="btn-primary">
            {isExtraOnly
              ? 'Book Extra Lesson (₹450)'
              : `Confirm ${track === 'PARENT_CHILD' ? 'PARENT + CHILD' : 'SELF'} booking`}
          </button>
        </form>
      )}
    </ModalShell>
  );
}

/* ---------- 3. Breakdown Dispatch, Fleet Logs & Fine Tracer ---------- */
function BreakdownModal({ gatewayOnline, role, initialTab = 'breakdown', onClose, onNotify }) {
  const canSeeFleet = !role || role === 'ADMIN' || role === 'OFFICE_STAFF';
  const canSeeFine = !role || role === 'ADMIN' || role === 'OFFICE_STAFF';
  const safeInitialTab =
    initialTab === 'fleet' && !canSeeFleet ? 'breakdown' : initialTab === 'fine' && !canSeeFine ? 'breakdown' : initialTab;

  const [tab, setTab] = useState(safeInitialTab);
  const [vehicleId, setVehicleId] = useState('CAR-07');
  const [issue, setIssue] = useState('Engine will not start at learner gate');
  const [dispatchRes, setDispatchRes] = useState(null);
  const [fineTime, setFineTime] = useState('2026-12-26T07:20');
  const [fineRes, setFineRes] = useState(null);

  const handleDispatch = async (e) => {
    e.preventDefault();
    const res = await dispatchBreakdownSwap(vehicleId, { reason: issue, substituteId: 'CAR-09' });
    setDispatchRes(res);
    onNotify(`VEHICLE_BREAKDOWN ${res.ref}: ${vehicleId} → Car 9 dispatched.`);
  };

  const handleTrace = async (e) => {
    e.preventDefault();
    const res = await traceTrafficFine(vehicleId, fineTime);
    setFineRes(res);
  };

  return (
    <ModalShell
      variant="dialog"
      darkHeader
      eyebrow="Fleet & Urgent Operations"
      title={canSeeFleet ? 'Fleet, Breakdowns & Fine Tracer' : 'Report Vehicle Breakdown'}
      onClose={onClose}
    >
      <GatewayBanner online={gatewayOnline} />

      {(canSeeFleet || canSeeFine) && (
        <div className="fg-tabs">
          <button type="button" className={`fg-tab ${tab === 'breakdown' ? 'is-active' : ''}`} onClick={() => setTab('breakdown')}>
            Report Breakdown
          </button>
          {canSeeFleet && (
            <button type="button" className={`fg-tab ${tab === 'fleet' ? 'is-active' : ''}`} onClick={() => setTab('fleet')}>
              Fleet &amp; Expiry Logs
            </button>
          )}
          {canSeeFine && (
            <button type="button" className={`fg-tab ${tab === 'fine' ? 'is-active' : ''}`} onClick={() => setTab('fine')}>
              Trace Traffic Fine
            </button>
          )}
        </div>
      )}

      {tab === 'breakdown' && (
        dispatchRes ? (
          <div className="fg-panel-card is-success">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800 }}>
              <ShieldCheck size={18} />
              <span>VEHICLE_BREAKDOWN emitted · {dispatchRes.ref}</span>
            </div>
            <p style={{ margin: 0, fontSize: '0.84rem' }}>
              Only today’s slot on <strong>{vehicleId}</strong> flipped to <code>NEEDS_SUBSTITUTE</code> and moved to <strong>Car 9</strong>. Learners alerted automatically.
            </p>
            <button type="button" className="fg-btn-dark" onClick={onClose}>Close</button>
          </div>
        ) : (
          <form className="fg-form" onSubmit={handleDispatch}>
            <div className="fg-field">
              <label htmlFor="brk-vehicle">Affected vehicle</label>
              <select id="brk-vehicle" className="fg-select" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
                {VEHICLES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} · {v.status} ({v.breakdowns} prior)
                  </option>
                ))}
              </select>
            </div>
            <div className="fg-field">
              <label htmlFor="brk-issue">Issue summary</label>
              <input id="brk-issue" className="fg-input" value={issue} onChange={(e) => setIssue(e.target.value)} required />
            </div>
            <div className="fg-panel-card" style={{ fontSize: '0.8rem', color: 'var(--color-muted)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--color-ink)', fontWeight: 700 }}>
                <AlertTriangle size={15} /> Single-day exception rule
              </div>
              Swaps only the affected day so the remaining 19–29 days stay intact.
            </div>
            <button type="submit" className="btn-primary">Dispatch standby car &amp; alert learner</button>
          </form>
        )
      )}

      {tab === 'fleet' && canSeeFleet && (
        <div className="fg-panel-card">
          <strong style={{ fontSize: '0.88rem' }}>12 dual-control cars &amp; 6 scooters (sample view)</strong>
          {VEHICLES.map((v) => (
            <div key={v.id} className="fg-row-between" style={{ fontSize: '0.8rem', paddingBottom: 8, borderBottom: '1px solid var(--color-border)' }}>
              <div>
                <strong>{v.label}</strong>
                <div style={{ color: 'var(--color-muted)' }}>Fuel MTD: {v.fuelMtd} · Insurance due: {v.insuranceDue}</div>
              </div>
              <span style={{ fontWeight: 800, fontSize: '0.68rem', padding: '3px 8px', borderRadius: 999, background: v.status === 'ACTIVE' || v.status === 'STANDBY' ? '#dcfce7' : '#fee2e2', color: v.status === 'ACTIVE' || v.status === 'STANDBY' ? '#166534' : '#991b1b' }}>
                {v.status}
              </span>
            </div>
          ))}
        </div>
      )}

      {tab === 'fine' && canSeeFine && (
        <form className="fg-form" onSubmit={handleTrace}>
          <div className="fg-field">
            <label htmlFor="fine-vehicle">Vehicle on challan</label>
            <select id="fine-vehicle" className="fg-select" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
              {VEHICLES.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
            </select>
          </div>
          <div className="fg-field">
            <label htmlFor="fine-ts">Violation timestamp</label>
            <input id="fine-ts" type="datetime-local" className="fg-input" value={fineTime} onChange={(e) => setFineTime(e.target.value)} required />
          </div>
          <button type="submit" className="fg-btn-dark">Trace instructor &amp; learner</button>
          {fineRes && (
            <div className="fg-panel-card" style={{ fontSize: '0.82rem' }}>
              <strong>Matched Slot ({fineRes.mode.toUpperCase()})</strong>
              <div><strong>Instructor:</strong> {fineRes.match.instructor}</div>
              <div><strong>Learner:</strong> {fineRes.match.learner}</div>
              <div><strong>Corridor:</strong> {fineRes.match.route}</div>
            </div>
          )}
        </form>
      )}
    </ModalShell>
  );
}

/* ---------- 4. RTO Date Tracker & LL Mock Test ---------- */
function RtoMockTestModal({ role, onClose }) {
  const canTakeMock = !role || role === 'CHILD' || role === 'SELF';
  const [tab, setTab] = useState(canTakeMock ? 'mock' : 'dates');
  const [answers, setAnswers] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [llDate, setLlDate] = useState('2026-12-01');

  const score = LL_MOCK_QUESTIONS.reduce(
    (sum, q, idx) => sum + (answers[idx] === q.answerIndex ? 1 : 0),
    0
  );
  const readiness = score >= 4 ? 'READY' : score >= 3 ? 'ALMOST_READY' : 'NOT_READY';

  const parsed = new Date(llDate);
  const validDate = !Number.isNaN(parsed.getTime());
  const minTestDate = validDate ? new Date(parsed.getTime() + 30 * 86400000) : null;
  const expiryDate = validDate ? new Date(parsed.getTime() + 180 * 86400000) : null;

  return (
    <ModalShell
      variant="dialog"
      eyebrow="RTO Pipeline"
      title={canTakeMock ? 'LL Mock Test & Licence Date Tracker' : 'RTO Licence Date Tracker'}
      onClose={onClose}
    >
      {canTakeMock && (
        <div className="fg-tabs">
          <button type="button" className={`fg-tab ${tab === 'mock' ? 'is-active' : ''}`} onClick={() => setTab('mock')}>
            LL Practice Test (5 Qs)
          </button>
          <button type="button" className={`fg-tab ${tab === 'dates' ? 'is-active' : ''}`} onClick={() => setTab('dates')}>
            30-Day / 6-Month Calculator
          </button>
        </div>
      )}

      {tab === 'mock' && canTakeMock ? (
        <>
          {submitted && (
            <div className={`fg-panel-card ${score >= 4 ? 'is-success' : ''}`}>
              <div className="fg-row-between">
                <strong>Score: {score} / {LL_MOCK_QUESTIONS.length}</strong>
                <span style={{ fontWeight: 800, fontSize: '0.72rem', padding: '3px 10px', borderRadius: 999, background: '#111827', color: '#FB923C' }}>
                  {readiness}
                </span>
              </div>
              <span style={{ fontSize: '0.8rem' }}>
                {score >= 4 ? 'Ready for the real Learner’s Licence test.' : 'Review explanations below and try again.'}
              </span>
            </div>
          )}
          {LL_MOCK_QUESTIONS.map((q, qIdx) => (
            <div key={q.id} className="fg-panel-card">
              <strong style={{ fontSize: '0.86rem' }}>{qIdx + 1}. {q.question}</strong>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {q.options.map((opt, oIdx) => {
                  const isSelected = answers[qIdx] === oIdx;
                  const cls = submitted ? (oIdx === q.answerIndex ? 'is-correct' : isSelected ? 'is-wrong' : '') : (isSelected ? 'is-selected' : '');
                  return (
                    <button key={opt} type="button" className={`fg-quiz-option ${cls}`} onClick={() => !submitted && setAnswers((p) => ({ ...p, [qIdx]: oIdx }))}>
                      {opt}
                    </button>
                  );
                })}
              </div>
              {submitted && <span style={{ fontSize: '0.76rem', color: 'var(--color-muted)' }}>{q.explanation}</span>}
            </div>
          ))}
          {!submitted ? (
            <button type="button" className="btn-primary" disabled={Object.keys(answers).length < LL_MOCK_QUESTIONS.length} onClick={() => setSubmitted(true)}>
              Grade my mock test
            </button>
          ) : (
            <button type="button" className="fg-btn-outline" onClick={() => { setAnswers({}); setSubmitted(false); }}>
              Retry practice test
            </button>
          )}
        </>
      ) : (
        <div className="fg-form">
          {role !== 'CHILD' && (
            <div className="fg-field">
              <label htmlFor="ll-issue-date">Learner’s Licence (LL) issue date</label>
              <input id="ll-issue-date" type="date" className="fg-input" value={llDate} onChange={(e) => setLlDate(e.target.value)} />
            </div>
          )}
          {validDate && (
            <div className="fg-kv-grid">
              <div className="fg-kv-box">
                <span className="fg-kv-label">Earliest RTO test (30 days)</span>
                <span className="fg-kv-val">{minTestDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
              </div>
              <div className="fg-kv-box">
                <span className="fg-kv-label">LL expiry (6 months)</span>
                <span className="fg-kv-val">{expiryDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </ModalShell>
  );
}

/* ---------- 5. GST Fee Split Calculator (NEVER rendered for CHILD / INSTRUCTOR / FIELD_STAFF) ---------- */
function GstCalculatorModal({ onClose }) {
  const [courseCode, setCourseCode] = useState('CAR_PLUS_LICENCE');
  const [extraCount, setExtraCount] = useState(0);
  const course = COURSES.find((c) => c.code === courseCode) || COURSES[1];

  const taxableBase = course.schoolFeeInr + extraCount * 450;
  const cgst = Math.round(taxableBase * 0.09);
  const sgst = Math.round(taxableBase * 0.09);
  const grandTotal = taxableBase + cgst + sgst + course.rtoFeeInr;

  return (
    <ModalShell variant="dialog" eyebrow="Transparent Billing" title="GST & Govt RTO Fee Split" onClose={onClose}>
      <div className="fg-kv-grid">
        <div className="fg-field">
          <label htmlFor="gst-course">Course</label>
          <select id="gst-course" className="fg-select" value={courseCode} onChange={(e) => setCourseCode(e.target.value)}>
            {COURSES.slice(0, 4).map((c) => (
              <option key={c.code} value={c.code}>{c.name} (₹{c.totalInr.toLocaleString('en-IN')})</option>
            ))}
          </select>
        </div>
        <div className="fg-field">
          <label htmlFor="gst-extra">Extra lessons (₹450 each)</label>
          <input id="gst-extra" type="number" min="0" max="20" className="fg-input" value={extraCount} onChange={(e) => setExtraCount(Math.max(0, Number(e.target.value) || 0))} />
        </div>
      </div>
      <div className="fg-panel-card">
        <div className="fg-breakdown-table">
          <div className="fg-breakdown-row">
            <span>FirstGear taxable fee ({course.name})</span>
            <strong>₹{course.schoolFeeInr.toLocaleString('en-IN')}</strong>
          </div>
          {extraCount > 0 && (
            <div className="fg-breakdown-row">
              <span>{extraCount} × extra lessons (₹450)</span>
              <strong>₹{(extraCount * 450).toLocaleString('en-IN')}</strong>
            </div>
          )}
          <div className="fg-breakdown-row">
            <span>CGST (9% on school fee only)</span>
            <strong>₹{cgst.toLocaleString('en-IN')}</strong>
          </div>
          <div className="fg-breakdown-row">
            <span>SGST (9% on school fee only)</span>
            <strong>₹{sgst.toLocaleString('en-IN')}</strong>
          </div>
          <div className="fg-breakdown-row">
            <span>Govt RTO fee (0% GST pass-through)</span>
            <strong>₹{course.rtoFeeInr.toLocaleString('en-IN')}</strong>
          </div>
          <div className="fg-breakdown-row is-total">
            <span>Illustrative total</span>
            <span>₹{grandTotal.toLocaleString('en-IN')}</span>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}

/* ---------- 6. Support Chat Drawer ---------- */
function SupportChatDrawer({ onClose }) {
  const [messages, setMessages] = useState([
    { from: 'bot', text: 'Hi! Ask about the 3-hour cancel rule, woman instructors, GST fee splits, or Car 7 breakdown swaps.' },
  ]);
  const [input, setInput] = useState('');

  const sendMessage = (text, presetReply) => {
    const clean = text.trim();
    if (!clean) return;
    const match = presetReply || CHAT_QUICK_REPLIES.find((q) => clean.toLowerCase().includes(q.prompt.split(' ')[0].toLowerCase()))?.reply || 'Logged to FirstGear CRM (6 AM–8 PM) so no enquiry is lost.';
    setMessages((prev) => [...prev, { from: 'user', text: clean }, { from: 'bot', text: match }]);
    setInput('');
  };

  return (
    <ModalShell
      darkHeader
      eyebrow="FirstGear Help & Support"
      title="Chat with FirstGear Pune"
      onClose={onClose}
      footer={
        <form className="fg-chat-input-row" onSubmit={(e) => { e.preventDefault(); sendMessage(input); }}>
          <input className="fg-input" placeholder="Ask a question..." value={input} onChange={(e) => setInput(e.target.value)} aria-label="Type your support message" />
          <button type="submit" className="fg-btn-dark" aria-label="Send message"><Send size={16} /></button>
        </form>
      }
    >
      <div className="fg-role-grid">
        {CHAT_QUICK_REPLIES.map((q) => (
          <button key={q.prompt} type="button" className="fg-role-chip" onClick={() => sendMessage(q.prompt, q.reply)}>
            <MessageSquare size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            {q.prompt}
          </button>
        ))}
      </div>
      <div className="fg-chat-messages">
        {messages.map((m, idx) => (
          <div key={idx} className={`fg-chat-bubble ${m.from === 'bot' ? 'is-bot' : 'is-user'}`}>{m.text}</div>
        ))}
      </div>
    </ModalShell>
  );
}

export default function PortalModals({ activeModal, authUser, gatewayOnline, onLogin, onSwitchModal, onClose, onNotify }) {
  if (!activeModal) return null;

  // Strict RBAC guard: never render an unauthorized modal for a logged-in role
  const role = authUser ? authUser.role : null;
  if (!isModalAllowedForRole(activeModal.type, role)) {
    return null;
  }

  switch (activeModal.type) {
    case 'login':
      if (activeModal.initialTab && activeModal.initialTab !== 'login') {
        return (
          <SignUpModal
            initialAccountType={activeModal.initialTab}
            onLogin={onLogin}
            onSwitchToLogin={() => onSwitchModal?.({ type: 'login' })}
            onClose={onClose}
          />
        );
      }
      return (
        <SignInModal
          onLogin={onLogin}
          onSwitchToSignup={() => onSwitchModal?.({ type: 'signup' })}
          onClose={onClose}
        />
      );
    case 'signup':
      return (
        <SignUpModal
          initialAccountType={activeModal.accountType || 'self'}
          onLogin={onLogin}
          onSwitchToLogin={() => onSwitchModal?.({ type: 'login' })}
          onClose={onClose}
        />
      );
    case 'booking':
      return (
        <BookingDrawer
          gatewayOnline={gatewayOnline}
          initialCourseCode={activeModal.courseCode}
          mode={activeModal.mode || 'register'}
          onClose={onClose}
          onNotify={onNotify}
        />
      );
    case 'breakdown':
      return (
        <BreakdownModal
          gatewayOnline={gatewayOnline}
          role={role}
          initialTab={activeModal.initialTab || 'breakdown'}
          onClose={onClose}
          onNotify={onNotify}
        />
      );
    case 'rto':
      return <RtoMockTestModal role={role} onClose={onClose} />;
    case 'gst':
      return <GstCalculatorModal onClose={onClose} />;
    case 'chat':
      return <SupportChatDrawer onClose={onClose} />;
    default:
      return null;
  }
}
