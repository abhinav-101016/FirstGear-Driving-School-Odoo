import { pool } from '../../config/db.js';

const exec = (client) => client || pool;

export async function listVehiclesWithCosts(client) {
  const { rows } = await exec(client).query(`
    SELECT v.*,
           COALESCE(SUM(CASE WHEN l.log_type = 'FUEL' THEN l.cost_inr ELSE 0 END), 0)::numeric AS fuel_cost_inr,
           COALESCE(SUM(CASE WHEN l.log_type IN ('SERVICE','REPAIR','BREAKDOWN') THEN l.cost_inr ELSE 0 END), 0)::numeric AS maintenance_cost_inr,
           COALESCE(SUM(CASE WHEN l.log_type = 'INSURANCE' THEN l.cost_inr ELSE 0 END), 0)::numeric AS insurance_cost_inr,
           COALESCE(SUM(CASE WHEN l.log_type = 'FINE' THEN l.cost_inr ELSE 0 END), 0)::numeric AS fine_cost_inr,
           COALESCE(SUM(l.cost_inr), 0)::numeric AS total_running_cost_inr,
           COUNT(l.id)::int AS log_count
    FROM fleet.vehicles v
    LEFT JOIN fleet.vehicle_logs l ON l.vehicle_id = v.vehicle_id
    GROUP BY v.vehicle_id
    ORDER BY v.vehicle_type ASC, v.vehicle_id ASC
  `);
  return rows;
}

export async function getVehicleById(vehicleId, client) {
  const { rows } = await exec(client).query(
    `SELECT * FROM fleet.vehicles WHERE vehicle_id = $1`,
    [vehicleId]
  );
  return rows[0] || null;
}

export async function getVehicleLogs(vehicleId, limit = 50, client) {
  const { rows } = await exec(client).query(
    `
    SELECT * FROM fleet.vehicle_logs
    WHERE vehicle_id = $1
    ORDER BY log_date DESC, created_at DESC
    LIMIT $2
    `,
    [vehicleId, limit]
  );
  return rows;
}

export async function insertVehicle(data, client) {
  const { rows } = await exec(client).query(
    `
    INSERT INTO fleet.vehicles (
      vehicle_id, registration_no, label, vehicle_type, make_model,
      transmission, dual_control, insurance_policy_no, insurance_expiry_date,
      puc_expiry_date, fitness_expiry_date, last_service_date, next_service_due_date,
      odometer_km, next_service_due_km
    )
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
    RETURNING *
    `,
    [
      data.vehicleId,
      data.registrationNo,
      data.label,
      data.vehicleType,
      data.makeModel || null,
      data.transmission,
      data.dualControl,
      data.insurancePolicyNo || null,
      data.insuranceExpiryDate || null,
      data.pucExpiryDate || null,
      data.fitnessExpiryDate || null,
      data.lastServiceDate || null,
      data.nextServiceDueDate || null,
      data.odometerKm || 0,
      data.nextServiceDueKm || null,
    ]
  );
  return rows[0];
}

export async function updateVehicle(vehicleId, fields, client) {
  const colMap = {
    label: 'label',
    status: 'status',
    insurancePolicyNo: 'insurance_policy_no',
    insuranceExpiryDate: 'insurance_expiry_date',
    pucExpiryDate: 'puc_expiry_date',
    fitnessExpiryDate: 'fitness_expiry_date',
    lastServiceDate: 'last_service_date',
    nextServiceDueDate: 'next_service_due_date',
    odometerKm: 'odometer_km',
    nextServiceDueKm: 'next_service_due_km',
  };

  const sets = [];
  const params = [vehicleId];
  for (const [key, col] of Object.entries(colMap)) {
    if (fields[key] !== undefined) {
      params.push(fields[key]);
      sets.push(`${col} = $${params.length}`);
    }
  }
  if (!sets.length) return getVehicleById(vehicleId, client);

  const { rows } = await exec(client).query(
    `UPDATE fleet.vehicles SET ${sets.join(', ')} WHERE vehicle_id = $1 RETURNING *`,
    params
  );
  return rows[0] || null;
}

export async function insertVehicleLog(data, client) {
  const { rows } = await exec(client).query(
    `
    INSERT INTO fleet.vehicle_logs (
      vehicle_id, log_type, log_date, odometer_km, fuel_liters, cost_inr,
      vendor_or_station, description, fine_timestamp,
      attributed_instructor_id, attributed_instructor_name,
      attributed_learner_id, attributed_learner_name, created_by
    )
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
    RETURNING *
    `,
    [
      data.vehicleId,
      data.logType,
      data.logDate,
      data.odometerKm ?? null,
      data.fuelLiters ?? null,
      data.costInr ?? 0,
      data.vendorOrStation || null,
      data.description || null,
      data.fineTimestamp || null,
      data.attributedInstructorId || null,
      data.attributedInstructorName || null,
      data.attributedLearnerId || null,
      data.attributedLearnerName || null,
      data.createdBy || null,
    ]
  );
  return rows[0];
}

export async function markVehicleBreakdown(vehicleId, client) {
  const { rows } = await exec(client).query(
    `
    UPDATE fleet.vehicles
    SET status = 'BREAKDOWN',
        breakdown_count = breakdown_count + 1
    WHERE vehicle_id = $1
    RETURNING *
    `,
    [vehicleId]
  );
  return rows[0] || null;
}

export async function insertOutboxEvent({ eventType, aggregateType, aggregateId, payload }, client) {
  const { rows } = await exec(client).query(
    `
    INSERT INTO fleet.outbox_events (event_type, aggregate_type, aggregate_id, payload)
    VALUES ($1,$2,$3,$4)
    RETURNING id
    `,
    [eventType, aggregateType, String(aggregateId), JSON.stringify(payload)]
  );
  return rows[0]?.id;
}

export async function listRecentOutbox(limit = 40, client) {
  const { rows } = await exec(client).query(
    `SELECT * FROM fleet.outbox_events ORDER BY created_at DESC LIMIT $1`,
    [limit]
  );
  return rows;
}
