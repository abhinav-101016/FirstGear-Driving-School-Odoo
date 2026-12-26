import { env } from '../config/env.js';

/**
 * Optional internal HTTP bridge to the Auth Service for synchronous credential
 * provisioning on INSTRUCTOR_PASSED. Always non-fatal: if Auth Service is down,
 * the transactional outbox event guarantees eventual provisioning.
 */
export async function requestInstructorProvisioning(payload) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);

  try {
    const res = await fetch(`${env.AUTH_SERVICE_URL}/api/internal/instructors/provision`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-internal-service-key': env.INTERNAL_SERVICE_KEY,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      return { ok: false, reason: `AUTH_HTTP_${res.status}` };
    }
    const data = await res.json();
    return {
      ok: true,
      userId: data?.data?.userId || data?.userId || null,
      loginId: data?.data?.loginId || data?.loginId || null,
      email: data?.data?.email || data?.email || null,
      temporaryPassword: data?.data?.temporaryPassword || data?.temporaryPassword || null,
    };
  } catch (err) {
    return { ok: false, reason: err.name === 'AbortError' ? 'TIMEOUT' : err.message };
  } finally {
    clearTimeout(timeout);
  }
}
