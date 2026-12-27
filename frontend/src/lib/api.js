/* ==========================================================================
   FirstGear Driving School — Live API Gateway Client (Zero Mock Data)
   Connects strictly to backend/api-gateway (default http://localhost:8080).
   All records come live from PostgreSQL via the backend microservices.
   ========================================================================== */

const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');
const STORAGE_KEY = 'firstgear_session_v1';

export function getStoredSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredSession(session) {
  if (!session) {
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function clearStoredSession() {
  localStorage.removeItem(STORAGE_KEY);
}

let refreshPromise = null;

async function tryRefreshSession() {
  if (refreshPromise) return refreshPromise;
  const session = getStoredSession();
  if (!session?.refreshToken) return null;

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
      if (!res.ok) return null;
      const data = await res.json().catch(() => null);
      if (!data?.accessToken) return null;
      const nextSession = {
        accessToken: data.accessToken,
        refreshToken: data.refreshToken || session.refreshToken,
        user: data.user || session.user,
      };
      setStoredSession(nextSession);
      return nextSession;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function apiRequest(path, { method = 'GET', body, token, headers = {}, timeoutMs = 8000, _retried = false } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const session = token ? { accessToken: token } : getStoredSession();
  const reqHeaders = {
    'Content-Type': 'application/json',
    ...headers,
  };
  if (session?.accessToken) {
    reqHeaders.Authorization = `Bearer ${session.accessToken}`;
  }

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: reqHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = { raw: text };
    }
    if (!res.ok) {
      const msg = payload?.error?.message || payload?.message || `Request failed (HTTP ${res.status})`;
      // Auto-rotate expired access token once using stored refreshToken (deduplicated)
      if (
        res.status === 401 &&
        !_retried &&
        !token &&
        !path.startsWith('/api/v1/auth/login') &&
        !path.startsWith('/api/v1/auth/refresh') &&
        !path.startsWith('/api/v1/auth/logout') &&
        /expired/i.test(msg)
      ) {
        const refreshed = await tryRefreshSession();
        if (refreshed?.accessToken) {
          clearTimeout(timer);
          return apiRequest(path, { method, body, token, headers, timeoutMs, _retried: true });
        }
      }
      const err = new Error(msg);
      err.status = res.status;
      err.code = payload?.error?.code || 'API_ERROR';
      err.details = payload?.error?.details || null;
      throw err;
    }
    return payload;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Request timed out. Verify API Gateway (:8080) and PostgreSQL are running.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/* ---- Gateway Health ---- */
export async function checkGatewayHealth() {
  try {
    const data = await apiRequest('/health', { timeoutMs: 3000 });
    return { online: true, status: data };
  } catch {
    return { online: false, status: null };
  }
}

/* ---- Auth (Module 1: firstgear-auth-rbac) ---- */
export async function loginUser(identifier, password) {
  const data = await apiRequest('/api/v1/auth/login', {
    method: 'POST',
    body: { identifier, password },
  });
  const session = {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    user: data.user,
  };
  setStoredSession(session);
  return session;
}

export async function registerSelfUser(payload) {
  const data = await apiRequest('/api/v1/auth/register/self', {
    method: 'POST',
    body: payload,
  });
  if (data.accessToken) {
    setStoredSession({
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      user: data.user,
    });
  }
  return data;
}

export async function registerParentChildUser(payload) {
  const data = await apiRequest('/api/v1/auth/register/parent-child', {
    method: 'POST',
    body: payload,
  });
  const accessToken = data.parentAuth?.accessToken || data.accessToken;
  const refreshToken = data.parentAuth?.refreshToken || data.refreshToken;
  if (accessToken) {
    setStoredSession({
      accessToken,
      refreshToken,
      user: data.parent || data.user,
    });
  }
  return data;
}

/* ---- User & Instructor Documents (ID_PROOF, ADDRESS_PROOF, PHOTO, DRIVING_LICENCE) ---- */
export function fileToDocumentPayload(file, docType, { docNumber, expiryDate } = {}) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error(`${docType} file is required.`));
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.type)) {
      return reject(new Error(`Unsupported file type for ${docType}. Allowed: JPG, PNG, WEBP, PDF.`));
    }
    if (file.size > 5 * 1024 * 1024) {
      return reject(new Error(`${file.name} exceeds the 5 MB limit.`));
    }
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        docType,
        fileName: file.name,
        mimeType: file.type,
        dataUrl: String(reader.result || ''),
        ...(docNumber ? { docNumber: String(docNumber).trim() } : {}),
        ...(expiryDate ? { expiryDate: String(expiryDate).trim() } : {}),
      });
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

export function uploadUserDocument(userId, docPayload) {
  return apiRequest(`/api/v1/auth/users/${encodeURIComponent(userId)}/documents`, {
    method: 'POST',
    body: docPayload,
  });
}

export function fetchUserDocuments(userId) {
  return apiRequest(`/api/v1/auth/users/${encodeURIComponent(userId)}/documents`);
}

export function verifyUserDocument(documentId, verified) {
  return apiRequest(`/api/v1/auth/admin/documents/${encodeURIComponent(documentId)}/verify`, {
    method: 'PATCH',
    body: { verified: Boolean(verified) },
  });
}

export async function fetchCurrentUser() {
  const data = await apiRequest('/api/v1/auth/me');
  return data.user;
}

export async function logoutUser() {
  const session = getStoredSession();
  try {
    if (session?.refreshToken) {
      await apiRequest('/api/v1/auth/logout', {
        method: 'POST',
        body: { refreshToken: session.refreshToken },
      });
    }
  } catch {
    // Ignore logout transport failure and always clear local session
  } finally {
    clearStoredSession();
  }
}

export async function createStaffAccount(payload) {
  return apiRequest('/api/v1/auth/admin/staff', {
    method: 'POST',
    body: payload,
  });
}

export async function changePassword(currentPassword, newPassword) {
  const data = await apiRequest('/api/v1/auth/change-password', {
    method: 'POST',
    body: { currentPassword, newPassword },
  });
  if (data.accessToken) {
    const existing = getStoredSession() || {};
    setStoredSession({
      ...existing,
      accessToken: data.accessToken,
      refreshToken: data.refreshToken || existing.refreshToken,
      user: data.user || existing.user,
    });
  }
  return data;
}

export const listAdminUsers = ({ role = '', isActive = '', limit = 100 } = {}) => {
  const params = new URLSearchParams();
  if (role) params.set('role', role);
  if (isActive !== '') params.set('isActive', String(isActive));
  if (limit) params.set('limit', String(limit));
  const qs = params.toString();
  return apiRequest(`/api/v1/auth/admin/users${qs ? `?${qs}` : ''}`);
};

export const setAdminUserStatus = (userId, isActive) =>
  apiRequest(`/api/v1/auth/admin/users/${encodeURIComponent(userId)}/status`, {
    method: 'PATCH',
    body: { isActive },
  });

export const getMyChildren = () => apiRequest('/api/v1/auth/links/my-children');
export const getMyParents = () => apiRequest('/api/v1/auth/links/my-parents');
export async function addChildAccount(payload) {
  const data = await apiRequest('/api/v1/auth/links/my-children', {
    method: 'POST',
    body: payload,
  });
  if (data?.parentAuth?.accessToken) {
    const existing = getStoredSession();
    setStoredSession({
      accessToken: data.parentAuth.accessToken,
      refreshToken: data.parentAuth.refreshToken || existing?.refreshToken,
      user: data.parentAuth.user || existing?.user,
    });
  }
  return data;
}

/* ---- Onboarding & CRM (Module 2) ---- */
export const listLeads = (params = {}) => {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
  return apiRequest(`/api/leads${qs ? `?${qs}` : ''}`);
};
export const submitLeadOrBooking = (payload) => apiRequest('/api/leads', { method: 'POST', body: payload });
export const updateLead = (id, payload) =>
  apiRequest(`/api/leads/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload });
export const convertLead = (id, payload) =>
  apiRequest(`/api/leads/${encodeURIComponent(id)}/convert`, { method: 'POST', body: payload });
export const evaluateCandidate = (payload) => apiRequest('/api/field/evaluations', { method: 'POST', body: payload });
export const listEvaluations = (params = {}) => {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
  return apiRequest(`/api/field/evaluations${qs ? `?${qs}` : ''}`);
};
export const registerEnrollmentSelf = (payload) =>
  apiRequest('/api/enrollments/register/self', { method: 'POST', body: payload });
export const registerEnrollmentParentChild = (payload) =>
  apiRequest('/api/enrollments/register/parent-child', { method: 'POST', body: payload });
export const searchLearners = (q = '') =>
  apiRequest(`/api/learners/search?q=${encodeURIComponent(q)}`);
export const getLearnerById = (id) =>
  apiRequest(`/api/learners/${encodeURIComponent(id)}`);
export const listLearnerDocuments = (learnerId) =>
  apiRequest(`/api/documents/${encodeURIComponent(learnerId)}`);
export const verifyDocument = (docId, verified = true) =>
  apiRequest(`/api/documents/${encodeURIComponent(docId)}/verify`, {
    method: 'PATCH',
    body: { verified },
  });
export const submitESign = (payload) =>
  apiRequest('/api/documents/e-sign', { method: 'POST', body: payload });
export const listInstructorProfiles = () => apiRequest('/api/scheduling/instructors');
export const getMyInstructorProfile = () => apiRequest('/api/instructors/profile');
export const updateMyInstructorProfile = (payload) =>
  apiRequest('/api/instructors/profile', { method: 'PATCH', body: payload });
export const upsertInstructorShift = (payload) =>
  apiRequest('/api/scheduling/instructors/shifts', { method: 'POST', body: payload });

/* ---- Scheduling (Module 3) ---- */
export const checkAvailability = (params = {}) => {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
  return apiRequest(`/api/scheduling/availability${qs ? `?${qs}` : ''}`);
};
export const enrollCourse = (payload) =>
  apiRequest('/api/scheduling/enroll', { method: 'POST', body: payload });
export const createSlotHold = (payload) =>
  apiRequest('/api/scheduling/holds', { method: 'POST', body: payload });
export const listMySlotHolds = (learnerId) => {
  const qs = learnerId ? `?learnerId=${encodeURIComponent(learnerId)}` : '';
  return apiRequest(`/api/scheduling/holds/mine${qs}`);
};
export const releaseSlotHold = (holdId) =>
  apiRequest(`/api/scheduling/holds/${encodeURIComponent(holdId)}`, { method: 'DELETE' });
export const checkExtraAvailable = (params = {}) => {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
  return apiRequest(`/api/scheduling/extra/available${qs ? `?${qs}` : ''}`);
};
export const bookExtraLesson = (payload) =>
  apiRequest('/api/scheduling/extra/book', { method: 'POST', body: payload });
export const listEnrollments = () => apiRequest('/api/scheduling/enrollments');
export const listSlots = (params = {}) => {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
  return apiRequest(`/api/scheduling/slots${qs ? `?${qs}` : ''}`);
};
export const completeSlot = (id, notes) => apiRequest(`/api/scheduling/slots/${id}/complete`, { method: 'PATCH', body: { notes } });
export const cancelSlot = (id, reason) => apiRequest(`/api/scheduling/slots/${id}/cancel`, { method: 'PATCH', body: { reason } });
export const rescheduleSlot = (id, payload) =>
  apiRequest(`/api/scheduling/slots/${encodeURIComponent(id)}/reschedule`, {
    method: 'PATCH',
    body: payload,
  });
export const reassignSlot = (id, payload) =>
  apiRequest(`/api/scheduling/slots/${encodeURIComponent(id)}/reassign`, {
    method: 'PATCH',
    body: payload,
  });

/* ---- Instructor-Designed Course Curriculum & Day-wise Lock/Unlock ---- */
export const getCourseTemplate = (courseType, days) => {
  const qs = days ? `?days=${encodeURIComponent(days)}` : '';
  return apiRequest(`/api/scheduling/courses/templates/${encodeURIComponent(courseType)}${qs}`);
};
export const listCoursePlans = (params = {}) => {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  return apiRequest(`/api/scheduling/courses${qs ? `?${qs}` : ''}`);
};
export const getCoursePlan = (id) =>
  apiRequest(`/api/scheduling/courses/${encodeURIComponent(id)}`);
export const createCoursePlan = (payload) =>
  apiRequest('/api/scheduling/courses', { method: 'POST', body: payload });
export const updateCoursePlan = (id, payload) =>
  apiRequest(`/api/scheduling/courses/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload });
export const deleteCoursePlan = (id) =>
  apiRequest(`/api/scheduling/courses/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const enrollInCoursePlan = (id, payload) =>
  apiRequest(`/api/scheduling/courses/${encodeURIComponent(id)}/enroll`, { method: 'POST', body: payload });
export const getMyCourseEnrollments = (learnerId) => {
  const qs = learnerId ? `?learnerId=${encodeURIComponent(learnerId)}` : '';
  return apiRequest(`/api/scheduling/courses/enrollments/me${qs}`);
};
export const getCourseLearners = (id) =>
  apiRequest(`/api/scheduling/courses/${encodeURIComponent(id)}/learners`);
export const updateLearnerDayStatus = (enrollmentId, dayNumber, payload) =>
  apiRequest(
    `/api/scheduling/courses/enrollments/${encodeURIComponent(enrollmentId)}/days/${encodeURIComponent(dayNumber)}`,
    { method: 'PATCH', body: payload }
  );

/* ---- Billing & Payments (Module 4 — HARD 403 for CHILD!) ---- */
export const listBillingPackages = (includeInactive = false) =>
  apiRequest(`/api/v1/billing/packages${includeInactive ? '?includeInactive=true' : ''}`);
export const createBillingPackage = (payload) =>
  apiRequest('/api/v1/billing/packages', { method: 'POST', body: payload });
export const updateBillingPackage = (packageId, payload) =>
  apiRequest(`/api/v1/billing/packages/${encodeURIComponent(packageId)}`, {
    method: 'PATCH',
    body: payload,
  });
export const createCourseInvoice = (payload) =>
  apiRequest('/api/v1/billing/invoices/course', { method: 'POST', body: payload });
export const createExtraLessonInvoice = (payload) =>
  apiRequest('/api/v1/billing/invoices/extra-lesson', { method: 'POST', body: payload });
export const createRtoServiceInvoice = (payload) =>
  apiRequest('/api/v1/billing/invoices/rto-service', { method: 'POST', body: payload });
export const createLearnerCheckout = (learnerId, payload) =>
  apiRequest(`/api/v1/billing/learners/${encodeURIComponent(learnerId)}/checkout`, {
    method: 'POST',
    body: payload,
  });
export const getLearnerInvoices = (learnerId) =>
  apiRequest(`/api/v1/billing/learners/${encodeURIComponent(learnerId)}/invoices`);
export const getLearnerBillingSummary = (learnerId) =>
  apiRequest(`/api/v1/payments/learners/${encodeURIComponent(learnerId)}`);
export const payLearnerInvoice = (learnerId, payload, idempotencyKey) =>
  apiRequest(`/api/v1/payments/learners/${encodeURIComponent(learnerId)}`, {
    method: 'POST',
    body: payload,
    headers: { 'idempotency-key': idempotencyKey || `pay-${Date.now()}` },
  });
export const recordOfflinePayment = (payload, idempotencyKey) =>
  apiRequest('/api/v1/payments/offline', {
    method: 'POST',
    body: payload,
    headers: { 'idempotency-key': idempotencyKey || `pay-${Date.now()}` },
  });
export const getRevenueReport = (params = {}) => {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  return apiRequest(`/api/v1/billing/reports/revenue${qs ? `?${qs}` : ''}`);
};
export const listInstructorPayouts = () => apiRequest('/api/v1/billing/payouts');
export const createInstructorPayout = (payload) =>
  apiRequest('/api/v1/billing/payouts', { method: 'POST', body: payload });
export const approveInstructorPayout = (payoutId) =>
  apiRequest(`/api/v1/billing/payouts/${encodeURIComponent(payoutId)}/approve`, { method: 'POST' });
export const payInstructorPayout = (payoutId, payload) =>
  apiRequest(`/api/v1/billing/payouts/${encodeURIComponent(payoutId)}/pay`, {
    method: 'POST',
    body: payload,
  });

/* ---- Fleet, Progress, Mock Tests & RTO (Module 5) ---- */
export const listVehicles = () => apiRequest('/api/fleet/vehicles');
export const getVehicleDetails = (vehicleId) =>
  apiRequest(`/api/fleet/vehicles/${encodeURIComponent(vehicleId)}`);
export const createVehicle = (payload) => apiRequest('/api/fleet/vehicles', { method: 'POST', body: payload });
export const updateVehicle = (vehicleId, payload) =>
  apiRequest(`/api/fleet/vehicles/${encodeURIComponent(vehicleId)}`, {
    method: 'PATCH',
    body: payload,
  });
export const addVehicleLog = (vehicleId, payload) =>
  apiRequest(`/api/fleet/vehicles/${encodeURIComponent(vehicleId)}/logs`, {
    method: 'POST',
    body: payload,
  });
export const getFleetAlerts = () => apiRequest('/api/fleet/alerts');
export const listVehicleDocuments = (vehicleId) =>
  apiRequest(`/api/fleet/vehicles/${encodeURIComponent(vehicleId)}/documents`);
export const uploadVehicleDocument = (vehicleId, payload) =>
  apiRequest(`/api/fleet/vehicles/${encodeURIComponent(vehicleId)}/documents`, {
    method: 'POST',
    body: payload,
  });
export const verifyVehicleDocument = (docId, verified) =>
  apiRequest(`/api/fleet/documents/${encodeURIComponent(docId)}/verify`, {
    method: 'PATCH',
    body: { verified: Boolean(verified) },
  });
export const getVehicleDocumentAlerts = (days = 30) =>
  apiRequest(`/api/fleet/documents/alerts?days=${encodeURIComponent(days)}`);
export const listFleetOutbox = () => apiRequest('/api/fleet/events/outbox');
export const dispatchBreakdownSwap = (vehicleId, payload) =>
  apiRequest(`/api/fleet/vehicles/${encodeURIComponent(vehicleId)}/breakdown`, {
    method: 'POST',
    body: payload,
  });
export const traceTrafficFine = (vehicleId, timestamp, opts = {}) => {
  const params = new URLSearchParams({ vehicleId, timestamp });
  if (opts.record) params.set('record', 'true');
  if (opts.costInr !== undefined && opts.costInr !== '') params.set('costInr', String(opts.costInr));
  if (opts.description) params.set('description', opts.description);
  return apiRequest(`/api/fleet/fines/trace?${params.toString()}`);
};
export const getLearnerProgress = (learnerId) =>
  apiRequest(`/api/progress/learners/${encodeURIComponent(learnerId)}`);
export const logLessonProgress = (slotId, payload) =>
  apiRequest(`/api/progress/lessons/${encodeURIComponent(slotId)}`, { method: 'POST', body: payload });
export const getMockTestQuestions = (limit = 5) =>
  apiRequest(`/api/mock-tests/questions?limit=${limit}`);
export const submitMockTest = (payload) =>
  apiRequest('/api/mock-tests/submit', { method: 'POST', body: payload });
export const getLearnerMockTests = (learnerId) =>
  apiRequest(`/api/mock-tests/learners/${encodeURIComponent(learnerId)}`);
export const getMockTestReadiness = () => apiRequest('/api/mock-tests/readiness');
export const listRtoApplications = (stage = '') =>
  apiRequest(`/api/rto/applications${stage ? `?stage=${encodeURIComponent(stage)}` : ''}`);
export const getRtoAlerts = () => apiRequest('/api/rto/alerts');
export const createRtoApplication = (payload) =>
  apiRequest('/api/rto/applications', { method: 'POST', body: payload });
export const updateRtoApplication = (id, payload) =>
  apiRequest(`/api/rto/applications/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload });
export const getReviewsSummary = () => apiRequest('/api/v1/reviews/summary');
export const getMyReviews = (learnerId) =>
  apiRequest(`/api/v1/reviews/mine${learnerId ? `?learnerId=${encodeURIComponent(learnerId)}` : ''}`);
export const submitReview = (payload) =>
  apiRequest('/api/v1/reviews', { method: 'POST', body: payload });

/* ---- Audit & Analytics (Module 6 — ADMIN ONLY) ---- */
export const getAnalyticsDashboard = (range = 'monthly') =>
  apiRequest(`/api/admin/analytics/dashboard?range=${range}`);

export async function downloadAnalyticsExport(format = 'csv', range = 'monthly') {
  const session = getStoredSession();
  const res = await fetch(
    `${API_BASE}/api/admin/analytics/export?format=${encodeURIComponent(format)}&range=${encodeURIComponent(range)}`,
    {
      headers: session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {},
    }
  );
  if (!res.ok) {
    throw new Error(`Export failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `firstgear-report-${range}.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const listAuditLogs = (filters = {}) => {
  const opts = typeof filters === 'number' ? { limit: filters } : filters;
  const params = new URLSearchParams();
  if (opts.limit) params.set('limit', String(opts.limit));
  if (opts.eventType) params.set('eventType', opts.eventType);
  if (opts.sourceService) params.set('sourceService', opts.sourceService);
  if (opts.search) params.set('search', opts.search);
  return apiRequest(`/api/admin/audits?${params.toString()}`);
};

/* ---- Notifications & Reminders (Module 7) ---- */
export const getMyInbox = () => apiRequest('/api/notifications/inbox');
export const markNotificationRead = (id) =>
  apiRequest(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
export const getNotificationPrefs = (recipientId) =>
  apiRequest(`/api/notifications/preferences/${encodeURIComponent(recipientId)}`);
export const updateNotificationPrefs = (recipientId, payload) =>
  apiRequest(`/api/notifications/preferences/${encodeURIComponent(recipientId)}`, {
    method: 'PUT',
    body: payload,
  });
export const listAllNotifications = () => apiRequest('/api/notifications');
export const getNotificationStats = () => apiRequest('/api/notifications/stats');
export const retryNotification = (id) =>
  apiRequest(`/api/notifications/${encodeURIComponent(id)}/retry`, { method: 'POST' });
export const sendManualNotification = (payload) =>
  apiRequest('/api/notifications/send', { method: 'POST', body: payload });
export const listScheduledReminders = () => apiRequest('/api/notifications/reminders');
export const cancelScheduledReminder = (id) =>
  apiRequest(`/api/notifications/reminders/${encodeURIComponent(id)}/cancel`, { method: 'PATCH' });
export const processNotificationsNow = () =>
  apiRequest('/api/notifications/process-now', { method: 'POST' });
export const triggerInstructorLeave = (payload) =>
  apiRequest('/api/scheduling/events/instructor-leave', { method: 'POST', body: payload });

/* ---- Helpers ---- */
export function checkBillingAccess(role) {
  if (role === 'CHILD' || role === 'LEARNER_CHILD' || role === 'FLEET_STAFF') {
    return { allowed: false, status: 403, code: 'BILLING_FORBIDDEN' };
  }
  return { allowed: true, status: 200, code: 'OK' };
}
