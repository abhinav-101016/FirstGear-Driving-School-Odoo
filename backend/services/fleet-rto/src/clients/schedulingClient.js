import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

/**
 * Loosely coupled HTTP client to call the Scheduling microservice.
 * Never crashes Fleet operations if Scheduling is unreachable (graceful degradation).
 */
export async function dispatchVehicleBreakdownToScheduling(payload, bearerToken) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;

    const res = await fetch(`${env.schedulingServiceUrl}/api/scheduling/events/vehicle-breakdown`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      logger.warn('Scheduling breakdown webhook returned non-2xx', { status: res.status, body });
      return { dispatched: false, status: res.status, error: body?.error?.message || `HTTP ${res.status}` };
    }
    return { dispatched: true, data: body.data };
  } catch (err) {
    logger.warn('Scheduling service unreachable during breakdown dispatch; event preserved in outbox', {
      error: err.message,
    });
    return { dispatched: false, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

export async function traceFineViaScheduling(vehicleId, timestampIso, bearerToken) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const qs = new URLSearchParams({ vehicleId, timestamp: timestampIso });
    const headers = {};
    if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;

    const res = await fetch(`${env.schedulingServiceUrl}/api/scheduling/fines/trace?${qs}`, {
      headers,
      signal: controller.signal,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        reachable: true,
        matched: false,
        error: body?.error?.message || `HTTP ${res.status}`,
      };
    }
    return { reachable: true, ...body.data };
  } catch (err) {
    logger.warn('Scheduling service unreachable for fine tracing', { error: err.message });
    return { reachable: false, matched: false, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

export async function syncVehicleToScheduling(vehicle, bearerToken) {
  if (!vehicle?.vehicle_id) return { synced: false };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
    const res = await fetch(`${env.schedulingServiceUrl}/api/scheduling/vehicles`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        vehicleId: vehicle.vehicle_id,
        registrationNo: vehicle.registration_no,
        label: vehicle.label,
        vehicleType: vehicle.vehicle_type,
        transmission: vehicle.transmission || 'MANUAL',
        dualControl: vehicle.dual_control !== false,
        status: vehicle.status || 'AVAILABLE',
        isActive: vehicle.status !== 'RETIRED',
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      logger.warn('Scheduling vehicle sync returned non-2xx', { status: res.status, vehicleId: vehicle.vehicle_id });
      return { synced: false, status: res.status };
    }
    return { synced: true };
  } catch (err) {
    logger.warn('Scheduling unreachable during vehicle sync (non-blocking)', { error: err.message });
    return { synced: false, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkSchedulingHealth() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    const res = await fetch(`${env.schedulingServiceUrl}/health`, { signal: controller.signal });
    return { status: res.ok ? 'up' : 'degraded', url: env.schedulingServiceUrl };
  } catch (err) {
    return { status: 'unreachable', url: env.schedulingServiceUrl, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}
