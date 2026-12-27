import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bell,
  BookOpen,
  Calendar,
  ExternalLink,
  FileCheck2,
  IndianRupee,
  LogOut,
  Menu,
  RefreshCw,
  ShieldCheck,
  Star,
  TrendingUp,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import PasswordInput from './PasswordInput.jsx';
import CoursePlanView from './CoursePlanView.jsx';
import CourseCheckoutModal from './CourseCheckoutModal.jsx';
import EmptyState from './EmptyState.jsx';
import {
  addChildAccount,
  bookExtraLesson,
  cancelSlot,
  changePassword,
  checkAvailability,
  checkExtraAvailable,
  createLearnerCheckout,
  createSlotHold,
  enrollCourse,
  fetchUserDocuments,
  fileToDocumentPayload,
  getLearnerBillingSummary,
  getLearnerInvoices,
  getLearnerMockTests,
  getLearnerProgress,
  getMockTestQuestions,
  getMyChildren,
  getMyInbox,
  getMyParents,
  getMyReviews,
  getNotificationPrefs,
  listBillingPackages,
  listEnrollments,
  listInstructorProfiles,
  listLearnerDocuments,
  listRtoApplications,
  listSlots,
  markNotificationRead,
  payLearnerInvoice,
  releaseSlotHold,
  rescheduleSlot,
  submitESign,
  submitMockTest,
  submitReview,
  updateNotificationPrefs,
  uploadUserDocument,
} from '../lib/api.js';

function fmtInr(val) {
  return `₹${Number(val || 0).toLocaleString('en-IN')}`;
}

function shortDate(d) {
  if (!d) return '—';
  return String(d).slice(0, 10);
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function initials(name = '') {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('') || 'U'
  );
}

export default function UserDashboard({
  authUser,
  activeTab,
  gatewayOnline,
  onSelectTab,
  onUpdateUser,
  onGoHome,
  onLogout,
  onNotify,
}) {
  const role = authUser.role; // 'SELF' | 'PARENT' | 'CHILD'
  const isChild = role === 'CHILD';
  const isParent = role === 'PARENT';
  const isSelf = role === 'SELF';

  const tabs = useMemo(() => {
    const base = [
      ...(isParent
        ? [
            { id: 'progress', label: 'Child Analytics', icon: TrendingUp },
            { id: 'schedule', label: 'Child Schedule', icon: Calendar },
          ]
        : [
            { id: 'schedule', label: 'My Schedule', icon: Calendar },
            { id: 'instructors', label: 'Instructors', icon: Users },
            { id: 'progress', label: 'Skill Progress', icon: TrendingUp },
          ]),
      ...(isParent ? [{ id: 'instructors', label: 'Instructors', icon: Users }] : []),
      { id: 'courses', label: 'Course Plan', icon: BookOpen },
      { id: 'mockTest', label: 'LL Mock Test', icon: Award },
      { id: 'rto', label: isParent ? 'RTO Status' : 'RTO Dates', icon: ShieldCheck },
      { id: 'documents', label: 'Documents', icon: FileCheck2 },
      // STRICTLY NO billing or payments tab for CHILD
      ...(!isChild ? [{ id: 'billing', label: 'Billing & Pay', icon: IndianRupee }] : []),
      { id: 'inbox', label: 'Inbox', icon: Bell },
      { id: 'account', label: 'Account', icon: UserCog },
    ];
    return base;
  }, [isParent, isChild]);

  const tab = tabs.some((t) => t.id === activeTab) ? activeTab : tabs[0].id;
  const currentTab = tabs.find((t) => t.id === tab);

  const [loading, setLoading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [banner, setBanner] = useState(null);

  // Linked accounts (Parent chooses child; Child sees parent)
  const [linkedChildren, setLinkedChildren] = useState([]);
  const [linkedParents, setLinkedParents] = useState([]);
  const [activeLearnerId, setActiveLearnerId] = useState(
    isParent ? authUser.linkedLearnerId || '' : authUser.linkedLearnerId || authUser.id
  );
  const activeLearnerName = useMemo(() => {
    if (isParent) {
      const found = linkedChildren.find((c) => c.id === activeLearnerId);
      return found?.fullName || found?.full_name || 'Child';
    }
    return authUser.name;
  }, [isParent, linkedChildren, activeLearnerId, authUser.name]);

  // Schedule & Booking
  const [enrollments, setEnrollments] = useState([]);
  const [slots, setSlots] = useState([]);
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [reschedForm, setReschedForm] = useState({ date: todayStr(), time: '07:00', reason: '' });

  // Course enroll / extra lesson booking
  const [availForm, setAvailForm] = useState({
    courseType: 'CAR_LEARNER',
    vehicleType: 'CAR',
    startDate: todayStr(),
    time: '07:00',
    days: 20,
    preferFemale: false,
    pickupRequired: false,
    pickupAddress: '',
  });
  const [availResult, setAvailResult] = useState(null);
  const [extraForm, setExtraForm] = useState({
    vehicleType: 'CAR',
    slotType: 'EXTRA',
    date: todayStr(),
    time: '09:00',
    pickupRequired: false,
  });
  const [extraOptions, setExtraOptions] = useState(null);

  // Instructors, Progress, Mock Tests, RTO, Docs
  const [instructors, setInstructors] = useState([]);
  const [progress, setProgress] = useState(null);
  const [quizQuestions, setQuizQuestions] = useState([]);
  const [quizAnswers, setQuizAnswers] = useState({});
  const [quizResult, setQuizResult] = useState(null);
  const [mockHistory, setMockHistory] = useState({ readiness: null, attempts: [] });
  const [rtoApps, setRtoApps] = useState([]);
  const [myReviews, setMyReviews] = useState([]);
  const [reviewForm, setReviewForm] = useState({ rating: 5, comment: '' });
  const [reviewBusy, setReviewBusy] = useState(false);
  const [showRetestNote, setShowRetestNote] = useState(false);
  const [docs, setDocs] = useState([]);
  const [eSignName, setESignName] = useState(authUser.name || '');
  const [eSignConsent, setESignConsent] = useState(false);
  const [uploadDocType, setUploadDocType] = useState('LEARNERS_LICENCE');
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  // Billing (SELF & PARENT only)
  const [packages, setPackages] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [billingSummary, setBillingSummary] = useState(null);
  const [payingInv, setPayingInv] = useState(null);
  const [payForm, setPayForm] = useState({ amountInr: '', method: 'UPI', reference: '' });
  const [courseCheckout, setCourseCheckout] = useState(null);
  const [initiatingEnroll, setInitiatingEnroll] = useState(false);

  // Inbox, Preferences & Password
  const [inbox, setInbox] = useState([]);
  const [prefs, setPrefs] = useState({
    smsOptIn: true,
    emailOptIn: true,
    whatsappOptIn: true,
    inAppOptIn: true,
  });
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [addChildForm, setAddChildForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    relationship: 'PARENT',
    password: '',
  });
  const [addingChild, setAddingChild] = useState(false);
  const [createdChildCreds, setCreatedChildCreds] = useState(null);

  // Load linked children/parents once
  useEffect(() => {
    if (isParent) {
      getMyChildren()
        .then((res) => {
          const list = res?.children || [];
          setLinkedChildren(list);
          if (list.length && !activeLearnerId) {
            setActiveLearnerId(list[0].id);
          }
        })
        .catch(() => {});
    } else if (isChild) {
      getMyParents()
        .then((res) => setLinkedParents(res?.parents || []))
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isParent, isChild]);

  const loadData = useCallback(async (preserveBanner = false) => {
    setLoading(true);
    if (!preserveBanner) setBanner(null);
    try {
      const targetLearner = activeLearnerId || authUser.id;
      if (tab === 'schedule') {
        const [eRes, sRes] = await Promise.all([
          listEnrollments().catch(() => ({ data: [] })),
          listSlots(isParent && targetLearner ? { learnerId: targetLearner } : {}).catch(() => ({ data: [] })),
        ]);
        const allEnrs = eRes?.data || [];
        setEnrollments(isParent && targetLearner ? allEnrs.filter((enr) => enr.learner_id === targetLearner) : allEnrs);
        setSlots(sRes?.data || []);
      } else if (tab === 'instructors') {
        const res = await listInstructorProfiles();
        setInstructors(res?.data || []);
      } else if (tab === 'progress') {
        const res = await getLearnerProgress(targetLearner);
        setProgress(res?.data || null);
      } else if (tab === 'mockTest') {
        const [qRes, hRes] = await Promise.all([
          getMockTestQuestions(5).catch(() => ({ data: [] })),
          getLearnerMockTests(targetLearner).catch(() => ({ data: { readiness: null, attempts: [] } })),
        ]);
        setQuizQuestions(qRes?.data || []);
        setQuizAnswers({});
        setMockHistory(hRes?.data || { readiness: null, attempts: [] });
      } else if (tab === 'rto') {
        const [rRes, rvRes] = await Promise.all([
          listRtoApplications(),
          getMyReviews(targetLearner).catch(() => ({ data: [] })),
        ]);
        setRtoApps(rRes?.data || []);
        setMyReviews(rvRes?.data || []);
      } else if (tab === 'documents') {
        const [authDocsRes, onbDocsRes] = await Promise.all([
          fetchUserDocuments(targetLearner).catch(() => ({ documents: [] })),
          listLearnerDocuments(targetLearner).catch(() => ({ data: [] })),
        ]);
        const authDocs = (authDocsRes?.documents || []).map((d) => ({
          ...d,
          _source: 'SIGNUP',
        }));
        const onbDocs = (onbDocsRes?.data || []).map((d) => ({
          ...d,
          _source: 'ONBOARDING',
        }));
        setDocs([...authDocs, ...onbDocs]);
      } else if (tab === 'billing' && !isChild) {
        const [pkgRes, invRes, sumRes] = await Promise.all([
          listBillingPackages(false).catch(() => ({ packages: [] })),
          getLearnerInvoices(targetLearner).catch(() => ({ invoices: [] })),
          getLearnerBillingSummary(targetLearner).catch(() => null),
        ]);
        setPackages(pkgRes?.packages || []);
        setInvoices(invRes?.invoices || []);
        setBillingSummary(sumRes || null);
      } else if (tab === 'inbox') {
        const [inRes, prRes, rRes, rvRes] = await Promise.all([
          getMyInbox().catch(() => ({ data: [] })),
          getNotificationPrefs(authUser.id).catch(() => ({ data: null })),
          listRtoApplications().catch(() => ({ data: [] })),
          getMyReviews(targetLearner).catch(() => ({ data: [] })),
        ]);
        const inboxItems = Array.isArray(inRes?.data?.items)
          ? inRes.data.items
          : Array.isArray(inRes?.data)
            ? inRes.data
            : [];
        setInbox(inboxItems);
        setRtoApps(rRes?.data || []);
        setMyReviews(rvRes?.data || []);
        const p = prRes?.data;
        if (p) {
          setPrefs({
            smsOptIn: p.sms_opt_in ?? true,
            emailOptIn: p.email_opt_in ?? true,
            whatsappOptIn: p.whatsapp_opt_in ?? true,
            inAppOptIn: p.in_app_opt_in ?? true,
          });
        }
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to load data.' });
    } finally {
      setLoading(false);
    }
  }, [tab, activeLearnerId, authUser.id, isChild]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // --- Handlers ---
  const handleCheckAvailability = async (e) => {
    e.preventDefault();
    setBanner(null);
    setAvailResult(null);
    try {
      const res = await checkAvailability({
        vehicleType: availForm.vehicleType,
        time: availForm.time,
        startDate: availForm.startDate,
        days: availForm.days,
        preferFemale: availForm.preferFemale ? 'true' : undefined,
        pickupRequired: availForm.pickupRequired ? 'true' : undefined,
      });
      setAvailResult(res?.data || null);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleEnrollConstant = async (instructorId, vehicleId) => {
    if (isChild) return;
    setBanner(null);
    setInitiatingEnroll(true);
    let createdHold = null;
    try {
      const targetLearnerId = activeLearnerId || authUser.id;
      // 1. BookMyShow-style atomic slot hold (prevents another user locking the same pair during checkout)
      const holdRes = await createSlotHold({
        learnerId: targetLearnerId,
        courseType: availForm.courseType,
        vehicleType: availForm.vehicleType,
        instructorId,
        vehicleId,
        startDate: availForm.startDate,
        startTime: availForm.time,
        days: Number(availForm.days),
      });
      createdHold = holdRes?.data?.hold || null;

      // 2. Initiate GST checkout invoice
      const res = await createLearnerCheckout(targetLearnerId, {
        courseType: availForm.courseType,
      });
      if (!res?.invoice) {
        throw new Error('Could not initialize payment invoice.');
      }
      setCourseCheckout({
        instructorId,
        vehicleId,
        courseType: availForm.courseType,
        courseTitle: res.package?.name || availForm.courseType.replace(/_/g, ' '),
        invoice: res.invoice,
        hold: createdHold,
      });
    } catch (err) {
      // Never leave a stranded hold if invoice creation fails
      if (createdHold?.id) {
        releaseSlotHold(createdHold.id).catch(() => {});
      }
      setBanner({ type: 'error', text: err.message });
    } finally {
      setInitiatingEnroll(false);
    }
  };

  const handleCloseCourseCheckout = async () => {
    const holdId = courseCheckout?.hold?.id;
    setCourseCheckout(null);
    if (holdId) {
      try {
        await releaseSlotHold(holdId);
        setBanner({ type: 'ok', text: 'Reservation cancelled — instructor & vehicle released for other learners.' });
      } catch {
        // Already expired/released
      }
    }
  };

  const handleCourseCheckoutPaid = async (paidInvoice) => {
    if (!courseCheckout) return;
    const { instructorId, vehicleId, courseType, hold } = courseCheckout;
    await enrollCourse({
      learnerId: activeLearnerId || authUser.id,
      learnerName: activeLearnerName,
      courseType,
      vehicleType: availForm.vehicleType,
      instructorId,
      vehicleId,
      startDate: availForm.startDate,
      startTime: availForm.time,
      days: Number(availForm.days),
      pickupRequired: Boolean(availForm.pickupRequired),
      pickupAddress: availForm.pickupRequired ? availForm.pickupAddress.trim() : null,
      preferFemaleInstructor: Boolean(availForm.preferFemale),
      paymentInvoiceId: paidInvoice.id,
      ...(hold?.id ? { holdId: hold.id } : {}),
    });
    setCourseCheckout(null);
    setAvailResult(null);
    setBanner({
      type: 'ok',
      text: `Payment complete! Constant instructor ${instructorId} and vehicle ${vehicleId} locked for ${availForm.days} days.`,
    });
    loadData(true);
  };

  const handleCheckExtra = async (e) => {
    e.preventDefault();
    setBanner(null);
    setExtraOptions(null);
    try {
      const res = await checkExtraAvailable({
        date: extraForm.date,
        time: extraForm.time,
        vehicleType: extraForm.vehicleType,
        slotType: extraForm.slotType,
        learnerId: activeLearnerId || authUser.id,
        pickupRequired: extraForm.pickupRequired ? 'true' : undefined,
      });
      setExtraOptions(res?.data || null);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleBookExtra = async (opt) => {
    setBanner(null);
    try {
      await bookExtraLesson({
        learnerId: activeLearnerId || authUser.id,
        learnerName: activeLearnerName,
        instructorId: opt.instructorId || opt.instructor_id,
        vehicleId: opt.vehicleId || opt.vehicle_id,
        vehicleType: extraForm.vehicleType,
        slotType: extraForm.slotType,
        date: extraForm.date,
        time: extraForm.time,
        pickupRequired: Boolean(extraForm.pickupRequired),
      });
      setBanner({ type: 'ok', text: `${extraForm.slotType} lesson booked for ${extraForm.date} ${extraForm.time}.` });
      setExtraOptions(null);
      loadData(true);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleCancelSlot = async (slotId) => {
    setBanner(null);
    try {
      const res = await cancelSlot(slotId, 'Cancelled via user console');
      const status = res?.data?.slot?.status || res?.data?.status || 'CANCELLED';
      setBanner({
        type: status === 'LATE_CANCEL' ? 'warn' : 'ok',
        text:
          status === 'LATE_CANCEL'
            ? 'Cancelled <3 hours before start — marked LATE_CANCEL (1 lesson deducted).'
            : 'Cancelled ≥3 hours ahead — slot freed with no quota deduction.',
      });
      loadData(true);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleReschedule = async (e) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    setBanner(null);
    try {
      await rescheduleSlot(rescheduleTarget.id, {
        date: reschedForm.date,
        time: reschedForm.time,
        reason: reschedForm.reason || 'Rescheduled via user console',
      });
      setBanner({ type: 'ok', text: `Slot moved to ${reschedForm.date} ${reschedForm.time}.` });
      setRescheduleTarget(null);
      loadData(true);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleSubmitQuiz = async () => {
    if (!quizQuestions.length) return;
    setBanner(null);
    try {
      const answers = quizQuestions.map((q) => ({
        questionId: q.id,
        selectedIndex: quizAnswers[q.id] ?? 0,
      }));
      const res = await submitMockTest({
        learnerId: activeLearnerId || authUser.id,
        learnerName: activeLearnerName,
        answers,
      });
      setQuizResult(res?.data || null);
      const hRes = await getLearnerMockTests(activeLearnerId || authUser.id).catch(() => null);
      if (hRes?.data) setMockHistory(hRes.data);
      onNotify?.('Mock test graded.');
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleESign = async (e) => {
    e.preventDefault();
    if (!eSignConsent) {
      setBanner({ type: 'error', text: 'Please accept the enrollment consent checkbox.' });
      return;
    }
    setBanner(null);
    try {
      const fakeSigData = `data:text/plain;base64,${btoa(`SIGNED:${eSignName.trim()}:${new Date().toISOString()}`)}`;
      await submitESign({
        learnerId: activeLearnerId || authUser.id,
        signedByName: eSignName.trim(),
        signatureData: fakeSigData,
        consentAccepted: true,
      });
      setBanner({ type: 'ok', text: 'Enrollment form e-signed and saved to Document Vault.' });
      setESignConsent(false);
      loadData(true);
    } catch (err) {
      if (err.code === 'LEARNER_NOT_FOUND' || err.status === 404) {
        setBanner({
          type: 'error',
          text: 'Your enrollment profile has not been activated by Office Staff yet. Your uploaded signup documents are safely stored in the Document Vault — ask Office Staff to enroll you before signing the enrollment form.',
        });
      } else {
        setBanner({ type: 'error', text: err.message });
      }
    }
  };

  const handleUploadDoc = async (e) => {
    e.preventDefault();
    if (!uploadFile) {
      setBanner({ type: 'error', text: 'Please select a file (JPG, PNG, WEBP, or PDF).' });
      return;
    }
    setBanner(null);
    setUploadingDoc(true);
    try {
      const payload = await fileToDocumentPayload(uploadFile, uploadDocType);
      await uploadUserDocument(activeLearnerId || authUser.id, payload);
      setUploadFile(null);
      setBanner({ type: 'ok', text: `${uploadDocType.replace(/_/g, ' ')} uploaded and saved to Document Vault.` });
      await loadData(true);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleOnlinePay = async (e) => {
    e.preventDefault();
    if (!payingInv) return;
    setBanner(null);
    try {
      await payLearnerInvoice(activeLearnerId || authUser.id, {
        invoiceId: payingInv.id,
        method: payForm.method,
        amountInr: Number(payForm.amountInr),
        reference: payForm.reference.trim() || `${payForm.method}-${Date.now()}`,
      });
      setBanner({ type: 'ok', text: `Paid ${fmtInr(payForm.amountInr)} via ${payForm.method}.` });
      setPayingInv(null);
      setPayForm({ amountInr: '', method: 'UPI', reference: '' });
      loadData(true);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleMarkRead = async (id) => {
    try {
      await markNotificationRead(id);
      loadData(true);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleAddChild = async (e) => {
    e.preventDefault();
    setBanner(null);
    setAddingChild(true);
    try {
      const res = await addChildAccount({
        relationship: addChildForm.relationship,
        child: {
          fullName: addChildForm.fullName.trim(),
          phone: addChildForm.phone.trim(),
          email: addChildForm.email.trim() || undefined,
          password: addChildForm.password,
        },
      });
      const newChild = res?.child;
      if (newChild) {
        setCreatedChildCreds({
          fullName: newChild.fullName,
          loginId: newChild.loginId,
          phone: newChild.phone,
          email: newChild.email,
          password: addChildForm.password,
        });
        const listRes = await getMyChildren().catch(() => ({ children: [] }));
        const list = listRes?.children || [];
        setLinkedChildren(list);
        setActiveLearnerId(newChild.id);
        if (res?.parentAuth?.user) {
          onUpdateUser?.(res.parentAuth.user);
        }
      }
      setAddChildForm({ fullName: '', phone: '', email: '', relationship: 'PARENT', password: '' });
      setBanner({ type: 'ok', text: `Child account created (${newChild?.loginId}). Share the Login ID & password so they can sign in!` });
      onNotify?.('New child added and linked to your parent account.');
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setAddingChild(false);
    }
  };

  const handleSavePrefs = async (e) => {
    e.preventDefault();
    setBanner(null);
    try {
      await updateNotificationPrefs(authUser.id, prefs);
      setBanner({ type: 'ok', text: 'Notification preferences saved.' });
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
      setBanner({ type: 'error', text: 'Passwords do not match.' });
      return;
    }
    setBanner(null);
    try {
      await changePassword(pwForm.currentPassword, pwForm.newPassword);
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      onUpdateUser?.({ mustChangePassword: false });
      setBanner({ type: 'ok', text: 'Password updated successfully.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleSubmitReview = async (e, app) => {
    e.preventDefault();
    setReviewBusy(true);
    setBanner(null);
    try {
      await submitReview({
        learnerId: activeLearnerId || authUser.id,
        applicationId: app.id,
        rating: Number(reviewForm.rating),
        comment: reviewForm.comment.trim(),
      });
      setBanner({ type: 'ok', text: 'Thank you for rating FirstGear! Your verified review is now live.' });
      setReviewForm({ rating: 5, comment: '' });
      const rvRes = await getMyReviews(activeLearnerId || authUser.id).catch(() => ({ data: [] }));
      setMyReviews(rvRes?.data || []);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setReviewBusy(false);
    }
  };

  const handleGoBookExtra = () => {
    setExtraForm((p) => ({ ...p, slotType: 'EXTRA' }));
    onSelectTab('schedule');
    setTimeout(() => {
      document.getElementById('fg-extra-lesson-panel')?.scrollIntoView({ behavior: 'smooth' });
    }, 120);
  };

  const handleGoNextCourse = (courseCode) => {
    const isScooter = courseCode === 'TWO_WHEELER';
    setAvailForm((p) => ({
      ...p,
      courseType: courseCode,
      vehicleType: isScooter ? 'SCOOTER' : 'CAR',
      days: isScooter ? 10 : courseCode === 'REFRESHER' ? 1 : 20,
    }));
    onSelectTab('schedule');
    setTimeout(() => {
      document.getElementById('fg-constant-enroll-panel')?.scrollIntoView({ behavior: 'smooth' });
    }, 120);
  };

  const unreadCount = inbox.filter((n) => !n.read_at).length;
  const latestRto = useMemo(() => {
    if (!rtoApps.length) return null;
    const match = rtoApps.find((a) => a.learner_id === activeLearnerId);
    return match || rtoApps[0];
  }, [rtoApps, activeLearnerId]);
  const passedReviewSubmitted = useMemo(() => {
    if (!latestRto) return false;
    return myReviews.some((rv) => rv.course_type === latestRto.course_type);
  }, [myReviews, latestRto]);

  const renderPostTestCards = () => {
    if (!latestRto) return null;
    const isFailed = latestRto.stage === 'TEST_FAILED';
    const isPassed = ['TEST_PASSED', 'DL_ISSUED'].includes(latestRto.stage) || latestRto.test_result === 'PASS';
    if (!isFailed && !isPassed) return null;

    if (isFailed) {
      return (
        <div
          className="fg-ops-panel"
          style={{ borderColor: '#f59e0b', background: '#fff7ed', marginBottom: 16 }}
        >
          <div className="fg-ops-panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#9a3412' }}>
              <AlertTriangle size={16} />
              <strong>
                Driving test not cleared? Book an extra practice lesson (₹450) and reschedule your RTO retest.
              </strong>
            </div>
            {isChild ? (
              <div className="fg-ops-panel-meta" style={{ color: '#9a3412' }}>
                Ask your parent or the FirstGear office team to book extra practice lessons (₹450) and schedule your new RTO retest date.
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button type="button" className="fg-ops-btn is-primary" onClick={handleGoBookExtra}>
                  Book Extra Lesson (₹450)
                </button>
                <button
                  type="button"
                  className="fg-ops-btn"
                  onClick={() => {
                    setShowRetestNote((v) => !v);
                    if (tab !== 'rto') onSelectTab('rto');
                  }}
                >
                  Reschedule Retest
                </button>
              </div>
            )}
            {showRetestNote && !isChild && (
              <div className="fg-ops-alert" style={{ background: '#ffffff' }}>
                <span>
                  Retest scheduling: Contact FirstGear Pune office (6 AM–8 PM, +91 98000 00001) or reply in office CRM to confirm your next available RTO track date with your practised vehicle ({latestRto.practiced_vehicle_id || 'same car'}).
                </span>
              </div>
            )}
          </div>
        </div>
      );
    }

    const isTwoWheeler = latestRto.course_type === 'TWO_WHEELER';
    const nextCourses = isTwoWheeler
      ? [
          { code: 'CAR_LEARNER', label: 'Car Learner (₹7,500)', desc: '20 dual-control car lessons + home pick-up + 4 simulator sessions.' },
          { code: 'CAR_PLUS_LICENCE', label: 'Car + Licence (₹10,500)', desc: 'Full car course plus RTO test booking & school car on test day.' },
        ]
      : [
          { code: 'REFRESHER', label: 'Refresher (₹700 / lesson)', desc: '1-hour confidence sessions for highways, ghats, or heavy city traffic.' },
        ];

    return (
      <div className="fg-ops-2col" style={{ marginBottom: 16 }}>
        <div className="fg-ops-panel" style={{ borderColor: '#10b981' }}>
          <div className="fg-ops-panel-head" style={{ background: '#ecfdf5', borderBottomColor: '#a7f3d0' }}>
            <h2 className="fg-ops-panel-title" style={{ color: '#065f46' }}>
              Congratulations! Rate Your FirstGear Experience
            </h2>
          </div>
          <div className="fg-ops-panel-body">
            {passedReviewSubmitted ? (
              <div className="fg-ops-alert is-ok">
                <span>Thank you for your verified review! It now powers the FirstGear rating on our homepage.</span>
              </div>
            ) : (
              <form className="fg-ops-form-stack" onSubmit={(e) => handleSubmitReview(e, latestRto)}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setReviewForm((p) => ({ ...p, rating: n }))}
                      aria-label={`Rate ${n} stars`}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 2,
                        cursor: 'pointer',
                      }}
                    >
                      <Star
                        size={22}
                        fill={n <= reviewForm.rating ? '#ea580c' : 'transparent'}
                        stroke="#ea580c"
                      />
                    </button>
                  ))}
                  <span className="fg-ops-panel-meta" style={{ marginLeft: 6 }}>
                    {reviewForm.rating} / 5
                  </span>
                </div>
                <div className="fg-ops-field">
                  <label>Comment (optional)</label>
                  <input
                    className="fg-ops-input"
                    placeholder="Share how your instructor and lessons helped you pass..."
                    value={reviewForm.comment}
                    onChange={(e) => setReviewForm((p) => ({ ...p, comment: e.target.value }))}
                  />
                </div>
                <div>
                  <button type="submit" className="fg-ops-btn is-primary" disabled={reviewBusy}>
                    {reviewBusy ? 'Submitting...' : 'Submit Verified Review'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        <div className="fg-ops-panel">
          <div className="fg-ops-panel-head">
            <h2 className="fg-ops-panel-title">Recommended Next Step</h2>
            <span className="fg-ops-tag is-ok">Passed {latestRto.course_type}</span>
          </div>
          <div className="fg-ops-panel-body fg-ops-form-stack">
            {nextCourses.map((nc) => (
              <div
                key={nc.code}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  paddingBottom: 10,
                  borderBottom: '1px solid #f3f4f6',
                }}
              >
                <div>
                  <strong>{nc.label}</strong>
                  <div className="fg-ops-panel-meta">{nc.desc}</div>
                </div>
                {!isChild && (
                  <button
                    type="button"
                    className="fg-ops-btn is-dark is-sm"
                    onClick={() => handleGoNextCourse(nc.code)}
                  >
                    Enroll
                  </button>
                )}
              </div>
            ))}
            {isChild && (
              <div className="fg-ops-panel-meta">
                Interested in the next course? Ask your parent to enroll you from their portal.
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };
  const activeEnrollment = enrollments.find((e) => e.status === 'ACTIVE') || enrollments[0];
  const totalLessonsRemaining = enrollments.reduce((s, e) => s + Number(e.remaining_lessons || 0), 0);
  const availPairs = useMemo(() => {
    if (availResult?.freeInstructors?.length && availResult?.freeVehicles?.length) {
      return availResult.freeInstructors.map((inst, idx) => ({
        instructor: inst,
        vehicle: availResult.freeVehicles[idx % availResult.freeVehicles.length],
      }));
    }
    return availResult?.suggestedPairs || availResult?.availablePairs || availResult?.options || [];
  }, [availResult]);

  const extraPairs = useMemo(() => {
    if (extraOptions?.freeInstructors?.length && extraOptions?.freeVehicles?.length) {
      return extraOptions.freeInstructors.map((inst, idx) => ({
        instructor_id: inst.instructor_id,
        instructor_name: inst.instructor_name,
        vehicle_id: extraOptions.freeVehicles[idx % extraOptions.freeVehicles.length].vehicle_id,
      }));
    }
    return extraOptions?.availableInstructors || extraOptions?.options || [];
  }, [extraOptions]);

  return (
    <div className="fg-ops">
      {/* Sidebar */}
      <aside className={`fg-ops-sb ${menuOpen ? 'is-open' : ''}`}>
        <div className="fg-ops-brand">
          <span className="fg-ops-mark">FG</span>
          <span className="fg-ops-wordmark">FIRSTGEAR</span>
          <span className="fg-ops-env">{isParent ? 'Parent' : isChild ? 'Child' : 'Learner'}</span>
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

        <nav className="fg-ops-nav" aria-label="User navigation">
          <div className="fg-ops-nav-label">Menu</div>
          {tabs.map((t) => {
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
                {t.id === 'inbox' && unreadCount > 0 && (
                  <span style={{ marginLeft: 'auto', fontSize: 10.5, fontWeight: 700, padding: '1px 6px', borderRadius: 4, background: '#ea580c', color: '#fff' }}>
                    {unreadCount}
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
            <span className="fg-ops-crumb-root">
              {isParent ? 'Parent Portal' : isChild ? 'Learner (Child)' : 'FirstGear Learner'}
            </span>
            <span className="fg-ops-crumb-sep">/</span>
            <h1 className="fg-ops-crumb-cur">{currentTab?.label}</h1>
          </div>
          <div className="fg-ops-top-right">
            {isParent && linkedChildren.length > 0 && (
              <select
                className="fg-ops-select"
                style={{ width: 170, height: 30 }}
                value={activeLearnerId}
                onChange={(e) => setActiveLearnerId(e.target.value)}
              >
                {linkedChildren.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    Child: {ch.fullName || ch.full_name}
                  </option>
                ))}
              </select>
            )}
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

          {/* ================= 1. SCHEDULE, ENROLL & EXTRA LESSONS ================= */}
          {tab === 'schedule' && (
            <>
              <section className="fg-ops-strip">
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Remaining Lessons</span>
                  <span className="fg-ops-cell-val is-accent">{totalLessonsRemaining}</span>
                  <span className="fg-ops-cell-sub">
                    {activeEnrollment ? `${activeEnrollment.course_type} course` : 'No active course yet'}
                  </span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Scheduled Slots</span>
                  <span className="fg-ops-cell-val">{slots.filter((s) => s.status === 'SCHEDULED').length}</span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Completed</span>
                  <span className="fg-ops-cell-val">{slots.filter((s) => s.status === 'COMPLETED').length}</span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Cancel Rule</span>
                  <span className="fg-ops-cell-val is-sm">≥ 3h Free</span>
                  <span className="fg-ops-cell-sub">&lt;3h counts as 1 lesson</span>
                </div>
              </section>

              {rescheduleTarget && (
                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">Reschedule Slot — {shortDate(rescheduleTarget.slot_date)} {String(rescheduleTarget.start_time || '').slice(0, 5)}</h2>
                    <button type="button" className="fg-ops-btn is-sm" onClick={() => setRescheduleTarget(null)}><X size={12} /> Cancel</button>
                  </div>
                  <div className="fg-ops-panel-body">
                    <form className="fg-ops-form-grid" onSubmit={handleReschedule}>
                      <div className="fg-ops-field"><label>New Date</label><input type="date" className="fg-ops-input" value={reschedForm.date} onChange={(e) => setReschedForm({ ...reschedForm, date: e.target.value })} required /></div>
                      <div className="fg-ops-field"><label>New Time (24h)</label><input className="fg-ops-input" placeholder="08:00" value={reschedForm.time} onChange={(e) => setReschedForm({ ...reschedForm, time: e.target.value })} required /></div>
                      <div className="fg-ops-field"><label>Reason</label><input className="fg-ops-input" value={reschedForm.reason} onChange={(e) => setReschedForm({ ...reschedForm, reason: e.target.value })} /></div>
                      <button type="submit" className="fg-ops-btn is-primary">Confirm Move</button>
                    </form>
                  </div>
                </div>
              )}

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">{isParent ? `${activeLearnerName}'s Lesson Timetable` : 'My Lesson Timetable'}</h2>
                  <span className="fg-ops-panel-meta">{slots.length} slots</span>
                </div>
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead>
                      <tr><th>Date / Time</th><th>Instructor</th><th>Vehicle</th><th>Type</th><th>Status</th><th className="is-r">Action</th></tr>
                    </thead>
                    <tbody>
                      {slots.length === 0 ? (
                        <tr><td colSpan={6} className="fg-ops-empty-row"><EmptyState title="No lessons booked yet." hint="Start a course below to lock a constant instructor and fill your timetable." /></td></tr>
                      ) : (
                        slots.map((s) => (
                          <tr key={s.id}>
                            <td className="fg-ops-num">
                              <strong>{shortDate(s.slot_date)}</strong> {String(s.start_time || '').slice(0, 5)}–{String(s.end_time || '').slice(0, 5)}
                            </td>
                            <td>{s.instructor_name || s.instructor_id}</td>
                            <td className="fg-ops-mono">{s.vehicle_id}</td>
                            <td><span className="fg-ops-tag">{s.slot_type}</span></td>
                            <td>
                              <span className={`fg-ops-tag ${s.status === 'COMPLETED' ? 'is-ok' : s.status === 'LATE_CANCEL' || s.status === 'NEEDS_SUBSTITUTE' ? 'is-bad' : 'is-warn'}`}>
                                {s.status}
                              </span>
                            </td>
                            <td className="is-r">
                              {!isChild && s.status === 'SCHEDULED' && (
                                <div className="fg-ops-toolbar-group" style={{ justifyContent: 'flex-end' }}>
                                  <button type="button" className="fg-ops-btn is-sm" onClick={() => setRescheduleTarget(s)}>Move</button>
                                  <button type="button" className="fg-ops-btn is-danger" onClick={() => handleCancelSlot(s.id)}>Cancel</button>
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

              {!isChild && (
                <div id="fg-constant-enroll-panel" className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">Start Course (Constant Instructor for 20–30 Days)</h2>
                    <span className="fg-ops-panel-meta">06:00–20:00 daily</span>
                  </div>
                  <div className="fg-ops-panel-body">
                    {isParent && (
                      <div className="fg-ops-alert" style={{ marginBottom: 12 }}>
                        <span>
                          <strong>Booking for: {activeLearnerName}</strong> — locking one constant instructor &amp; vehicle for all 20–30 days.
                        </span>
                      </div>
                    )}
                    <form className="fg-ops-form-stack" onSubmit={handleCheckAvailability}>
                      <div className="fg-ops-form-grid">
                        <div className="fg-ops-field">
                          <label>Course</label>
                          <select className="fg-ops-select" value={availForm.courseType} onChange={(e) => setAvailForm({ ...availForm, courseType: e.target.value, vehicleType: e.target.value === 'TWO_WHEELER' ? 'SCOOTER' : 'CAR', days: e.target.value === 'TWO_WHEELER' ? 10 : e.target.value === 'REFRESHER' ? 1 : 20 })}>
                            <option value="CAR_LEARNER">Car Learner (20 × 45m)</option>
                            <option value="CAR_PLUS_LICENCE">Car + Licence (20 × 45m)</option>
                            <option value="TWO_WHEELER">Two-Wheeler (10 × 30m)</option>
                            <option value="REFRESHER">Refresher (1 × 60m)</option>
                          </select>
                        </div>
                        <div className="fg-ops-field"><label>Start Date</label><input type="date" className="fg-ops-input" value={availForm.startDate} onChange={(e) => setAvailForm({ ...availForm, startDate: e.target.value })} required /></div>
                        <div className="fg-ops-field"><label>Time (HH:MM)</label><input className="fg-ops-input" value={availForm.time} onChange={(e) => setAvailForm({ ...availForm, time: e.target.value })} required /></div>
                        <button type="submit" className="fg-ops-btn is-primary">Check Free Pairs</button>
                      </div>
                      <div style={{ display: 'flex', gap: 16, fontSize: 12.5 }}>
                        <label><input type="checkbox" checked={availForm.preferFemale} onChange={(e) => setAvailForm({ ...availForm, preferFemale: e.target.checked })} /> Woman instructor</label>
                        <label><input type="checkbox" checked={availForm.pickupRequired} onChange={(e) => setAvailForm({ ...availForm, pickupRequired: e.target.checked })} /> Home pick-up</label>
                      </div>
                    </form>
                    {availResult && (
                      <div style={{ marginTop: 12 }}>
                        {availResult.heldCount > 0 && (
                          <div className="fg-ops-notice-orange" style={{ marginBottom: 10 }}>
                            {availResult.heldCount} instructor/vehicle slot{availResult.heldCount > 1 ? 's are' : ' is'} temporarily held by another learner in checkout. Unpaid holds expire automatically after 10 minutes.
                          </div>
                        )}
                        {availPairs.length === 0 ? (
                          <div className="fg-ops-notice-orange">No instructor and vehicle pair is free for all {availForm.days} days at {availForm.time}. Try another start date or time slot.</div>
                        ) : (
                          <div className="fg-ops-table-wrap">
                            <table className="fg-ops-table">
                              <thead><tr><th>Instructor</th><th>Vehicle</th><th className="is-r">Action</th></tr></thead>
                              <tbody>
                                {availPairs.map((pair, i) => (
                                  <tr key={i}>
                                    <td><strong>{pair.instructorName || pair.instructor?.instructor_name || pair.instructorId}</strong></td>
                                    <td className="fg-ops-mono">{pair.vehicleId || pair.vehicle?.vehicle_id}</td>
                                    <td className="is-r">
                                      <button
                                        type="button"
                                        className="fg-ops-btn is-primary is-sm"
                                        disabled={initiatingEnroll}
                                        onClick={() => handleEnrollConstant(pair.instructorId || pair.instructor?.instructor_id, pair.vehicleId || pair.vehicle?.vehicle_id)}
                                      >
                                        {initiatingEnroll ? 'Preparing…' : 'Pay & Lock Course'}
                                      </button>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {!isChild && (
                <div id="fg-extra-lesson-panel" className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">Book Extra / Trial / Refresher Lesson</h2>
                    <span className="fg-ops-panel-meta">Extra lesson: ₹450 · Refresher: ₹700</span>
                  </div>
                  <div className="fg-ops-panel-body">
                    <form className="fg-ops-form-grid" onSubmit={handleCheckExtra}>
                      <div className="fg-ops-field">
                        <label>Type</label>
                        <select className="fg-ops-select" value={extraForm.slotType} onChange={(e) => setExtraForm({ ...extraForm, slotType: e.target.value })}>
                          <option value="EXTRA">Extra Lesson (₹450)</option>
                          <option value="TRIAL">Trial Lesson</option>
                          <option value="REFRESHER">Refresher (₹700)</option>
                        </select>
                      </div>
                      <div className="fg-ops-field">
                        <label>Vehicle</label>
                        <select className="fg-ops-select" value={extraForm.vehicleType} onChange={(e) => setExtraForm({ ...extraForm, vehicleType: e.target.value })}>
                          <option value="CAR">Car</option><option value="SCOOTER">Scooter</option>
                        </select>
                      </div>
                      <div className="fg-ops-field"><label>Date</label><input type="date" className="fg-ops-input" value={extraForm.date} onChange={(e) => setExtraForm({ ...extraForm, date: e.target.value })} required /></div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                        <div className="fg-ops-field" style={{ flex: 1 }}><label>Time</label><input className="fg-ops-input" value={extraForm.time} onChange={(e) => setExtraForm({ ...extraForm, time: e.target.value })} required /></div>
                        <button type="submit" className="fg-ops-btn is-dark">Find Open</button>
                      </div>
                    </form>
                    {extraOptions && (
                      <div style={{ marginTop: 12 }}>
                        {extraPairs.length === 0 ? (
                          <div className="fg-ops-panel-meta">No open instructors at that slot.</div>
                        ) : (
                          <table className="fg-ops-table">
                            <thead><tr><th>Instructor</th><th>Vehicle</th><th className="is-r">Action</th></tr></thead>
                            <tbody>
                              {extraPairs.map((opt, i) => (
                                <tr key={i}>
                                  <td>
                                    <strong>{opt.instructorName || opt.instructor_name}</strong>
                                    {opt.isPrimary && <span className="fg-ops-tag is-ok" style={{ marginLeft: 6 }}>Primary</span>}
                                  </td>
                                  <td className="fg-ops-mono">{opt.vehicleId || opt.vehicle_id}</td>
                                  <td className="is-r">
                                    <button type="button" className="fg-ops-btn is-primary is-sm" onClick={() => handleBookExtra(opt)}>Book</button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* ================= 2. INSTRUCTORS ================= */}
          {tab === 'courses' && (
            <CoursePlanView
              learnerId={activeLearnerId || authUser.id}
              learnerName={activeLearnerName}
              isChild={isChild}
              isParent={isParent}
              onBanner={setBanner}
              onNotify={onNotify}
            />
          )}

          {tab === 'instructors' && (
            <div className="fg-ops-panel">
              <div className="fg-ops-panel-head">
                <h2 className="fg-ops-panel-title">FirstGear Instructors</h2>
                <span className="fg-ops-panel-meta">{instructors.length} active</span>
              </div>
              <div className="fg-ops-table-wrap">
                <table className="fg-ops-table">
                  <thead><tr><th>Instructor</th><th>Gender</th><th>Specialization</th><th>Shift</th><th>Pick-Up</th></tr></thead>
                  <tbody>
                    {instructors.length === 0 ? (
                      <tr><td colSpan={5} className="fg-ops-empty-row"><EmptyState title="No instructors listed yet." hint="Once instructors complete their profiles, they will appear here." /></td></tr>
                    ) : (
                      instructors.map((i) => (
                        <tr key={i.instructor_id}>
                          <td><strong>{i.instructor_name}</strong></td>
                          <td>{i.gender}</td>
                          <td><span className="fg-ops-tag">{i.vehicle_specialization}</span></td>
                          <td className="fg-ops-num">{String(i.shift_start).slice(0, 5)}–{String(i.shift_end).slice(0, 5)}</td>
                          <td>{i.home_pickup_capable ? 'Yes' : 'No'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================= 3. SKILL PROGRESS ================= */}
          {tab === 'progress' && (
            <div className="fg-ops-panel">
              <div className="fg-ops-panel-head">
                <h2 className="fg-ops-panel-title">{isParent ? `${activeLearnerName}'s Driving Progress` : 'My Driving Progress'}</h2>
                <span className="fg-ops-panel-meta">
                  {progress?.totalLessonsLogged || 0} lessons logged · Avg {progress?.averageRating ?? '—'}/5
                </span>
              </div>
              {!progress || !(progress.skillSummary || []).length ? (
                <div className="fg-ops-panel-body fg-ops-panel-meta">
                  Instructor ratings after each lesson will appear here automatically.
                </div>
              ) : (
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead><tr><th>Skill</th><th style={{ width: '35%' }}>Mastery</th><th className="is-r">Rating</th><th>Status</th></tr></thead>
                    <tbody>
                      {progress.skillSummary.map((s) => (
                        <tr key={s.skill}>
                          <td><strong style={{ textTransform: 'capitalize' }}>{s.skill.replace(/_/g, ' ')}</strong></td>
                          <td>
                            <div className="fg-ops-bar-track">
                              <div className="fg-ops-bar-fill" style={{ width: `${(Number(s.latestRating || 0) / 5) * 100}%` }} />
                            </div>
                          </td>
                          <td className="is-r">{s.latestRating}/5</td>
                          <td>
                            <span className={`fg-ops-tag ${s.status === 'CONFIDENT' ? 'is-ok' : s.status === 'NEEDS_WORK' ? 'is-bad' : 'is-warn'}`}>
                              {s.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ================= 4. LL MOCK TEST & HISTORY ================= */}
          {tab === 'mockTest' && (
            <div className="fg-ops-2col">
              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Practice Mock Test</h2>
                  <button type="button" className="fg-ops-btn is-sm" onClick={() => loadData()}>New Quiz</button>
                </div>
                <div className="fg-ops-panel-body">
                  {quizQuestions.length === 0 ? (
                    <div className="fg-ops-panel-meta">No mock test questions loaded in PostgreSQL yet.</div>
                  ) : (
                    <div className="fg-ops-form-stack">
                      {quizQuestions.map((q, i) => (
                        <div key={q.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <strong>{i + 1}. {q.question_text}</strong>
                          {(q.options || []).map((opt, oi) => (
                            <button
                              key={opt}
                              type="button"
                              className={`fg-ops-btn ${quizAnswers[q.id] === oi ? 'is-dark' : ''}`}
                              style={{ justifyContent: 'flex-start', height: 'auto', padding: '7px 10px' }}
                              onClick={() => setQuizAnswers((p) => ({ ...p, [q.id]: oi }))}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      ))}
                      <button type="button" className="fg-ops-btn is-primary" onClick={handleSubmitQuiz}>Submit Answers</button>
                      {quizResult && (
                        <div className="fg-ops-alert is-ok">
                          Score: <strong>{quizResult.attempt.score_percent}%</strong> · Readiness: <strong>{quizResult.readiness.status}</strong>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Readiness &amp; Attempts</h2>
                  {mockHistory.readiness && (
                    <span className={`fg-ops-tag ${mockHistory.readiness.status === 'READY' ? 'is-ok' : 'is-warn'}`}>
                      {mockHistory.readiness.status}
                    </span>
                  )}
                </div>
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead><tr><th>Date</th><th className="is-r">Score</th><th>Result</th></tr></thead>
                    <tbody>
                      {(mockHistory.attempts || []).length === 0 ? (
                        <tr><td colSpan={3} className="fg-ops-empty-row"><EmptyState title="No past attempts yet." hint="Complete the road-signs quiz to check your LL exam readiness." /></td></tr>
                      ) : (
                        mockHistory.attempts.map((a) => (
                          <tr key={a.id}>
                            <td className="fg-ops-num">{shortDate(a.taken_at)}</td>
                            <td className="is-r">{a.score_percent}%</td>
                            <td><span className={`fg-ops-tag ${a.passed ? 'is-ok' : 'is-bad'}`}>{a.passed ? 'PASS' : 'RETRY'}</span></td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================= 5. RTO STATUS ================= */}
          {tab === 'rto' && (
            <>
              {renderPostTestCards()}
              <div className="fg-ops-panel">
              <div className="fg-ops-panel-head">
                <h2 className="fg-ops-panel-title">RTO Application Status</h2>
                <span className="fg-ops-panel-meta">30-day LL wait · 6-month expiry · test-day car</span>
              </div>
              <div className="fg-ops-table-wrap">
                <table className="fg-ops-table">
                  <thead><tr><th>Stage</th><th>LL Issued</th><th>Min Test (+30d)</th><th>LL Expiry (+6m)</th><th>Test Date / Car</th></tr></thead>
                  <tbody>
                    {rtoApps.length === 0 ? (
                      <tr><td colSpan={5} className="fg-ops-empty-row"><EmptyState title="No RTO application filed yet." hint="Office Staff will create your RTO application and LL date tracker here." /></td></tr>
                    ) : (
                      rtoApps.map((a) => (
                        <tr key={a.id}>
                          <td><span className={`fg-ops-tag ${a.stage === 'TEST_PASSED' || a.stage === 'DL_ISSUED' ? 'is-ok' : a.stage === 'TEST_FAILED' ? 'is-bad' : 'is-warn'}`}>{a.stage}</span></td>
                          <td className="fg-ops-num">{shortDate(a.ll_issued_date)}</td>
                          <td className="fg-ops-num">{shortDate(a.earliest_test_date)}</td>
                          <td className="fg-ops-num">{shortDate(a.ll_expiry_date)}</td>
                          <td className="fg-ops-num">{shortDate(a.test_date)} {a.test_day_vehicle_id ? `· ${a.test_day_vehicle_id}` : ''}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            </>
          )}

          {/* ================= 6. DOCUMENTS & E-SIGN ================= */}
          {tab === 'documents' && (
            <div className="fg-ops-2col">
              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Document Vault</h2>
                  <span className="fg-ops-panel-meta">{docs.length} uploaded</span>
                </div>
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead><tr><th>Type</th><th>Status</th><th>Date</th><th className="is-r">File</th></tr></thead>
                    <tbody>
                      {docs.length === 0 ? (
                        <tr><td colSpan={4} className="fg-ops-empty-row"><EmptyState title="No documents uploaded yet." hint="Use the upload form below to add your ID proof, address proof, or photo." /></td></tr>
                      ) : (
                        docs.map((d) => {
                          const docUrl = d.storagePath || d.storage_path || '';
                          const isViewableUrl = /^https?:\/\//i.test(docUrl);
                          return (
                          <tr key={`${d._source || 'doc'}-${d.id}`}>
                            <td>
                              <strong>{(d.doc_type || d.docType || '').replace(/_/g, ' ')}</strong>
                              {(d.file_name || d.fileName) && (
                                <div style={{ fontSize: 11.5, color: '#6b7280' }}>{d.file_name || d.fileName}</div>
                              )}
                            </td>
                            <td><span className={`fg-ops-tag ${d.verified ? 'is-ok' : 'is-warn'}`}>{d.verified ? 'Verified' : 'Pending'}</span></td>
                            <td className="fg-ops-num">{shortDate(d.created_at || d.createdAt)}</td>
                            <td className="is-r">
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
                                <span className="fg-ops-tag">No preview</span>
                              )}
                            </td>
                          </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
                {!isChild && (
                  <div className="fg-ops-panel-body" style={{ borderTop: '1px solid #e5e7eb' }}>
                    <form className="fg-ops-form-stack" onSubmit={handleUploadDoc}>
                      <strong style={{ fontSize: 13 }}>Upload or Replace Document</strong>
                      <div className="fg-ops-form-grid is-2">
                        <div className="fg-ops-field">
                          <label>Document Type</label>
                          <select value={uploadDocType} onChange={(e) => setUploadDocType(e.target.value)}>
                            <option value="ID_PROOF">ID Proof (Aadhaar / PAN / Passport)</option>
                            <option value="ADDRESS_PROOF">Address Proof</option>
                            <option value="PHOTO">Passport Photo</option>
                            <option value="LEARNERS_LICENCE">Learner&apos;s Licence (LL)</option>
                          </select>
                        </div>
                        <div className="fg-ops-field">
                          <label>File (JPG, PNG, WEBP, PDF · max 5 MB)</label>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                          />
                        </div>
                      </div>
                      <button type="submit" className="fg-ops-btn" disabled={uploadingDoc}>
                        {uploadingDoc ? 'Uploading…' : 'Upload Document'}
                      </button>
                    </form>
                  </div>
                )}
              </div>

              {!isChild && (
                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">Mobile E-Signature</h2>
                  </div>
                  <div className="fg-ops-panel-body">
                    <form className="fg-ops-form-stack" onSubmit={handleESign}>
                      <div className="fg-ops-field">
                        <label>Full Legal Name *</label>
                        <input className="fg-ops-input" value={eSignName} onChange={(e) => setESignName(e.target.value)} required />
                      </div>
                      <label style={{ display: 'flex', gap: 8, fontSize: 12.5 }}>
                        <input type="checkbox" checked={eSignConsent} onChange={(e) => setESignConsent(e.target.checked)} />
                        I agree to FirstGear enrollment terms and 3-hour cancellation policy.
                      </label>
                      <button type="submit" className="fg-ops-btn is-primary">Sign Enrollment Form</button>
                    </form>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================= 7. BILLING & ONLINE SPLIT PAYMENTS (SELF & PARENT ONLY!) ================= */}
          {tab === 'billing' && !isChild && (
            <>
              <section className="fg-ops-strip">
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Total Billed</span>
                  <span className="fg-ops-cell-val">{fmtInr(billingSummary?.totalBilledInr ?? billingSummary?.totals?.billedInr)}</span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Paid</span>
                  <span className="fg-ops-cell-val">{fmtInr(billingSummary?.totalPaidInr ?? billingSummary?.totals?.paidInr)}</span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Balance Due</span>
                  <span className={`fg-ops-cell-val ${(billingSummary?.balanceDueInr ?? billingSummary?.totals?.balanceDueInr ?? 0) > 0 ? 'is-accent' : ''}`}>
                    {fmtInr(billingSummary?.balanceDueInr ?? billingSummary?.totals?.balanceDueInr)}
                  </span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Invoices</span>
                  <span className="fg-ops-cell-val">{invoices.length}</span>
                </div>
              </section>

              {payingInv && (
                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">Pay Online — {payingInv.invoiceNumber} (Due: {fmtInr(payingInv.balanceDueInr)})</h2>
                    <button type="button" className="fg-ops-btn is-sm" onClick={() => setPayingInv(null)}><X size={12} /> Cancel</button>
                  </div>
                  <div className="fg-ops-panel-body">
                    <form className="fg-ops-form-grid" onSubmit={handleOnlinePay}>
                      <div className="fg-ops-field">
                        <label>Amount (₹ — split allowed)</label>
                        <input type="number" min="1" max={payingInv.balanceDueInr} className="fg-ops-input" value={payForm.amountInr} onChange={(e) => setPayForm({ ...payForm, amountInr: e.target.value })} required />
                      </div>
                      <div className="fg-ops-field">
                        <label>Method</label>
                        <select className="fg-ops-select" value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}>
                          <option value="UPI">UPI</option>
                          <option value="CARD">Card</option>
                        </select>
                      </div>
                      <div className="fg-ops-field">
                        <label>Transaction Ref</label>
                        <input className="fg-ops-input" placeholder="UPI-TXN-..." value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} />
                      </div>
                      <button type="submit" className="fg-ops-btn is-primary">Pay Now</button>
                    </form>
                  </div>
                </div>
              )}

              <div className="fg-ops-2col">
                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">Invoices &amp; GST Receipts</h2>
                  </div>
                  <div className="fg-ops-table-wrap">
                    <table className="fg-ops-table">
                      <thead><tr><th>Invoice</th><th>Status</th><th className="is-r">School</th><th className="is-r">RTO (0%)</th><th className="is-r">Due</th><th className="is-r">Action</th></tr></thead>
                      <tbody>
                        {invoices.length === 0 ? (
                          <tr><td colSpan={6} className="fg-ops-empty-row"><EmptyState title="No invoices generated yet." hint="Course, extra lesson, and RTO fee invoices will appear here once issued." /></td></tr>
                        ) : (
                          invoices.map((inv) => (
                            <tr key={inv.id}>
                              <td className="fg-ops-mono">{inv.invoiceNumber}</td>
                              <td><span className={`fg-ops-tag ${inv.status === 'PAID' ? 'is-ok' : 'is-warn'}`}>{inv.status}</span></td>
                              <td className="is-r">{fmtInr(inv.schoolFeeInr)}</td>
                              <td className="is-r">{fmtInr(inv.rtoFeeInr)}</td>
                              <td className="is-r"><strong>{fmtInr(inv.balanceDueInr)}</strong></td>
                              <td className="is-r">
                                {inv.balanceDueInr > 0 && (
                                  <button
                                    type="button"
                                    className="fg-ops-btn is-primary is-sm"
                                    onClick={() => {
                                      setPayingInv(inv);
                                      setPayForm({ amountInr: String(inv.balanceDueInr), method: 'UPI', reference: '' });
                                    }}
                                  >
                                    Pay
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

                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head"><h2 className="fg-ops-panel-title">Course Rates</h2></div>
                  <div className="fg-ops-table-wrap">
                    <table className="fg-ops-table">
                      <thead><tr><th>Course</th><th className="is-r">School Fee</th><th className="is-r">RTO</th><th className="is-r">Total</th></tr></thead>
                      <tbody>
                        {packages.map((p) => (
                          <tr key={p.code}>
                            <td><strong>{p.name}</strong></td>
                            <td className="is-r">{fmtInr(p.schoolFeeInr)}</td>
                            <td className="is-r">{fmtInr(p.rtoFeeInr)}</td>
                            <td className="is-r"><strong>{fmtInr(p.totalInr)}</strong></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ================= 8. INBOX & PREFERENCES ================= */}
          {tab === 'inbox' && (
            <>
              {renderPostTestCards()}
              <div className="fg-ops-split">
              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head"><h2 className="fg-ops-panel-title">Alert Preferences</h2></div>
                <div className="fg-ops-panel-body">
                  <form className="fg-ops-form-stack" onSubmit={handleSavePrefs}>
                    <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={prefs.whatsappOptIn} onChange={(e) => setPrefs({ ...prefs, whatsappOptIn: e.target.checked })} /> WhatsApp alerts (LL expiry, reminders)</label>
                    <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={prefs.smsOptIn} onChange={(e) => setPrefs({ ...prefs, smsOptIn: e.target.checked })} /> SMS alerts</label>
                    <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={prefs.emailOptIn} onChange={(e) => setPrefs({ ...prefs, emailOptIn: e.target.checked })} /> Email receipts &amp; reminders</label>
                    <label style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={prefs.inAppOptIn} onChange={(e) => setPrefs({ ...prefs, inAppOptIn: e.target.checked })} /> In-app inbox</label>
                    <button type="submit" className="fg-ops-btn is-primary">Save Preferences</button>
                  </form>
                </div>
              </div>

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Notifications Inbox</h2>
                  <span className="fg-ops-panel-meta">{unreadCount} unread</span>
                </div>
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead><tr><th>Time</th><th>Channel</th><th>Message</th><th className="is-r">Action</th></tr></thead>
                    <tbody>
                      {inbox.length === 0 ? (
                        <tr><td colSpan={4} className="fg-ops-empty-row"><EmptyState title="Your inbox is empty." hint="Lesson confirmations, reminders, and RTO alerts will show up here automatically." /></td></tr>
                      ) : (
                        inbox.map((n) => (
                          <tr key={n.id} style={!n.read_at ? { background: '#fff7ed' } : undefined}>
                            <td className="fg-ops-num">{new Date(n.created_at).toLocaleString()}</td>
                            <td><span className="fg-ops-tag">{n.channel}</span></td>
                            <td><strong>{n.subject || ''}</strong> {n.body}</td>
                            <td className="is-r">
                              {!n.read_at && (
                                <button type="button" className="fg-ops-btn is-sm" onClick={() => handleMarkRead(n.id)}>Mark Read</button>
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
            </>
          )}

          {/* ================= 9. ACCOUNT & LINKED FAMILY ================= */}
          {tab === 'account' && (
            <div className="fg-ops-split">
              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head"><h2 className="fg-ops-panel-title">Change Password</h2></div>
                <div className="fg-ops-panel-body">
                  <form className="fg-ops-form-stack" onSubmit={handleChangePassword}>
                    <div className="fg-ops-field"><label>Current Password</label><PasswordInput className="fg-ops-input" value={pwForm.currentPassword} onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })} required /></div>
                    <div className="fg-ops-field"><label>New Password (min 8 chars)</label><PasswordInput className="fg-ops-input" value={pwForm.newPassword} onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })} required /></div>
                    <div className="fg-ops-field"><label>Confirm Password</label><PasswordInput className="fg-ops-input" value={pwForm.confirmPassword} onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })} required /></div>
                    <button type="submit" className="fg-ops-btn is-primary">Update Password</button>
                  </form>
                </div>
              </div>

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head"><h2 className="fg-ops-panel-title">Account Summary</h2></div>
                <div className="fg-ops-panel-body fg-ops-form-stack">
                  <div><strong>Name:</strong> {authUser.name}</div>
                  <div><strong>Role:</strong> <span className="fg-ops-tag">{role}</span></div>
                  <div><strong>Login ID:</strong> <span className="fg-ops-mono">{authUser.loginId || '—'}</span></div>
                  <div><strong>Email:</strong> {authUser.email || '—'}</div>
                  {isParent && (
                    <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <strong>Linked Children ({linkedChildren.length}):</strong>
                      {linkedChildren.map((c) => (
                        <div key={c.id} className="fg-ops-panel-meta" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span>
                            <strong>{c.fullName || c.full_name}</strong> · <span className="fg-ops-mono">{c.loginId}</span> · {c.phone || c.email}
                          </span>
                          <button
                            type="button"
                            className="fg-ops-btn is-sm"
                            onClick={() => {
                              setActiveLearnerId(c.id);
                              onSelectTab('schedule');
                            }}
                          >
                            Switch
                          </button>
                        </div>
                      ))}

                      {createdChildCreds && (
                        <div className="fg-ops-alert is-ok" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                          <strong>Child Login Created — {createdChildCreds.fullName}</strong>
                          <div>Login ID: <strong className="fg-ops-mono">{createdChildCreds.loginId}</strong></div>
                          <div>Password: <strong className="fg-ops-mono">{createdChildCreds.password}</strong></div>
                          <div style={{ fontSize: 11.5 }}>Your child can sign in on the main Sign In screen using this Login ID (or their phone/email) and password.</div>
                        </div>
                      )}

                      <form className="fg-ops-form-stack" onSubmit={handleAddChild} style={{ borderTop: '1px solid #e5e7eb', paddingTop: 12, marginTop: 4 }}>
                        <strong style={{ fontSize: 13 }}>+ Add Another Child</strong>
                        <div className="fg-ops-form-grid is-2">
                          <div className="fg-ops-field">
                            <label>Child Full Name *</label>
                            <input className="fg-ops-input" value={addChildForm.fullName} onChange={(e) => setAddChildForm({ ...addChildForm, fullName: e.target.value })} required />
                          </div>
                          <div className="fg-ops-field">
                            <label>Relationship</label>
                            <select className="fg-ops-select" value={addChildForm.relationship} onChange={(e) => setAddChildForm({ ...addChildForm, relationship: e.target.value })}>
                              <option value="PARENT">Parent</option>
                              <option value="FATHER">Father</option>
                              <option value="MOTHER">Mother</option>
                              <option value="GUARDIAN">Guardian</option>
                            </select>
                          </div>
                          <div className="fg-ops-field">
                            <label>Child Phone *</label>
                            <input className="fg-ops-input" placeholder="10-digit mobile" value={addChildForm.phone} onChange={(e) => setAddChildForm({ ...addChildForm, phone: e.target.value })} required />
                          </div>
                          <div className="fg-ops-field">
                            <label>Child Email (optional)</label>
                            <input type="email" className="fg-ops-input" value={addChildForm.email} onChange={(e) => setAddChildForm({ ...addChildForm, email: e.target.value })} />
                          </div>
                        </div>
                        <div className="fg-ops-field">
                          <label>Child Login Password * (min 8 chars)</label>
                          <PasswordInput className="fg-ops-input" value={addChildForm.password} onChange={(e) => setAddChildForm({ ...addChildForm, password: e.target.value })} required />
                        </div>
                        <button type="submit" className="fg-ops-btn is-primary" disabled={addingChild}>
                          {addingChild ? 'Creating Child Login…' : 'Create Child Account & Login'}
                        </button>
                      </form>
                    </div>
                  )}
                  {isChild && (
                    <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: 10 }}>
                      <strong>Billing Owner (Parent):</strong>
                      {linkedParents.map((p) => (
                        <div key={p.id} className="fg-ops-panel-meta" style={{ marginTop: 4 }}>
                          {p.fullName || p.full_name} · {p.phone || p.email}
                        </div>
                      ))}
                      <div className="fg-ops-panel-meta" style={{ marginTop: 6 }}>
                        Billing and payment routes are disabled on dependent learner accounts.
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
      {!isChild && courseCheckout && (
        <CourseCheckoutModal
          open={Boolean(courseCheckout)}
          learnerId={activeLearnerId || authUser.id}
          learnerName={activeLearnerName}
          courseTitle={courseCheckout.courseTitle}
          invoice={courseCheckout.invoice}
          hold={courseCheckout.hold}
          onClose={handleCloseCourseCheckout}
          onPaid={handleCourseCheckoutPaid}
        />
      )}
    </div>
  );
}
