/* ==========================================================================
   FirstGear Driving School — Unified API Gateway Client
   Connects to backend/api-gateway (default http://localhost:8080 via proxy).
   Degrades gracefully to Demo Preview Mode if microservices are offline.
   ========================================================================== */

const API_BASE = import.meta.env.VITE_API_BASE || '';

async function requestJson(path, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      signal: controller.signal,
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { raw: text };
    }
    return { ok: res.ok, status: res.status, data, live: true };
  } catch {
    return { ok: false, status: 0, data: null, live: false };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkGatewayHealth() {
  const result = await requestJson('/health');
  return result.live && result.ok
    ? { online: true, status: result.data }
    : { online: false, status: null };
}

export async function submitLeadOrBooking(payload) {
  const res = await requestJson('/api/leads', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (res.live && res.ok) {
    return { ok: true, mode: 'live', ref: res.data?.id || `FG-LIVE-${Date.now().toString().slice(-5)}` };
  }
  return {
    ok: true,
    mode: 'demo',
    ref: `FG-DEMO-${Math.floor(10000 + Math.random() * 90000)}`,
  };
}

export async function dispatchBreakdownSwap(vehicleId, payload) {
  const res = await requestJson(`/api/fleet/vehicles/${encodeURIComponent(vehicleId)}/breakdown`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (res.live && res.ok) {
    return { ok: true, mode: 'live', ref: res.data?.eventId || `BRK-LIVE-${Date.now().toString().slice(-4)}` };
  }
  return {
    ok: true,
    mode: 'demo',
    ref: `BRK-${Math.floor(1000 + Math.random() * 9000)}`,
  };
}

export async function traceTrafficFine(vehicleId, timestamp) {
  const query = new URLSearchParams({ vehicleId, timestamp }).toString();
  const res = await requestJson(`/api/fleet/fines/trace?${query}`);
  if (res.live && res.ok && res.data) {
    return { mode: 'live', match: res.data };
  }
  return {
    mode: 'demo',
    match: {
      vehicleId,
      timestamp,
      instructor: 'Rajesh Kulkarni (Morning Shift)',
      learner: 'Aarav Deshmukh (Lesson 12 / 20)',
      route: 'FC Road → Shivajinagar Signal',
      status: 'Attributed & Logged',
    },
  };
}

export function checkBillingAccess(role) {
  // Mirrors API Gateway hard rule: 403 CHILD_BILLING_FORBIDDEN
  if (role === 'CHILD' || role === 'LEARNER_CHILD') {
    return { allowed: false, status: 403, code: 'CHILD_BILLING_FORBIDDEN' };
  }
  return { allowed: true, status: 200, code: 'OK' };
}
