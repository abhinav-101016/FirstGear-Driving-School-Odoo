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

async function apiRequest(path, { method = 'GET', body, token, headers = {}, timeoutMs = 8000 } = {}) {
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
  if (data.accessToken) {
    setStoredSession({
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      user: data.parent || data.user,
    });
  }
  return data;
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
export const listInstructorProfiles = () => apiRequest('/api/scheduling/instructors');
export const getMyInstructorProfile = () => apiRequest('/api/instructors/profile');
export const updateMyInstructorProfile = (payload) =>
  apiRequest('/api/instructors/profile', { method: 'PATCH', body: payload });
export const upsertInstructorShift = (payload) =>
  apiRequest('/api/scheduling/instructors/shifts', { method: 'POST', body: payload });

/* ---- Scheduling (Module 3) ---- */
export const listSlots = (params = {}) => {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
  return apiRequest(`/api/scheduling/slots${qs ? `?${qs}` : ''}`);
};
export const completeSlot = (id, notes) => apiRequest(`/api/scheduling/slots/${id}/complete`, { method: 'PATCH', body: { notes } });
export const cancelSlot = (id, reason) => apiRequest(`/api/scheduling/slots/${id}/cancel`, { method: 'PATCH', body: { reason } });
export const reassignSlot = (id, payload) =>
  apiRequest(`/api/scheduling/slots/${encodeURIComponent(id)}/reassign`, {
    method: 'PATCH',
    body: payload,
  });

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
export const getLearnerInvoices = (learnerId) =>
  apiRequest(`/api/v1/billing/learners/${encodeURIComponent(learnerId)}/invoices`);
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
export const listRtoApplications = (stage = '') =>
  apiRequest(`/api/rto/applications${stage ? `?stage=${encodeURIComponent(stage)}` : ''}`);
export const getRtoAlerts = () => apiRequest('/api/rto/alerts');
export const createRtoApplication = (payload) =>
  apiRequest('/api/rto/applications', { method: 'POST', body: payload });
export const updateRtoApplication = (id, payload) =>
  apiRequest(`/api/rto/applications/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload });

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

/* ---- Helpers ---- */
export function checkBillingAccess(role) {
  if (role === 'CHILD' || role === 'LEARNER_CHILD' || role === 'FLEET_STAFF') {
    return { allowed: false, status: 403, code: 'BILLING_FORBIDDEN' };
  }
  return { allowed: true, status: 200, code: 'OK' };
}
