import { DOMAIN_EVENTS } from '../../config/constants.js';
import { withTransaction } from '../../config/db.js';
import { eventBus } from '../../events/eventBus.js';
import { AppError } from '../../utils/AppError.js';
import {
  dispatchVehicleBreakdownToScheduling,
  traceFineViaScheduling,
} from '../../clients/schedulingClient.js';
import { computeVehicleAlerts, todayInIst } from '../rto/rto.rules.js';
import * as repo from './fleet.repository.js';

export async function listVehicles() {
  const today = todayInIst();
  const rows = await repo.listVehiclesWithCosts();
  return rows.map((v) => ({
    ...v,
    alerts: computeVehicleAlerts(v, today),
    hasAlerts: computeVehicleAlerts(v, today).length > 0,
  }));
}

export async function getVehicleDetails(vehicleId) {
  const vehicle = await repo.getVehicleById(vehicleId);
  if (!vehicle) throw new AppError(`Vehicle ${vehicleId} not found.`, 404, 'VEHICLE_NOT_FOUND');

  const logs = await repo.getVehicleLogs(vehicleId, 50);
  const costBreakdown = logs.reduce(
    (acc, l) => {
      const amount = Number(l.cost_inr || 0);
      acc.total += amount;
      if (l.log_type === 'FUEL') acc.fuel += amount;
      else if (['SERVICE', 'REPAIR', 'BREAKDOWN'].includes(l.log_type)) acc.maintenance += amount;
      else if (l.log_type === 'INSURANCE') acc.insurance += amount;
      else if (l.log_type === 'FINE') acc.fines += amount;
      return acc;
    },
    { total: 0, fuel: 0, maintenance: 0, insurance: 0, fines: 0 }
  );

  return {
    vehicle: { ...vehicle, alerts: computeVehicleAlerts(vehicle) },
    costBreakdown,
    logs,
  };
}

export async function createVehicle(input) {
  return repo.insertVehicle(input);
}

export async function updateVehicle(vehicleId, input) {
  const updated = await repo.updateVehicle(vehicleId, input);
  if (!updated) throw new AppError(`Vehicle ${vehicleId} not found.`, 404, 'VEHICLE_NOT_FOUND');
  return updated;
}

export async function addVehicleLog(vehicleId, input, actor) {
  const result = await withTransaction(async (client) => {
    const vehicle = await repo.getVehicleById(vehicleId, client);
    if (!vehicle) throw new AppError(`Vehicle ${vehicleId} not found.`, 404, 'VEHICLE_NOT_FOUND');

    const log = await repo.insertVehicleLog(
      {
        vehicleId,
        logType: input.logType,
        logDate: input.logDate,
        odometerKm: input.odometerKm,
        fuelLiters: input.fuelLiters,
        costInr: input.costInr,
        vendorOrStation: input.vendorOrStation,
        description: input.description,
        fineTimestamp: input.fineTimestamp || null,
        createdBy: actor?.userId || 'SYSTEM',
      },
      client
    );

    const updates = {};
    if (input.odometerKm && input.odometerKm > vehicle.odometer_km) {
      updates.odometerKm = input.odometerKm;
    }
    if (input.logType === 'SERVICE') {
      updates.lastServiceDate = input.logDate;
      if (input.nextServiceDueDate) updates.nextServiceDueDate = input.nextServiceDueDate;
      if (input.nextServiceDueKm) updates.nextServiceDueKm = input.nextServiceDueKm;
      if (vehicle.status === 'MAINTENANCE' || vehicle.status === 'BREAKDOWN') {
        updates.status = 'AVAILABLE';
      }
    }
    if (Object.keys(updates).length) {
      await repo.updateVehicle(vehicleId, updates, client);
    }

    const payload = {
      logId: log.id,
      vehicleId,
      logType: log.log_type,
      costInr: Number(log.cost_inr),
      logDate: log.log_date,
    };
    const eventId = await repo.insertOutboxEvent(
      {
        eventType: DOMAIN_EVENTS.VEHICLE_LOG_ADDED,
        aggregateType: 'vehicle_log',
        aggregateId: log.id,
        payload,
      },
      client
    );

    return { log, eventId, payload };
  });

  await eventBus.publish(DOMAIN_EVENTS.VEHICLE_LOG_ADDED, result.payload, { eventId: result.eventId });
  return result.log;
}

/**
 * Report vehicle breakdown ("Car 7 won't start!"):
 *   1. Increments breakdown_count & sets status='BREAKDOWN' in fleet schema.
 *   2. Logs BREAKDOWN entry in vehicle_logs.
 *   3. Persists fleet.vehicle.breakdown in outbox_events.
 *   4. Dispatches event to Scheduling microservice (gracefully degrades if unreachable).
 */
export async function reportBreakdown(vehicleId, input, actor, rawToken) {
  const result = await withTransaction(async (client) => {
    const vehicle = await repo.markVehicleBreakdown(vehicleId, client);
    if (!vehicle) throw new AppError(`Vehicle ${vehicleId} not found.`, 404, 'VEHICLE_NOT_FOUND');

    const log = await repo.insertVehicleLog(
      {
        vehicleId,
        logType: 'BREAKDOWN',
        logDate: input.date,
        odometerKm: input.odometerKm ?? vehicle.odometer_km,
        costInr: input.estimatedCostInr || 0,
        description: input.reason,
        createdBy: actor?.userId || 'SYSTEM',
      },
      client
    );

    const payload = {
      vehicleId,
      registrationNo: vehicle.registration_no,
      label: vehicle.label,
      date: input.date,
      reason: input.reason,
      breakdownCount: vehicle.breakdown_count,
      reportedBy: actor?.userId || 'SYSTEM',
    };

    const eventId = await repo.insertOutboxEvent(
      {
        eventType: DOMAIN_EVENTS.VEHICLE_BREAKDOWN,
        aggregateType: 'vehicle',
        aggregateId: vehicleId,
        payload,
      },
      client
    );

    return { vehicle, log, eventId, payload };
  });

  await eventBus.publish(DOMAIN_EVENTS.VEHICLE_BREAKDOWN, result.payload, { eventId: result.eventId });

  const schedulingDispatch = await dispatchVehicleBreakdownToScheduling(
    {
      eventId: result.eventId,
      vehicleId,
      date: input.date,
      reason: input.reason,
      markVehicleStatus: 'BREAKDOWN',
    },
    rawToken
  );

  return {
    vehicle: result.vehicle,
    log: result.log,
    eventId: result.eventId,
    schedulingDispatch,
  };
}

/**
 * Trace a traffic fine timestamp against Scheduling lesson_slots to identify the driver.
 * Optionally records the FINE inside fleet.vehicle_logs attributed to that instructor & learner.
 */
export async function traceFine(query, actor, rawToken) {
  const vehicle = await repo.getVehicleById(query.vehicleId);
  if (!vehicle) throw new AppError(`Vehicle ${query.vehicleId} not found.`, 404, 'VEHICLE_NOT_FOUND');

  const traceResult = await traceFineViaScheduling(query.vehicleId, query.timestamp, rawToken);

  let recordedLog = null;
  if (query.record) {
    const driver = traceResult.driverRecord;
    const logDate = traceResult.istDate || todayInIst();
    recordedLog = await withTransaction(async (client) => {
      const log = await repo.insertVehicleLog(
        {
          vehicleId: query.vehicleId,
          logType: 'FINE',
          logDate,
          costInr: query.costInr || 0,
          description:
            query.description ||
            (driver
              ? `Traffic fine traced to ${driver.instructorName} / ${driver.learnerName}`
              : 'Traffic fine (no matching lesson slot)'),
          fineTimestamp: query.timestamp,
          attributedInstructorId: driver?.instructorId || null,
          attributedInstructorName: driver?.instructorName || null,
          attributedLearnerId: driver?.learnerId || null,
          attributedLearnerName: driver?.learnerName || null,
          createdBy: actor?.userId || 'SYSTEM',
        },
        client
      );
      await repo.insertOutboxEvent(
        {
          eventType: DOMAIN_EVENTS.FINE_ATTRIBUTED,
          aggregateType: 'vehicle_log',
          aggregateId: log.id,
          payload: { logId: log.id, vehicleId: query.vehicleId, costInr: query.costInr, driver },
        },
        client
      );
      return log;
    });
  }

  return {
    vehicle: { vehicle_id: vehicle.vehicle_id, label: vehicle.label, registration_no: vehicle.registration_no },
    trace: traceResult,
    recordedLog,
  };
}

export async function getFleetAlerts() {
  const today = todayInIst();
  const vehicles = await repo.listVehiclesWithCosts();
  const flagged = [];
  for (const v of vehicles) {
    const alerts = computeVehicleAlerts(v, today);
    if (alerts.length > 0) {
      flagged.push({
        vehicleId: v.vehicle_id,
        label: v.label,
        registrationNo: v.registration_no,
        vehicleType: v.vehicle_type,
        status: v.status,
        breakdownCount: v.breakdown_count,
        alerts,
      });
    }
  }
  return {
    checkedDate: today,
    totalFlaggedVehicles: flagged.length,
    vehicles: flagged,
  };
}
