import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  IndianRupee,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  changePassword,
  convertLead,
  createCourseInvoice,
  createExtraLessonInvoice,
  createRtoApplication,
  createRtoServiceInvoice,
  evaluateCandidate,
  fetchUserDocuments,
  getLearnerById,
  getLearnerInvoices,
  getMockTestReadiness,
  getRtoAlerts,
  listAdminUsers,
  listBillingPackages,
  listEvaluations,
  listInstructorProfiles,
  listLeads,
  listRtoApplications,
  recordOfflinePayment,
  registerEnrollmentParentChild,
  registerEnrollmentSelf,
  searchLearners,
  submitLeadOrBooking,
  triggerInstructorLeave,
  updateRtoApplication,
  upsertInstructorShift,
  verifyDocument,
  verifyUserDocument,
} from '../lib/api.js';
import NotificationsPanel from './NotificationsPanel.jsx';
import PasswordInput from './PasswordInput.jsx';
import EmptyState from './EmptyState.jsx';

const STAFF_TABS = [
  { id: 'enquiries', label: 'Enquiries', icon: UserPlus },
  { id: 'learners', label: 'Learners', icon: Users },
  { id: 'instructors', label: 'Instructors', icon: UserCheck },
  { id: 'evaluate', label: 'Evaluations', icon: ClipboardCheck },
  { id: 'rto', label: 'RTO Pipeline', icon: ShieldCheck },
  { id: 'billing', label: 'Fees & Dues', icon: IndianRupee },
  { id: 'notifications', label: 'Alerts & Queue', icon: Bell },
  { id: 'account', label: 'Account', icon: UserCog },
];

const LEAD_SOURCES = ['PHONE', 'WALK_IN', 'WHATSAPP', 'WEBSITE', 'REFERRAL'];
const COURSES = ['CAR_LEARNER', 'CAR_PLUS_LICENCE', 'TWO_WHEELER', 'REFRESHER'];
const RTO_STAGES = [
  'DOCS_COLLECTED',
  'LL_APPLIED',
  'LL_ISSUED',
  'WAITING_30_DAYS',
  'TEST_BOOKED',
  'TEST_PASSED',
  'TEST_FAILED',
  'DL_ISSUED',
];

function fmtInr(val) {
  return `₹${Number(val || 0).toLocaleString('en-IN')}`;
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
      .join('') || 'OS'
  );
}

export default function OfficeStaffDashboard({
  authUser,
  activeTab,
  gatewayOnline,
  onSelectTab,
  onUpdateUser,
  onGoHome,
  onLogout,
  onNotify,
}) {
  const tab = STAFF_TABS.some((t) => t.id === activeTab) ? activeTab : 'enquiries';
  const currentTab = STAFF_TABS.find((t) => t.id === tab);

  const [loading, setLoading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [banner, setBanner] = useState(null);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });

  // Enquiries / Leads
  const [leads, setLeads] = useState([]);
  const [leadFilter, setLeadFilter] = useState({ status: '', source: '', q: '' });
  const [showLeadForm, setShowLeadForm] = useState(false);
  const [leadForm, setLeadForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    source: 'PHONE',
    vehicleType: 'CAR',
    interestedCourse: 'CAR_LEARNER',
    hasLearnersLicence: false,
    llNumber: '',
    pickupRequired: false,
    pickupAddress: '',
    preferredTimeSlot: '07:00-08:00',
    femaleInstructorPref: false,
    wantsTrial: false,
    trialDate: '',
    trialTime: '',
    notes: '',
  });
  const [convertingLead, setConvertingLead] = useState(null);
  const [convertForm, setConvertForm] = useState({
    registrationTrack: 'SELF',
    courseCode: 'CAR_LEARNER',
    parentFullName: '',
    parentPhone: '',
    parentEmail: '',
    billingAddress: '',
  });

  // Learners & Document Vault
  const [learnerQuery, setLearnerQuery] = useState('');
  const [learners, setLearners] = useState([]);
  const [selectedLearner, setSelectedLearner] = useState(null);
  const [regTrack, setRegTrack] = useState(''); // '' | 'SELF' | 'PARENT_CHILD'
  const [selfForm, setSelfForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    vehicleType: 'CAR',
    courseCode: 'CAR_LEARNER',
    hasLearnersLicence: false,
    pickupRequired: false,
    pickupAddress: '',
    femaleInstructorPref: false,
  });
  const [parentForm, setParentForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    billingAddress: '',
    city: 'Pune',
    relationship: 'PARENT',
  });

  // Instructors & Shifts
  const [instructors, setInstructors] = useState([]);
  const [shiftForm, setShiftForm] = useState({
    instructorId: '',
    instructorName: '',
    phone: '',
    gender: 'MALE',
    vehicleSpecialization: 'CAR',
    shiftType: 'MORNING',
    shiftStart: '06:00',
    shiftEnd: '13:00',
    homePickupCapable: true,
  });

  // Evaluations
  const [evaluations, setEvaluations] = useState([]);
  const [issuedCreds, setIssuedCreds] = useState(null);
  const [evalForm, setEvalForm] = useState({
    candidateName: '',
    candidatePhone: '',
    candidateEmail: '',
    vehicleSpecialization: 'CAR',
    drivingSkillScore: 80,
    teachingSkillScore: 80,
    trafficRulesScore: 80,
    result: '',
    remarks: '',
  });

  // RTO Pipeline
  const [rtoApps, setRtoApps] = useState([]);
  const [mockReadiness, setMockReadiness] = useState([]);
  const [rtoAlerts, setRtoAlerts] = useState({ expiringSoonOrExpired: [], readyToBookTest: [] });
  const [rtoForm, setRtoForm] = useState({
    learnerId: '',
    learnerName: '',
    courseType: 'CAR_PLUS_LICENCE',
    vehicleType: 'CAR',
    docsVerified: true,
    llNumber: '',
    llIssuedDate: '',
    practicedVehicleId: '',
  });
  const [editingRtoId, setEditingRtoId] = useState('');
  const [rtoEdit, setRtoEdit] = useState({
    stage: '',
    llNumber: '',
    llIssuedDate: '',
    testDate: '',
    testDayVehicleId: '',
    testResult: '',
    dlNumber: '',
    dlIssuedDate: '',
    parentUserId: '',
  });

  // Billing / Offline Fees
  const [packages, setPackages] = useState([]);
  const [invForm, setInvForm] = useState({
    kind: 'COURSE',
    learnerId: '',
    packageCode: 'CAR_LEARNER',
    quantity: 1,
    amountInr: 1500,
    description: 'RTO Assistance & Licence Fee',
  });
  const [lookupId, setLookupId] = useState('');
  const [learnerInvoices, setLearnerInvoices] = useState(null);
  const [payForm, setPayForm] = useState({
    invoiceId: '',
    learnerId: '',
    method: 'CASH',
    amountInr: '',
    reference: '',
  });

  const loadData = useCallback(async (opts = {}) => {
    setLoading(true);
    if (!opts.preserveBanner) setBanner(null);
    try {
      if (tab === 'enquiries') {
        const res = await listLeads(leadFilter);
        setLeads(res?.data || []);
      } else if (tab === 'learners') {
        const res = await searchLearners(learnerQuery);
        setLearners(res?.data || []);
      } else if (tab === 'instructors') {
        const res = await listInstructorProfiles();
        setInstructors(res?.data || []);
      } else if (tab === 'evaluate') {
        const res = await listEvaluations();
        setEvaluations(res?.data || []);
      } else if (tab === 'rto') {
        const [aRes, alRes, mRes] = await Promise.all([
          listRtoApplications(),
          getRtoAlerts().catch(() => ({ data: { expiringSoonOrExpired: [], readyToBookTest: [] } })),
          getMockTestReadiness().catch(() => ({ data: [] })),
        ]);
        setRtoApps(aRes?.data || []);
        setRtoAlerts(alRes?.data || { expiringSoonOrExpired: [], readyToBookTest: [] });
        setMockReadiness(mRes?.data || []);
      } else if (tab === 'billing') {
        const res = await listBillingPackages(false).catch(() => ({ packages: [] }));
        setPackages(res?.packages || []);
      } else if (tab === 'notifications') {
        // NotificationsPanel manages its own state
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to load data.' });
    } finally {
      setLoading(false);
    }
  }, [tab, leadFilter, learnerQuery]);

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // --- Handlers ---
  const handleCreateLead = async (e) => {
    e.preventDefault();
    setBanner(null);
    try {
      const payload = {
        fullName: leadForm.fullName.trim(),
        phone: leadForm.phone.trim(),
        source: leadForm.source,
        vehicleType: leadForm.vehicleType,
        interestedCourse: leadForm.interestedCourse,
        hasLearnersLicence: Boolean(leadForm.hasLearnersLicence),
        pickupRequired: Boolean(leadForm.pickupRequired),
        femaleInstructorPref: Boolean(leadForm.femaleInstructorPref),
        wantsTrial: Boolean(leadForm.wantsTrial),
      };
      if (leadForm.email.trim()) payload.email = leadForm.email.trim();
      if (leadForm.llNumber.trim()) payload.llNumber = leadForm.llNumber.trim();
      if (leadForm.pickupRequired) payload.pickupAddress = leadForm.pickupAddress.trim();
      if (leadForm.preferredTimeSlot.trim()) payload.preferredTimeSlot = leadForm.preferredTimeSlot.trim();
      if (leadForm.wantsTrial && leadForm.trialDate) payload.trialDate = leadForm.trialDate;
      if (leadForm.wantsTrial && leadForm.trialTime) payload.trialTime = leadForm.trialTime;
      if (leadForm.notes.trim()) payload.notes = leadForm.notes.trim();

      await submitLeadOrBooking(payload);
      setBanner({ type: 'ok', text: `Logged ${leadForm.source} enquiry for ${payload.fullName}.` });
      setShowLeadForm(false);
      setLeadForm({
        fullName: '',
        phone: '',
        email: '',
        source: 'PHONE',
        vehicleType: 'CAR',
        interestedCourse: 'CAR_LEARNER',
        hasLearnersLicence: false,
        llNumber: '',
        pickupRequired: false,
        pickupAddress: '',
        preferredTimeSlot: '07:00-08:00',
        femaleInstructorPref: false,
        wantsTrial: false,
        trialDate: '',
        trialTime: '',
        notes: '',
      });
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleConvertLead = async (e) => {
    e.preventDefault();
    if (!convertingLead) return;
    setBanner(null);
    try {
      const payload = {
        registrationTrack: convertForm.registrationTrack,
        courseCode: convertForm.courseCode,
      };
      if (convertForm.registrationTrack === 'PARENT_CHILD') {
        payload.parent = {
          fullName: convertForm.parentFullName.trim(),
          phone: convertForm.parentPhone.trim(),
          email: convertForm.parentEmail.trim() || undefined,
          billingAddress: convertForm.billingAddress.trim(),
          city: 'Pune',
        };
      }
      await convertLead(convertingLead.id, payload);
      setBanner({ type: 'ok', text: `Converted ${convertingLead.full_name || convertingLead.fullName} to enrollment.` });
      setConvertingLead(null);
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleRegisterLearner = async (e) => {
    e.preventDefault();
    setBanner(null);
    try {
      const childPayload = {
        fullName: selfForm.fullName.trim(),
        phone: selfForm.phone.trim(),
        email: selfForm.email.trim() || undefined,
        vehicleType: selfForm.vehicleType,
        courseCode: selfForm.courseCode,
        hasLearnersLicence: Boolean(selfForm.hasLearnersLicence),
        pickupRequired: Boolean(selfForm.pickupRequired),
        pickupAddress: selfForm.pickupRequired ? selfForm.pickupAddress.trim() : undefined,
        femaleInstructorPref: Boolean(selfForm.femaleInstructorPref),
      };
      if (regTrack === 'PARENT_CHILD') {
        await registerEnrollmentParentChild({
          parent: {
            fullName: parentForm.fullName.trim(),
            phone: parentForm.phone.trim(),
            email: parentForm.email.trim() || undefined,
            relationship: parentForm.relationship,
            billingAddress: parentForm.billingAddress.trim(),
            city: parentForm.city || 'Pune',
          },
          child: childPayload,
        });
        setBanner({ type: 'ok', text: `Enrolled Parent + Child (${childPayload.fullName}).` });
      } else {
        await registerEnrollmentSelf(childPayload);
        setBanner({ type: 'ok', text: `Enrolled SELF learner (${childPayload.fullName}).` });
      }
      setRegTrack('');
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleOpenLearner = async (id) => {
    setBanner(null);
    try {
      const res = await getLearnerById(id);
      const learner = res?.data || null;
      if (!learner) {
        setSelectedLearner(null);
        return;
      }

      const onbDocs = (learner.documents || []).map((d) => ({ ...d, _source: 'ONBOARDING' }));
      let authDocs = [];
      let matchedAuthUser = null;
      let passwordGateHit = false;

      let authUserId = learner.user_id || learner.userId || null;
      if (!authUserId) {
        try {
          const usersRes = await listAdminUsers({ limit: 100 });
          const allUsers = usersRes?.items || usersRes?.users || usersRes?.data || [];
          const lEmail = (learner.email || '').trim().toLowerCase();
          const lPhone = (learner.phone || '').replace(/\D/g, '').slice(-10);
          const lName = (learner.full_name || learner.fullName || '').trim().toLowerCase();
          matchedAuthUser =
            allUsers.find((u) => lEmail && (u.email || '').trim().toLowerCase() === lEmail) ||
            allUsers.find((u) => lPhone && (u.phone || '').replace(/\D/g, '').slice(-10) === lPhone) ||
            allUsers.find((u) => lName && (u.fullName || u.full_name || '').trim().toLowerCase() === lName) ||
            null;
          authUserId = matchedAuthUser?.id || null;
        } catch (uErr) {
          if (uErr.code === 'PASSWORD_CHANGE_REQUIRED') {
            passwordGateHit = true;
          }
        }
      }

      if (authUserId) {
        try {
          const uDocsRes = await fetchUserDocuments(authUserId);
          authDocs = (uDocsRes?.documents || []).map((d) => ({ ...d, _source: 'SIGNUP' }));
        } catch (dErr) {
          if (dErr.code === 'PASSWORD_CHANGE_REQUIRED') {
            passwordGateHit = true;
          }
        }
      }

      if (passwordGateHit) {
        setBanner({
          type: 'error',
          text: 'Please change your temporary password in the Account tab to view and verify learner signup documents.',
        });
      }

      setSelectedLearner({
        ...learner,
        _authLoginId: matchedAuthUser?.loginId || null,
        documents: [...authDocs, ...onbDocs],
      });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setBanner({ type: 'error', text: 'New passwords do not match.' });
      return;
    }
    setBanner(null);
    try {
      await changePassword(pwForm.currentPassword, pwForm.newPassword);
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      onUpdateUser?.({ mustChangePassword: false });
      setBanner({ type: 'ok', text: 'Password updated! You can now view and verify learner signup documents.' });
      onNotify?.('Password changed successfully.');
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleVerifyDoc = async (doc, verified) => {
    try {
      if (doc._source === 'SIGNUP') {
        await verifyUserDocument(doc.id, verified);
      } else {
        await verifyDocument(doc.id, verified);
      }
      onNotify?.(`Document ${verified ? 'verified' : 'marked pending'}.`);
      if (selectedLearner?.id) handleOpenLearner(selectedLearner.id);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleUpsertShift = async (e) => {
    e.preventDefault();
    setBanner(null);
    try {
      await upsertInstructorShift({
        ...shiftForm,
        instructorId: shiftForm.instructorId.trim(),
        instructorName: shiftForm.instructorName.trim(),
        phone: shiftForm.phone.trim() || undefined,
      });
      setBanner({ type: 'ok', text: `Saved shift for ${shiftForm.instructorName}.` });
      setShiftForm({ ...shiftForm, instructorId: '', instructorName: '', phone: '' });
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleEvaluate = async (e) => {
    e.preventDefault();
    setBanner(null);
    try {
      const payload = {
        candidateName: evalForm.candidateName.trim(),
        candidatePhone: evalForm.candidatePhone.trim(),
        candidateEmail: evalForm.candidateEmail.trim(),
        vehicleSpecialization: evalForm.vehicleSpecialization,
        drivingSkillScore: Number(evalForm.drivingSkillScore),
        teachingSkillScore: Number(evalForm.teachingSkillScore),
        trafficRulesScore: Number(evalForm.trafficRulesScore),
      };
      if (evalForm.result) payload.result = evalForm.result;
      if (evalForm.remarks.trim()) payload.remarks = evalForm.remarks.trim();
      const res = await evaluateCandidate(payload);
      const prov = res?.data?.provisioning || {};
      const evData = res?.data?.evaluation || res?.data || {};
      const outcome = evData.result || evalForm.result || 'RECORDED';
      if (prov.status === 'PROVISIONED' && prov.temporaryPassword) {
        setIssuedCreds({
          name: payload.candidateName,
          loginId: prov.loginId,
          email: prov.email,
          temporaryPassword: prov.temporaryPassword,
        });
      }
      setBanner({
        type: 'ok',
        text: `Evaluation saved: ${payload.candidateName} — ${outcome}.${
          prov.status === 'PROVISIONED'
            ? ' Login credentials created — see the box below.'
            : outcome === 'PASS'
            ? ` Provisioning status: ${prov.status || 'QUEUED'}.`
            : ''
        }`,
      });
      setEvalForm({
        candidateName: '',
        candidatePhone: '',
        candidateEmail: '',
        vehicleSpecialization: 'CAR',
        drivingSkillScore: 80,
        teachingSkillScore: 80,
        trafficRulesScore: 80,
        result: '',
        remarks: '',
      });
      loadData({ preserveBanner: true });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleCreateRto = async (e) => {
    e.preventDefault();
    setBanner(null);
    try {
      const payload = {
        learnerId: rtoForm.learnerId.trim(),
        learnerName: rtoForm.learnerName.trim(),
        courseType: rtoForm.courseType,
        vehicleType: rtoForm.vehicleType,
        docsVerified: Boolean(rtoForm.docsVerified),
      };
      if (rtoForm.llNumber.trim()) payload.llNumber = rtoForm.llNumber.trim();
      if (rtoForm.llIssuedDate) payload.llIssuedDate = rtoForm.llIssuedDate;
      if (rtoForm.practicedVehicleId.trim()) payload.practicedVehicleId = rtoForm.practicedVehicleId.trim();
      await createRtoApplication(payload);
      setBanner({
        type: 'ok',
        text: `RTO application created for ${payload.learnerName}.${
          payload.llIssuedDate ? ' Auto 2-day & same-day LL expiry alerts scheduled.' : ''
        }`,
      });
      setRtoForm({
        learnerId: '',
        learnerName: '',
        courseType: 'CAR_PLUS_LICENCE',
        vehicleType: 'CAR',
        docsVerified: true,
        llNumber: '',
        llIssuedDate: '',
        practicedVehicleId: '',
      });
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleUpdateRto = async (e) => {
    e.preventDefault();
    if (!editingRtoId) return;
    setBanner(null);
    try {
      const payload = {};
      if (rtoEdit.stage) payload.stage = rtoEdit.stage;
      if (rtoEdit.llNumber) payload.llNumber = rtoEdit.llNumber;
      if (rtoEdit.llIssuedDate) payload.llIssuedDate = rtoEdit.llIssuedDate;
      if (rtoEdit.testDate) payload.testDate = rtoEdit.testDate;
      if (rtoEdit.testDayVehicleId) payload.testDayVehicleId = rtoEdit.testDayVehicleId;
      if (rtoEdit.testResult) payload.testResult = rtoEdit.testResult;
      if (rtoEdit.dlNumber) payload.dlNumber = rtoEdit.dlNumber;
      if (rtoEdit.dlIssuedDate) payload.dlIssuedDate = rtoEdit.dlIssuedDate;
      if (rtoEdit.parentUserId) payload.parentUserId = rtoEdit.parentUserId.trim();
      await updateRtoApplication(editingRtoId, payload);
      setBanner({ type: 'ok', text: 'RTO application updated.' });
      setEditingRtoId('');
      loadData();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleCreateInvoice = async (e) => {
    e.preventDefault();
    setBanner(null);
    try {
      if (invForm.kind === 'COURSE') {
        await createCourseInvoice({
          learnerId: invForm.learnerId.trim(),
          packageCode: invForm.packageCode,
        });
      } else if (invForm.kind === 'EXTRA_LESSON') {
        await createExtraLessonInvoice({
          learnerId: invForm.learnerId.trim(),
          quantity: Number(invForm.quantity || 1),
        });
      } else {
        await createRtoServiceInvoice({
          learnerId: invForm.learnerId.trim(),
          description: invForm.description.trim(),
          rtoFeeInr: Number(invForm.amountInr || 0),
        });
      }
      setBanner({ type: 'ok', text: `${invForm.kind} invoice generated.` });
      if (lookupId === invForm.learnerId.trim()) {
        const invRes = await getLearnerInvoices(lookupId);
        setLearnerInvoices(invRes?.invoices || []);
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleLookupInv = async (e) => {
    e.preventDefault();
    if (!lookupId.trim()) return;
    setBanner(null);
    try {
      const res = await getLearnerInvoices(lookupId.trim());
      setLearnerInvoices(res?.invoices || []);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleOfflinePay = async (e) => {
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
      setPayForm({ invoiceId: '', learnerId: '', method: 'CASH', amountInr: '', reference: '' });
      if (lookupId.trim()) {
        const invRes = await getLearnerInvoices(lookupId.trim());
        setLearnerInvoices(invRes?.invoices || []);
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const totalRtoAlertCount =
    (rtoAlerts.expiringSoonOrExpired?.length || 0) + (rtoAlerts.readyToBookTest?.length || 0);

  return (
    <div className="fg-ops">
      {/* Sidebar */}
      <aside className={`fg-ops-sb ${menuOpen ? 'is-open' : ''}`}>
        <div className="fg-ops-brand">
          <span className="fg-ops-mark">FG</span>
          <span className="fg-ops-wordmark">FIRSTGEAR</span>
          <span className="fg-ops-env">Staff</span>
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

        <nav className="fg-ops-nav" aria-label="Staff navigation">
          <div className="fg-ops-nav-label">Profiles &amp; Office</div>
          {STAFF_TABS.map((t) => {
            const Icon = t.icon;
            const badge = t.id === 'rto' && totalRtoAlertCount > 0;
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
                {badge && (
                  <span
                    style={{
                      marginLeft: 'auto',
                      fontSize: 10.5,
                      fontWeight: 700,
                      padding: '1px 6px',
                      borderRadius: 4,
                      background: '#ea580c',
                      color: '#fff',
                    }}
                  >
                    {totalRtoAlertCount}
                  </span>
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
              <div className="fg-ops-user-mail">Instructor &amp; Profiles</div>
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
            <span className="fg-ops-crumb-root">FirstGear Office</span>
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

          {/* ================= 1. ENQUIRIES & TRIAL CONVERSION ================= */}
          {tab === 'enquiries' && (
            <>
              <div className="fg-ops-toolbar">
                <div className="fg-ops-toolbar-group">
                  <select
                    className="fg-ops-select"
                    style={{ width: 130 }}
                    value={leadFilter.source}
                    onChange={(e) => setLeadFilter({ ...leadFilter, source: e.target.value })}
                  >
                    <option value="">All sources</option>
                    {LEAD_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <input
                    className="fg-ops-input"
                    style={{ width: 200 }}
                    placeholder="Search name or phone..."
                    value={leadFilter.q}
                    onChange={(e) => setLeadFilter({ ...leadFilter, q: e.target.value })}
                  />
                  <button type="button" className="fg-ops-btn" onClick={loadData}>
                    <Search size={13} /> Filter
                  </button>
                </div>
                <button
                  type="button"
                  className="fg-ops-btn is-primary"
                  onClick={() => setShowLeadForm((p) => !p)}
                >
                  {showLeadForm ? <X size={13} /> : <Plus size={13} />}
                  {showLeadForm ? 'Close' : 'Log Enquiry'}
                </button>
              </div>

              {showLeadForm && (
                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">Log Call / Walk-In / WhatsApp Enquiry</h2>
                  </div>
                  <div className="fg-ops-panel-body">
                    <form className="fg-ops-form-stack" onSubmit={handleCreateLead}>
                      <div className="fg-ops-form-grid">
                        <div className="fg-ops-field">
                          <label>Full Name *</label>
                          <input className="fg-ops-input" value={leadForm.fullName} onChange={(e) => setLeadForm({ ...leadForm, fullName: e.target.value })} required />
                        </div>
                        <div className="fg-ops-field">
                          <label>Phone *</label>
                          <input className="fg-ops-input" placeholder="+919800000000" value={leadForm.phone} onChange={(e) => setLeadForm({ ...leadForm, phone: e.target.value })} required />
                        </div>
                        <div className="fg-ops-field">
                          <label>Source</label>
                          <select className="fg-ops-select" value={leadForm.source} onChange={(e) => setLeadForm({ ...leadForm, source: e.target.value })}>
                            {LEAD_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
                          </select>
                        </div>
                        <div className="fg-ops-field">
                          <label>Vehicle</label>
                          <select className="fg-ops-select" value={leadForm.vehicleType} onChange={(e) => setLeadForm({ ...leadForm, vehicleType: e.target.value })}>
                            <option value="CAR">Car</option>
                            <option value="SCOOTER">Scooter</option>
                          </select>
                        </div>
                        <div className="fg-ops-field">
                          <label>Course</label>
                          <select className="fg-ops-select" value={leadForm.interestedCourse} onChange={(e) => setLeadForm({ ...leadForm, interestedCourse: e.target.value })}>
                            {COURSES.map((c) => <option key={c} value={c}>{c}</option>)}
                          </select>
                        </div>
                        <div className="fg-ops-field">
                          <label>Preferred Slot</label>
                          <input className="fg-ops-input" placeholder="07:00-08:00" value={leadForm.preferredTimeSlot} onChange={(e) => setLeadForm({ ...leadForm, preferredTimeSlot: e.target.value })} />
                        </div>
                        <div className="fg-ops-field">
                          <label>Email</label>
                          <input type="email" className="fg-ops-input" value={leadForm.email} onChange={(e) => setLeadForm({ ...leadForm, email: e.target.value })} />
                        </div>
                        <div className="fg-ops-field">
                          <label>Trial Date (optional)</label>
                          <input type="date" className="fg-ops-input" value={leadForm.trialDate} onChange={(e) => setLeadForm({ ...leadForm, trialDate: e.target.value, wantsTrial: Boolean(e.target.value) })} />
                        </div>
                      </div>
                      {leadForm.pickupRequired && (
                        <div className="fg-ops-field">
                          <label>Home Pick-Up Address *</label>
                          <input className="fg-ops-input" placeholder="Building, Area, Pune" value={leadForm.pickupAddress} onChange={(e) => setLeadForm({ ...leadForm, pickupAddress: e.target.value })} required />
                        </div>
                      )}
                      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 12.5 }}>
                          <label><input type="checkbox" checked={leadForm.hasLearnersLicence} onChange={(e) => setLeadForm({ ...leadForm, hasLearnersLicence: e.target.checked })} /> Has LL</label>
                          <label><input type="checkbox" checked={leadForm.pickupRequired} onChange={(e) => setLeadForm({ ...leadForm, pickupRequired: e.target.checked })} /> Home pick-up</label>
                          <label><input type="checkbox" checked={leadForm.femaleInstructorPref} onChange={(e) => setLeadForm({ ...leadForm, femaleInstructorPref: e.target.checked })} /> Woman instructor</label>
                          <label><input type="checkbox" checked={leadForm.wantsTrial} onChange={(e) => setLeadForm({ ...leadForm, wantsTrial: e.target.checked })} /> Wants trial</label>
                        </div>
                        <button type="submit" className="fg-ops-btn is-primary">Save Enquiry</button>
                      </div>
                    </form>
                  </div>
                </div>
              )}

              {convertingLead && (
                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">Convert Trial / Lead: {convertingLead.full_name || convertingLead.fullName}</h2>
                    <button type="button" className="fg-ops-btn is-sm" onClick={() => setConvertingLead(null)}><X size={12} /> Cancel</button>
                  </div>
                  <div className="fg-ops-panel-body">
                    <form className="fg-ops-form-stack" onSubmit={handleConvertLead}>
                      <div className="fg-ops-form-grid is-2">
                        <div className="fg-ops-field">
                          <label>Registration Track</label>
                          <select className="fg-ops-select" value={convertForm.registrationTrack} onChange={(e) => setConvertForm({ ...convertForm, registrationTrack: e.target.value })}>
                            <option value="SELF">SELF (Learner pays &amp; manages)</option>
                            <option value="PARENT_CHILD">PARENT_CHILD (Parent pays &amp; monitors)</option>
                          </select>
                        </div>
                        <div className="fg-ops-field">
                          <label>Course</label>
                          <select className="fg-ops-select" value={convertForm.courseCode} onChange={(e) => setConvertForm({ ...convertForm, courseCode: e.target.value })}>
                            {COURSES.map((c) => <option key={c} value={c}>{c}</option>)}
                          </select>
                        </div>
                      </div>
                      {convertForm.registrationTrack === 'PARENT_CHILD' && (
                        <div className="fg-ops-form-grid">
                          <div className="fg-ops-field"><label>Parent Name *</label><input className="fg-ops-input" value={convertForm.parentFullName} onChange={(e) => setConvertForm({ ...convertForm, parentFullName: e.target.value })} required /></div>
                          <div className="fg-ops-field"><label>Parent Phone *</label><input className="fg-ops-input" value={convertForm.parentPhone} onChange={(e) => setConvertForm({ ...convertForm, parentPhone: e.target.value })} required /></div>
                          <div className="fg-ops-field"><label>Parent Email</label><input type="email" className="fg-ops-input" value={convertForm.parentEmail} onChange={(e) => setConvertForm({ ...convertForm, parentEmail: e.target.value })} /></div>
                          <div className="fg-ops-field"><label>Billing Address *</label><input className="fg-ops-input" value={convertForm.billingAddress} onChange={(e) => setConvertForm({ ...convertForm, billingAddress: e.target.value })} required /></div>
                        </div>
                      )}
                      <div><button type="submit" className="fg-ops-btn is-primary">Convert to Enrollment</button></div>
                    </form>
                  </div>
                </div>
              )}

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Enquiries Pipeline</h2>
                  <span className="fg-ops-panel-meta">{leads.length} leads</span>
                </div>
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead>
                      <tr>
                        <th>Name / Phone</th>
                        <th>Source</th>
                        <th>Vehicle / Course</th>
                        <th>Preferences</th>
                        <th>Status</th>
                        <th className="is-r">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {leads.length === 0 ? (
                        <tr><td colSpan={6} className="fg-ops-empty-row"><EmptyState title="No enquiries logged yet." hint="Click Log Enquiry to capture phone, walk-in, or WhatsApp leads." /></td></tr>
                      ) : (
                        leads.map((l) => (
                          <tr key={l.id}>
                            <td>
                              <strong>{l.full_name || l.fullName}</strong>
                              <div className="fg-ops-num fg-ops-panel-meta">{l.phone}</div>
                            </td>
                            <td><span className="fg-ops-tag">{l.source}</span></td>
                            <td>
                              {l.vehicle_type || l.vehicleType} · {l.interested_course || l.interestedCourse || '—'}
                            </td>
                            <td className="fg-ops-panel-meta">
                              {[
                                (l.pickup_required || l.pickupRequired) && 'Pick-up',
                                (l.female_instructor_pref || l.femaleInstructorPref) && 'Woman Inst.',
                                (l.wants_trial || l.wantsTrial) && 'Trial',
                              ].filter(Boolean).join(', ') || 'Standard'}
                            </td>
                            <td><span className={`fg-ops-tag ${l.status === 'CONVERTED' ? 'is-ok' : 'is-warn'}`}>{l.status}</span></td>
                            <td className="is-r">
                              {l.status !== 'CONVERTED' && (
                                <button
                                  type="button"
                                  className="fg-ops-btn is-sm"
                                  onClick={() => {
                                    setConvertingLead(l);
                                    setConvertForm((p) => ({
                                      ...p,
                                      courseCode: l.interested_course || l.interestedCourse || 'CAR_LEARNER',
                                    }));
                                  }}
                                >
                                  Convert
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
            </>
          )}

          {/* ================= 2. LEARNERS & DOCUMENT VAULT ================= */}
          {tab === 'learners' && (
            <>
              <div className="fg-ops-toolbar">
                <div className="fg-ops-toolbar-group">
                  <input
                    className="fg-ops-input"
                    style={{ width: '100%', maxWidth: 260 }}
                    placeholder="Search learner name, phone, LL..."
                    value={learnerQuery}
                    onChange={(e) => setLearnerQuery(e.target.value)}
                  />
                  <button type="button" className="fg-ops-btn" onClick={loadData}>
                    <Search size={13} /> Search
                  </button>
                </div>
                <div className="fg-ops-toolbar-group">
                  <button type="button" className="fg-ops-btn is-primary" onClick={() => setRegTrack(regTrack === 'SELF' ? '' : 'SELF')}>
                    <Plus size={13} /> Register Self
                  </button>
                  <button type="button" className="fg-ops-btn is-dark" onClick={() => setRegTrack(regTrack === 'PARENT_CHILD' ? '' : 'PARENT_CHILD')}>
                    <Plus size={13} /> Register Parent + Child
                  </button>
                </div>
              </div>

              {regTrack && (
                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">
                      {regTrack === 'PARENT_CHILD' ? 'Track B: Parent + Child Registration' : 'Track A: Self-Paying Learner Registration'}
                    </h2>
                    <button type="button" className="fg-ops-btn is-sm" onClick={() => setRegTrack('')}><X size={12} /> Close</button>
                  </div>
                  <div className="fg-ops-panel-body">
                    <form className="fg-ops-form-stack" onSubmit={handleRegisterLearner}>
                      {regTrack === 'PARENT_CHILD' && (
                        <div className="fg-ops-form-grid">
                          <div className="fg-ops-field"><label>Parent Name *</label><input className="fg-ops-input" value={parentForm.fullName} onChange={(e) => setParentForm({ ...parentForm, fullName: e.target.value })} required /></div>
                          <div className="fg-ops-field"><label>Parent Phone *</label><input className="fg-ops-input" value={parentForm.phone} onChange={(e) => setParentForm({ ...parentForm, phone: e.target.value })} required /></div>
                          <div className="fg-ops-field"><label>Parent Email</label><input type="email" className="fg-ops-input" value={parentForm.email} onChange={(e) => setParentForm({ ...parentForm, email: e.target.value })} /></div>
                          <div className="fg-ops-field"><label>Billing Address *</label><input className="fg-ops-input" value={parentForm.billingAddress} onChange={(e) => setParentForm({ ...parentForm, billingAddress: e.target.value })} required /></div>
                        </div>
                      )}
                      <div className="fg-ops-form-grid">
                        <div className="fg-ops-field"><label>Learner Name *</label><input className="fg-ops-input" value={selfForm.fullName} onChange={(e) => setSelfForm({ ...selfForm, fullName: e.target.value })} required /></div>
                        <div className="fg-ops-field"><label>Learner Phone *</label><input className="fg-ops-input" value={selfForm.phone} onChange={(e) => setSelfForm({ ...selfForm, phone: e.target.value })} required /></div>
                        <div className="fg-ops-field">
                          <label>Vehicle</label>
                          <select className="fg-ops-select" value={selfForm.vehicleType} onChange={(e) => setSelfForm({ ...selfForm, vehicleType: e.target.value })}>
                            <option value="CAR">Car</option><option value="SCOOTER">Scooter</option>
                          </select>
                        </div>
                        <div className="fg-ops-field">
                          <label>Course</label>
                          <select className="fg-ops-select" value={selfForm.courseCode} onChange={(e) => setSelfForm({ ...selfForm, courseCode: e.target.value })}>
                            {COURSES.map((c) => <option key={c} value={c}>{c}</option>)}
                          </select>
                        </div>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                        <div style={{ display: 'flex', gap: 14, fontSize: 12.5 }}>
                          <label><input type="checkbox" checked={selfForm.hasLearnersLicence} onChange={(e) => setSelfForm({ ...selfForm, hasLearnersLicence: e.target.checked })} /> Has LL</label>
                          <label><input type="checkbox" checked={selfForm.pickupRequired} onChange={(e) => setSelfForm({ ...selfForm, pickupRequired: e.target.checked })} /> Home pick-up</label>
                          <label><input type="checkbox" checked={selfForm.femaleInstructorPref} onChange={(e) => setSelfForm({ ...selfForm, femaleInstructorPref: e.target.checked })} /> Woman instructor</label>
                        </div>
                        <button type="submit" className="fg-ops-btn is-primary">Complete Registration</button>
                      </div>
                      {selfForm.pickupRequired && (
                        <div className="fg-ops-field">
                          <label>Pick-Up Address *</label>
                          <input className="fg-ops-input" value={selfForm.pickupAddress} onChange={(e) => setSelfForm({ ...selfForm, pickupAddress: e.target.value })} required />
                        </div>
                      )}
                    </form>
                  </div>
                </div>
              )}

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Learner Directory</h2>
                  <span className="fg-ops-panel-meta">{learners.length} learners</span>
                </div>
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead>
                      <tr><th>Learner</th><th>Phone</th><th>Track</th><th>Course</th><th>LL</th><th className="is-r">Vault</th></tr>
                    </thead>
                    <tbody>
                      {learners.length === 0 ? (
                        <tr><td colSpan={6} className="fg-ops-empty-row"><EmptyState title="No learners found." hint="Register a Self or Parent + Child learner above to get started." /></td></tr>
                      ) : (
                        learners.map((ln) => (
                          <tr key={ln.id}>
                            <td><strong>{ln.full_name || ln.fullName}</strong></td>
                            <td className="fg-ops-num">{ln.phone}</td>
                            <td><span className="fg-ops-tag">{ln.registration_track || ln.registrationTrack || 'SELF'}</span></td>
                            <td>{ln.course_code || ln.courseCode}</td>
                            <td>{ln.has_learners_licence ? 'Yes' : 'No'}</td>
                            <td className="is-r">
                              <button type="button" className="fg-ops-btn is-sm" onClick={() => handleOpenLearner(ln.id)}>
                                Open Vault
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {selectedLearner && (
                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <div>
                      <h2 className="fg-ops-panel-title">Document Vault — {selectedLearner.full_name || selectedLearner.fullName}</h2>
                      {selectedLearner._authLoginId && (
                        <span className="fg-ops-panel-meta">Linked account: {selectedLearner._authLoginId}</span>
                      )}
                    </div>
                    <button type="button" className="fg-ops-btn is-sm" onClick={() => setSelectedLearner(null)}><X size={12} /> Close</button>
                  </div>
                  <div className="fg-ops-table-wrap">
                    <table className="fg-ops-table">
                      <thead><tr><th>Document Type</th><th>Status</th><th>Uploaded</th><th className="is-r">Action</th></tr></thead>
                      <tbody>
                        {(selectedLearner.documents || []).length === 0 ? (
                          <tr><td colSpan={4} className="fg-ops-empty-row"><EmptyState title="No documents uploaded yet." hint="Signup and office-uploaded documents will appear here for verification." /></td></tr>
                        ) : (
                          selectedLearner.documents.map((doc) => {
                            const docUrl = doc.storagePath || doc.storage_path || '';
                            const isViewableUrl = /^https?:\/\//i.test(docUrl);
                            return (
                            <tr key={`${doc._source || 'doc'}-${doc.id}`}>
                              <td>
                                <strong>{(doc.doc_type || doc.docType || '').replace(/_/g, ' ')}</strong>
                                {(doc.file_name || doc.fileName) && (
                                  <div style={{ fontSize: 11.5, color: '#6b7280' }}>{doc.file_name || doc.fileName}</div>
                                )}
                              </td>
                              <td><span className={`fg-ops-tag ${doc.verified ? 'is-ok' : 'is-warn'}`}>{doc.verified ? 'Verified' : 'Pending'}</span></td>
                              <td className="fg-ops-num">{shortDate(doc.created_at || doc.createdAt)}</td>
                              <td className="is-r">
                                <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                                  {isViewableUrl ? (
                                    <a
                                      href={docUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="fg-ops-btn is-sm"
                                      style={{ textDecoration: 'none' }}
                                    >
                                      <ExternalLink size={12} /> View
                                    </a>
                                  ) : (
                                    <span className="fg-ops-tag" title="Uploaded before Cloudinary was enabled">No preview</span>
                                  )}
                                  <button type="button" className="fg-ops-btn is-sm" onClick={() => handleVerifyDoc(doc, !doc.verified)}>
                                    <CheckCircle2 size={12} /> {doc.verified ? 'Unverify' : 'Verify'}
                                  </button>
                                </div>
                              </td>
                            </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {/* ================= 3. INSTRUCTORS & SHIFTS ================= */}
          {tab === 'instructors' && (
            <div className="fg-ops-split">
              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Add / Update Shift</h2>
                </div>
                <div className="fg-ops-panel-body">
                  <form className="fg-ops-form-stack" onSubmit={handleUpsertShift}>
                    <div className="fg-ops-field"><label>Instructor ID *</label><input className="fg-ops-input" placeholder="INST-01" value={shiftForm.instructorId} onChange={(e) => setShiftForm({ ...shiftForm, instructorId: e.target.value })} required /></div>
                    <div className="fg-ops-field"><label>Instructor Name *</label><input className="fg-ops-input" value={shiftForm.instructorName} onChange={(e) => setShiftForm({ ...shiftForm, instructorName: e.target.value })} required /></div>
                    <div className="fg-ops-form-grid is-2">
                      <div className="fg-ops-field">
                        <label>Gender</label>
                        <select className="fg-ops-select" value={shiftForm.gender} onChange={(e) => setShiftForm({ ...shiftForm, gender: e.target.value })}>
                          <option value="MALE">Male</option><option value="FEMALE">Female</option><option value="OTHER">Other</option>
                        </select>
                      </div>
                      <div className="fg-ops-field">
                        <label>Specialization</label>
                        <select className="fg-ops-select" value={shiftForm.vehicleSpecialization} onChange={(e) => setShiftForm({ ...shiftForm, vehicleSpecialization: e.target.value })}>
                          <option value="CAR">Car</option><option value="SCOOTER">Scooter</option><option value="BOTH">Both</option>
                        </select>
                      </div>
                    </div>
                    <div className="fg-ops-form-grid is-2">
                      <div className="fg-ops-field"><label>Start (24h)</label><input className="fg-ops-input" placeholder="06:00" value={shiftForm.shiftStart} onChange={(e) => setShiftForm({ ...shiftForm, shiftStart: e.target.value })} required /></div>
                      <div className="fg-ops-field"><label>End (24h)</label><input className="fg-ops-input" placeholder="13:00" value={shiftForm.shiftEnd} onChange={(e) => setShiftForm({ ...shiftForm, shiftEnd: e.target.value })} required /></div>
                    </div>
                    <button type="submit" className="fg-ops-btn is-primary">Save Shift</button>
                  </form>
                </div>
              </div>

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Active Instructors</h2>
                  <span className="fg-ops-panel-meta">{instructors.length} total</span>
                </div>
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead><tr><th>Instructor</th><th>Gender</th><th>Specialization</th><th>Shift</th><th>Pick-up</th><th className="is-r">Leave</th></tr></thead>
                    <tbody>
                      {instructors.length === 0 ? (
                        <tr><td colSpan={6} className="fg-ops-empty-row"><EmptyState title="No instructor shifts configured yet." hint="Use Add / Update Shift on the left to make instructors bookable." /></td></tr>
                      ) : (
                        instructors.map((i) => (
                          <tr key={i.instructor_id}>
                            <td><strong>{i.instructor_name}</strong><div className="fg-ops-mono">{i.instructor_id}</div></td>
                            <td>{i.gender}</td>
                            <td><span className="fg-ops-tag">{i.vehicle_specialization}</span></td>
                            <td className="fg-ops-num">{String(i.shift_start).slice(0, 5)}–{String(i.shift_end).slice(0, 5)}</td>
                            <td>{i.home_pickup_capable ? 'Yes' : 'No'}</td>
                            <td className="is-r">
                              <button
                                type="button"
                                className="fg-ops-btn is-danger"
                                onClick={async () => {
                                  try {
                                    const today = new Date().toISOString().slice(0, 10);
                                    await triggerInstructorLeave({ instructorId: i.instructor_id, date: today, reason: 'Marked on leave by Office Staff' });
                                    setBanner({ type: 'ok', text: `Marked ${i.instructor_name} on leave for ${today}. Affected slots flagged NEEDS_SUBSTITUTE.` });
                                  } catch (err) {
                                    setBanner({ type: 'error', text: err.message });
                                  }
                                }}
                              >
                                Leave Today
                              </button>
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

          {/* ================= 4. CANDIDATE EVALUATIONS ================= */}
          {tab === 'evaluate' && (
            <div className="fg-ops-split">
              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Evaluate Candidate</h2>
                  <span className="fg-ops-panel-meta">PASS emits login provisioning</span>
                </div>
                <div className="fg-ops-panel-body">
                  <form className="fg-ops-form-stack" onSubmit={handleEvaluate}>
                    <div className="fg-ops-field"><label>Candidate Name *</label><input className="fg-ops-input" value={evalForm.candidateName} onChange={(e) => setEvalForm({ ...evalForm, candidateName: e.target.value })} required /></div>
                    <div className="fg-ops-field"><label>Phone *</label><input className="fg-ops-input" value={evalForm.candidatePhone} onChange={(e) => setEvalForm({ ...evalForm, candidatePhone: e.target.value })} required /></div>
                    <div className="fg-ops-field"><label>Email *</label><input type="email" className="fg-ops-input" value={evalForm.candidateEmail} onChange={(e) => setEvalForm({ ...evalForm, candidateEmail: e.target.value })} required /></div>
                    <div className="fg-ops-field">
                      <label>Vehicle Specialization</label>
                      <select className="fg-ops-select" value={evalForm.vehicleSpecialization} onChange={(e) => setEvalForm({ ...evalForm, vehicleSpecialization: e.target.value })}>
                        <option value="CAR">Car</option><option value="SCOOTER">Scooter</option>
                      </select>
                    </div>
                    <div className="fg-ops-form-grid is-2">
                      <div className="fg-ops-field"><label>Driving (0–100)</label><input type="number" min="0" max="100" className="fg-ops-input" value={evalForm.drivingSkillScore} onChange={(e) => setEvalForm({ ...evalForm, drivingSkillScore: e.target.value })} required /></div>
                      <div className="fg-ops-field"><label>Teaching (0–100)</label><input type="number" min="0" max="100" className="fg-ops-input" value={evalForm.teachingSkillScore} onChange={(e) => setEvalForm({ ...evalForm, teachingSkillScore: e.target.value })} required /></div>
                    </div>
                    <div className="fg-ops-form-grid is-2">
                      <div className="fg-ops-field"><label>Traffic Rules (0–100)</label><input type="number" min="0" max="100" className="fg-ops-input" value={evalForm.trafficRulesScore} onChange={(e) => setEvalForm({ ...evalForm, trafficRulesScore: e.target.value })} required /></div>
                      <div className="fg-ops-field">
                        <label>Result (optional)</label>
                        <select className="fg-ops-select" value={evalForm.result} onChange={(e) => setEvalForm({ ...evalForm, result: e.target.value })}>
                          <option value="">Auto (≥70 avg, ≥60 each)</option>
                          <option value="PASS">PASS</option>
                          <option value="FAIL">FAIL</option>
                        </select>
                      </div>
                    </div>
                    <div className="fg-ops-field"><label>Remarks</label><input className="fg-ops-input" value={evalForm.remarks} onChange={(e) => setEvalForm({ ...evalForm, remarks: e.target.value })} /></div>
                    <button type="submit" className="fg-ops-btn is-primary">Record Evaluation</button>
                  </form>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {issuedCreds && (
                  <div className="fg-ops-panel" style={{ borderColor: '#10b981' }}>
                    <div className="fg-ops-panel-head" style={{ background: '#ecfdf5', borderBottomColor: '#a7f3d0' }}>
                      <h2 className="fg-ops-panel-title" style={{ color: '#065f46' }}>
                        Instructor Login Created — {issuedCreds.name}
                      </h2>
                      <button type="button" className="fg-ops-btn is-sm" onClick={() => setIssuedCreds(null)}>
                        <X size={12} /> Dismiss
                      </button>
                    </div>
                    <div className="fg-ops-panel-body fg-ops-creds-grid">
                      <div>
                        <div className="fg-ops-cell-label">Login ID</div>
                        <div className="fg-ops-mono" style={{ fontWeight: 700, marginTop: 4 }}>{issuedCreds.loginId}</div>
                      </div>
                      <div>
                        <div className="fg-ops-cell-label">Email</div>
                        <div className="fg-ops-mono" style={{ fontWeight: 700, marginTop: 4 }}>{issuedCreds.email}</div>
                      </div>
                      <div>
                        <div className="fg-ops-cell-label">Temporary Password</div>
                        <div className="fg-ops-mono" style={{ fontWeight: 700, marginTop: 4, color: '#ea580c' }}>{issuedCreds.temporaryPassword}</div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">Past Evaluations</h2>
                    <span className="fg-ops-panel-meta">{evaluations.length} records</span>
                  </div>
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead><tr><th>Candidate</th><th>Type</th><th className="is-r">Driving</th><th className="is-r">Teaching</th><th className="is-r">Rules</th><th>Result</th></tr></thead>
                    <tbody>
                      {evaluations.length === 0 ? (
                        <tr><td colSpan={6} className="fg-ops-empty-row"><EmptyState title="No instructor evaluations recorded yet." hint="Evaluate a candidate on the left — PASS automatically creates their login." /></td></tr>
                      ) : (
                        evaluations.map((ev) => (
                          <tr key={ev.id}>
                            <td><strong>{ev.candidate_name || ev.candidateName}</strong><div className="fg-ops-panel-meta">{ev.candidate_email || ev.candidateEmail}</div></td>
                            <td>{ev.vehicle_specialization || ev.vehicleSpecialization}</td>
                            <td className="is-r">{ev.driving_skill_score ?? ev.drivingSkillScore}</td>
                            <td className="is-r">{ev.teaching_skill_score ?? ev.teachingSkillScore}</td>
                            <td className="is-r">{ev.traffic_rules_score ?? ev.trafficRulesScore}</td>
                            <td><span className={`fg-ops-tag ${ev.result === 'PASS' ? 'is-ok' : 'is-bad'}`}>{ev.result}</span></td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= 5. RTO LIFECYCLE PIPELINE ================= */}
          {tab === 'rto' && (
            <>
              {(rtoAlerts.expiringSoonOrExpired?.length > 0 || rtoAlerts.readyToBookTest?.length > 0) && (
                <div className="fg-ops-alert">
                  <AlertTriangle size={14} />
                  <span>
                    <strong>{rtoAlerts.expiringSoonOrExpired.length}</strong> expiring/expired LL ·{' '}
                    <strong>{rtoAlerts.readyToBookTest.length}</strong> eligible to book driving test (30+ days passed).
                  </span>
                </div>
              )}

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Create RTO Application</h2>
                  <span className="fg-ops-panel-meta">Enforces 30-day wait &amp; 2-day/same-day LL expiry alerts</span>
                </div>
                <div className="fg-ops-panel-body">
                  <form className="fg-ops-form-grid" onSubmit={handleCreateRto}>
                    <div className="fg-ops-field"><label>Learner ID *</label><input className="fg-ops-input" placeholder="UUID or code" value={rtoForm.learnerId} onChange={(e) => setRtoForm({ ...rtoForm, learnerId: e.target.value })} required /></div>
                    <div className="fg-ops-field"><label>Learner Name *</label><input className="fg-ops-input" value={rtoForm.learnerName} onChange={(e) => setRtoForm({ ...rtoForm, learnerName: e.target.value })} required /></div>
                    <div className="fg-ops-field">
                      <label>Course</label>
                      <select className="fg-ops-select" value={rtoForm.courseType} onChange={(e) => setRtoForm({ ...rtoForm, courseType: e.target.value })}>
                        {COURSES.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                    <div className="fg-ops-field">
                      <label>Vehicle</label>
                      <select className="fg-ops-select" value={rtoForm.vehicleType} onChange={(e) => setRtoForm({ ...rtoForm, vehicleType: e.target.value })}>
                        <option value="CAR">Car</option><option value="SCOOTER">Scooter</option>
                      </select>
                    </div>
                    <div className="fg-ops-field"><label>LL Number</label><input className="fg-ops-input" value={rtoForm.llNumber} onChange={(e) => setRtoForm({ ...rtoForm, llNumber: e.target.value })} /></div>
                    <div className="fg-ops-field"><label>LL Issued Date</label><input type="date" className="fg-ops-input" value={rtoForm.llIssuedDate} onChange={(e) => setRtoForm({ ...rtoForm, llIssuedDate: e.target.value })} /></div>
                    <div className="fg-ops-field"><label>Practised Car ID</label><input className="fg-ops-input" placeholder="CAR-07" value={rtoForm.practicedVehicleId} onChange={(e) => setRtoForm({ ...rtoForm, practicedVehicleId: e.target.value })} /></div>
                    <button type="submit" className="fg-ops-btn is-primary"><Plus size={13} /> Add RTO</button>
                  </form>
                </div>
              </div>

              {editingRtoId && (
                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">Update RTO Stage / Dates</h2>
                    <button type="button" className="fg-ops-btn is-sm" onClick={() => setEditingRtoId('')}><X size={12} /> Cancel</button>
                  </div>
                  <div className="fg-ops-panel-body">
                    <form className="fg-ops-form-grid" onSubmit={handleUpdateRto}>
                      <div className="fg-ops-field">
                        <label>Stage</label>
                        <select className="fg-ops-select" value={rtoEdit.stage} onChange={(e) => setRtoEdit({ ...rtoEdit, stage: e.target.value })}>
                          <option value="">Auto</option>
                          {RTO_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                      </div>
                      <div className="fg-ops-field"><label>LL Issued Date</label><input type="date" className="fg-ops-input" value={rtoEdit.llIssuedDate} onChange={(e) => setRtoEdit({ ...rtoEdit, llIssuedDate: e.target.value })} /></div>
                      <div className="fg-ops-field"><label>Test Date</label><input type="date" className="fg-ops-input" value={rtoEdit.testDate} onChange={(e) => setRtoEdit({ ...rtoEdit, testDate: e.target.value })} /></div>
                      <div className="fg-ops-field"><label>Test-Day Vehicle</label><input className="fg-ops-input" placeholder="Same as practised" value={rtoEdit.testDayVehicleId} onChange={(e) => setRtoEdit({ ...rtoEdit, testDayVehicleId: e.target.value })} /></div>
                      <div className="fg-ops-field">
                        <label>Test Result</label>
                        <select className="fg-ops-select" value={rtoEdit.testResult} onChange={(e) => setRtoEdit({ ...rtoEdit, testResult: e.target.value })}>
                          <option value="">Unchanged</option><option value="PASS">PASS</option><option value="FAIL">FAIL</option>
                        </select>
                      </div>
                      <div className="fg-ops-field"><label>DL Number</label><input className="fg-ops-input" value={rtoEdit.dlNumber} onChange={(e) => setRtoEdit({ ...rtoEdit, dlNumber: e.target.value })} /></div>
                      <div className="fg-ops-field"><label>DL Issued Date</label><input type="date" className="fg-ops-input" value={rtoEdit.dlIssuedDate} onChange={(e) => setRtoEdit({ ...rtoEdit, dlIssuedDate: e.target.value })} /></div>
                      <div className="fg-ops-field"><label>Parent User ID (optional)</label><input className="fg-ops-input" placeholder="For parent alert" value={rtoEdit.parentUserId} onChange={(e) => setRtoEdit({ ...rtoEdit, parentUserId: e.target.value })} /></div>
                      <button type="submit" className="fg-ops-btn is-primary">Save Update</button>
                    </form>
                  </div>
                </div>
              )}

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">RTO Applications</h2>
                  <span className="fg-ops-panel-meta">{rtoApps.length} total</span>
                </div>
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead><tr><th>Learner</th><th>Stage</th><th>LL Expiry</th><th>Earliest Test</th><th>Test Date / Car</th><th className="is-r">Action</th></tr></thead>
                    <tbody>
                      {rtoApps.length === 0 ? (
                        <tr><td colSpan={6} className="fg-ops-empty-row"><EmptyState title="No RTO applications yet." hint="Add a learner above to track the 30-day LL wait and 6-month expiry." /></td></tr>
                      ) : (
                        rtoApps.map((app) => (
                          <tr key={app.id}>
                            <td><strong>{app.learner_name}</strong><div className="fg-ops-panel-meta">{app.course_type}</div></td>
                            <td>
                              <span className={`fg-ops-tag ${app.stage === 'TEST_PASSED' || app.stage === 'DL_ISSUED' ? 'is-ok' : app.stage === 'TEST_FAILED' ? 'is-bad' : 'is-warn'}`}>{app.stage}</span>
                              {app.review_requested && (
                                <div className="fg-ops-panel-meta">Review requested · Next: {app.next_course_offered || 'REFRESHER'}</div>
                              )}
                              {app.stage === 'TEST_FAILED' && app.extra_lessons_recommended > 0 && (
                                <div className="fg-ops-panel-meta">Rec: {app.extra_lessons_recommended} extra lessons</div>
                              )}
                            </td>
                            <td className="fg-ops-num">{shortDate(app.ll_expiry_date)}</td>
                            <td className="fg-ops-num">{shortDate(app.earliest_test_date)}</td>
                            <td className="fg-ops-num">{shortDate(app.test_date)} {app.test_day_vehicle_id ? `· ${app.test_day_vehicle_id}` : ''}</td>
                            <td className="is-r">
                              <button
                                type="button"
                                className="fg-ops-btn is-sm"
                                onClick={() => {
                                  setEditingRtoId(app.id);
                                  setRtoEdit({
                                    stage: app.stage || '',
                                    llNumber: app.ll_number || '',
                                    llIssuedDate: shortDate(app.ll_issued_date) === '—' ? '' : shortDate(app.ll_issued_date),
                                    testDate: shortDate(app.test_date) === '—' ? '' : shortDate(app.test_date),
                                    testDayVehicleId: app.test_day_vehicle_id || app.practiced_vehicle_id || '',
                                    testResult: '',
                                    dlNumber: app.dl_number || '',
                                    dlIssuedDate: shortDate(app.dl_issued_date) === '—' ? '' : shortDate(app.dl_issued_date),
                                    parentUserId: '',
                                  });
                                }}
                              >
                                Update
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
                  <h2 className="fg-ops-panel-title">LL Mock Test Readiness</h2>
                  <span className="fg-ops-panel-meta">{mockReadiness.length} learners tested</span>
                </div>
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead><tr><th>Learner</th><th className="is-r">Attempts</th><th className="is-r">Best / Latest</th><th>Readiness</th></tr></thead>
                    <tbody>
                      {mockReadiness.length === 0 ? (
                        <tr><td colSpan={4} className="fg-ops-empty-row"><EmptyState title="No mock test attempts recorded yet." hint="Readiness statuses appear once learners submit road-sign quizzes." /></td></tr>
                      ) : (
                        mockReadiness.map((m) => (
                          <tr key={m.learnerId}>
                            <td><strong>{m.learnerName}</strong></td>
                            <td className="is-r">{m.attemptCount ?? m.totalAttempts ?? '—'}</td>
                            <td className="is-r">{m.bestScorePercent ?? m.latestScorePercent ?? '—'}%</td>
                            <td><span className={`fg-ops-tag ${m.status === 'READY' ? 'is-ok' : 'is-warn'}`}>{m.status}</span></td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* ================= 6. ALERTS & NOTIFICATION QUEUE ================= */}
          {tab === 'notifications' && <NotificationsPanel onNotify={onNotify} />}

          {/* ================= 7. OFFLINE FEES & INVOICES ================= */}
          {tab === 'billing' && (
            <>
              <div className="fg-ops-2col">
                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">Generate GST Invoice</h2>
                  </div>
                  <div className="fg-ops-panel-body">
                    <form className="fg-ops-form-stack" onSubmit={handleCreateInvoice}>
                      <div className="fg-ops-form-grid is-2">
                        <div className="fg-ops-field">
                          <label>Invoice Type</label>
                          <select className="fg-ops-select" value={invForm.kind} onChange={(e) => setInvForm({ ...invForm, kind: e.target.value })}>
                            <option value="COURSE">Course</option>
                            <option value="EXTRA_LESSON">Extra Lesson (₹450)</option>
                            <option value="RTO_SERVICE">RTO Fee (0% GST)</option>
                          </select>
                        </div>
                        <div className="fg-ops-field">
                          <label>Learner UUID *</label>
                          <input className="fg-ops-input" value={invForm.learnerId} onChange={(e) => setInvForm({ ...invForm, learnerId: e.target.value })} required />
                        </div>
                      </div>
                      {invForm.kind === 'COURSE' && (
                        <div className="fg-ops-field">
                          <label>Package</label>
                          <select className="fg-ops-select" value={invForm.packageCode} onChange={(e) => setInvForm({ ...invForm, packageCode: e.target.value })}>
                            {packages.map((p) => <option key={p.code} value={p.code}>{p.name} ({fmtInr(p.totalInr)})</option>)}
                          </select>
                        </div>
                      )}
                      {invForm.kind === 'EXTRA_LESSON' && (
                        <div className="fg-ops-field">
                          <label>Quantity</label>
                          <input type="number" min="1" className="fg-ops-input" value={invForm.quantity} onChange={(e) => setInvForm({ ...invForm, quantity: e.target.value })} />
                        </div>
                      )}
                      {invForm.kind === 'RTO_SERVICE' && (
                        <div className="fg-ops-form-grid is-2">
                          <div className="fg-ops-field"><label>Description</label><input className="fg-ops-input" value={invForm.description} onChange={(e) => setInvForm({ ...invForm, description: e.target.value })} /></div>
                          <div className="fg-ops-field"><label>Fee (₹)</label><input type="number" className="fg-ops-input" value={invForm.amountInr} onChange={(e) => setInvForm({ ...invForm, amountInr: e.target.value })} /></div>
                        </div>
                      )}
                      <button type="submit" className="fg-ops-btn is-primary">Create Invoice</button>
                    </form>
                  </div>
                </div>

                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">Record Offline Fee</h2>
                    <span className="fg-ops-panel-meta">Cash / UPI / Card</span>
                  </div>
                  <div className="fg-ops-panel-body">
                    <form className="fg-ops-form-stack" onSubmit={handleOfflinePay}>
                      <div className="fg-ops-form-grid is-2">
                        <div className="fg-ops-field"><label>Invoice UUID *</label><input className="fg-ops-input" value={payForm.invoiceId} onChange={(e) => setPayForm({ ...payForm, invoiceId: e.target.value })} required /></div>
                        <div className="fg-ops-field"><label>Learner UUID</label><input className="fg-ops-input" value={payForm.learnerId} onChange={(e) => setPayForm({ ...payForm, learnerId: e.target.value })} /></div>
                      </div>
                      <div className="fg-ops-form-grid is-2">
                        <div className="fg-ops-field"><label>Amount (₹) *</label><input type="number" min="1" className="fg-ops-input" value={payForm.amountInr} onChange={(e) => setPayForm({ ...payForm, amountInr: e.target.value })} required /></div>
                        <div className="fg-ops-field">
                          <label>Method</label>
                          <select className="fg-ops-select" value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}>
                            <option value="CASH">Cash</option><option value="UPI">UPI</option><option value="CARD">Card</option>
                          </select>
                        </div>
                      </div>
                      <div className="fg-ops-field"><label>Reference</label><input className="fg-ops-input" value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} /></div>
                      <button type="submit" className="fg-ops-btn is-primary">Record Payment</button>
                    </form>
                  </div>
                </div>
              </div>

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Lookup Learner Invoices</h2>
                  <form className="fg-ops-toolbar-group" onSubmit={handleLookupInv}>
                    <input className="fg-ops-input" style={{ width: '100%', maxWidth: 280 }} placeholder="Paste Learner UUID" value={lookupId} onChange={(e) => setLookupId(e.target.value)} />
                    <button type="submit" className="fg-ops-btn"><Search size={13} /> Lookup</button>
                  </form>
                </div>
                {learnerInvoices !== null && (
                  <div className="fg-ops-table-wrap">
                    <table className="fg-ops-table">
                      <thead><tr><th>Invoice</th><th>Type</th><th>Status</th><th className="is-r">Total</th><th className="is-r">Paid</th><th className="is-r">Balance</th></tr></thead>
                      <tbody>
                        {learnerInvoices.length === 0 ? (
                          <tr><td colSpan={6} className="fg-ops-empty-row"><EmptyState title="No invoices found." hint="Generate a GST invoice above or look up another learner UUID." /></td></tr>
                        ) : (
                          learnerInvoices.map((inv) => (
                            <tr key={inv.id}>
                              <td className="fg-ops-mono">{inv.invoiceNumber || inv.id.slice(0, 8)}</td>
                              <td>{inv.invoiceType}</td>
                              <td><span className={`fg-ops-tag ${inv.status === 'PAID' ? 'is-ok' : 'is-warn'}`}>{inv.status}</span></td>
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
            </>
          )}
          {/* ================= 8. ACCOUNT / PASSWORD ================= */}
          {tab === 'account' && (
            <div className="fg-ops-panel" style={{ maxWidth: 480 }}>
              <div className="fg-ops-panel-head">
                <h2 className="fg-ops-panel-title">Change Password</h2>
                {authUser.mustChangePassword && (
                  <span className="fg-ops-tag is-warn">Required</span>
                )}
              </div>
              <div className="fg-ops-panel-body">
                <form className="fg-ops-form-stack" onSubmit={handleChangePassword}>
                  <div className="fg-ops-field">
                    <label>Current Password *</label>
                    <PasswordInput
                      value={pwForm.currentPassword}
                      onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                      required
                    />
                  </div>
                  <div className="fg-ops-field">
                    <label>New Password *</label>
                    <PasswordInput
                      value={pwForm.newPassword}
                      onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                      required
                    />
                  </div>
                  <div className="fg-ops-field">
                    <label>Confirm New Password *</label>
                    <PasswordInput
                      value={pwForm.confirmPassword}
                      onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
                      required
                    />
                  </div>
                  <button type="submit" className="fg-ops-btn is-primary">Update Password</button>
                </form>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
