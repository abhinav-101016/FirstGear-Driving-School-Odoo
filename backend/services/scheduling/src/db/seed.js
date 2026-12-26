import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, withTransaction } from '../config/db.js';
import { logger } from '../utils/logger.js';
import {
  addDays,
  generateLessonDates,
  parseTimeToMinutes,
  todayInIst,
} from '../modules/scheduling/time.utils.js';

const __filename = fileURLToPath(import.meta.url);

// 10 FirstGear instructors (Pune) with morning/evening/full shifts and female instructors
const INSTRUCTORS = [
  { id: 'INST-01', name: 'Rajesh Kulkarni', phone: '9822010001', gender: 'MALE', spec: 'CAR', shiftType: 'MORNING', start: '06:00', end: '13:00', pickup: true },
  { id: 'INST-02', name: 'Sneha Deshmukh', phone: '9822010002', gender: 'FEMALE', spec: 'BOTH', shiftType: 'MORNING', start: '06:00', end: '13:00', pickup: true },
  { id: 'INST-03', name: 'Vikram Pawar', phone: '9822010003', gender: 'MALE', spec: 'CAR', shiftType: 'MORNING', start: '06:00', end: '13:00', pickup: true },
  { id: 'INST-04', name: 'Priya Joshi', phone: '9822010004', gender: 'FEMALE', spec: 'CAR', shiftType: 'EVENING', start: '13:00', end: '20:00', pickup: true },
  { id: 'INST-05', name: 'Amit Shinde', phone: '9822010005', gender: 'MALE', spec: 'CAR', shiftType: 'EVENING', start: '13:00', end: '20:00', pickup: true },
  { id: 'INST-06', name: 'Neha Patwardhan', phone: '9822010006', gender: 'FEMALE', spec: 'SCOOTER', shiftType: 'MORNING', start: '06:00', end: '13:00', pickup: false },
  { id: 'INST-07', name: 'Suresh Jadhav', phone: '9822010007', gender: 'MALE', spec: 'BOTH', shiftType: 'FULL', start: '06:00', end: '20:00', pickup: true },
  { id: 'INST-08', name: 'Kiran Bhosale', phone: '9822010008', gender: 'MALE', spec: 'CAR', shiftType: 'EVENING', start: '13:00', end: '20:00', pickup: true },
  { id: 'INST-09', name: 'Anjali Gokhale', phone: '9822010009', gender: 'FEMALE', spec: 'SCOOTER', shiftType: 'EVENING', start: '13:00', end: '20:00', pickup: false },
  { id: 'INST-10', name: 'Mahesh Sawant', phone: '9822010010', gender: 'MALE', spec: 'CAR', shiftType: 'FULL', start: '06:00', end: '20:00', pickup: true },
];

// 12 dual-control cars + 6 scooters (matching FirstGear Pune fleet)
const VEHICLES = [
  ...Array.from({ length: 12 }, (_, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const regNum = 1001 + idx;
    const isAuto = idx >= 10;
    return {
      id: `CAR-${num}`,
      regNo: `MH-12-FG-${regNum}`,
      label: `Car ${idx + 1} (${isAuto ? 'i20 Auto' : idx % 2 === 0 ? 'Swift Dual-Control' : 'Alto Dual-Control'})`,
      type: 'CAR',
      transmission: isAuto ? 'AUTOMATIC' : 'MANUAL',
      dualControl: true,
      status: idx === 11 ? 'MAINTENANCE' : 'AVAILABLE', // Car 12 in garage for 7 AM rush realism
    };
  }),
  ...Array.from({ length: 6 }, (_, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const regNum = 2001 + idx;
    return {
      id: `SCT-${num}`,
      regNo: `MH-12-FG-${regNum}`,
      label: `Scooter ${idx + 1} (${idx % 2 === 0 ? 'Activa 6G' : 'Jupiter'})`,
      type: 'SCOOTER',
      transmission: 'AUTOMATIC',
      dualControl: false,
      status: 'AVAILABLE',
    };
  }),
];

export async function runSeed() {
  const today = todayInIst();

  await withTransaction(async (client) => {
    for (const inst of INSTRUCTORS) {
      await client.query(
        `
        INSERT INTO scheduling.instructor_shifts (
          instructor_id, instructor_name, phone, gender, vehicle_specialization,
          shift_type, shift_start, shift_end, shift_start_minute, shift_end_minute,
          home_pickup_capable, is_active
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,TRUE)
        ON CONFLICT (instructor_id) DO UPDATE SET
          instructor_name = EXCLUDED.instructor_name,
          phone = EXCLUDED.phone,
          gender = EXCLUDED.gender,
          vehicle_specialization = EXCLUDED.vehicle_specialization,
          shift_type = EXCLUDED.shift_type,
          shift_start = EXCLUDED.shift_start,
          shift_end = EXCLUDED.shift_end,
          shift_start_minute = EXCLUDED.shift_start_minute,
          shift_end_minute = EXCLUDED.shift_end_minute,
          home_pickup_capable = EXCLUDED.home_pickup_capable
        `,
        [
          inst.id,
          inst.name,
          inst.phone,
          inst.gender,
          inst.spec,
          inst.shiftType,
          inst.start,
          inst.end,
          parseTimeToMinutes(inst.start),
          parseTimeToMinutes(inst.end),
          inst.pickup,
        ]
      );
    }

    for (const veh of VEHICLES) {
      await client.query(
        `
        INSERT INTO scheduling.vehicles (
          vehicle_id, registration_no, label, vehicle_type, transmission,
          dual_control, status, is_active
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE)
        ON CONFLICT (vehicle_id) DO UPDATE SET
          label = EXCLUDED.label,
          vehicle_type = EXCLUDED.vehicle_type,
          transmission = EXCLUDED.transmission,
          dual_control = EXCLUDED.dual_control,
          status = EXCLUDED.status
        `,
        [
          veh.id,
          veh.regNo,
          veh.label,
          veh.type,
          veh.transmission,
          veh.dualControl,
          veh.status,
        ]
      );
    }

    // Seed sample active enrollments only when table is empty (idempotent)
    const { rows: existing } = await client.query('SELECT COUNT(*)::int AS cnt FROM scheduling.enrollments');
    if (existing[0].cnt > 0) {
      logger.info('Sample enrollments already exist, skipping enrollment seed.');
      return;
    }

    const sampleEnrollments = [
      {
        learnerId: 'LRN-1001',
        learnerName: 'Aarav Mehta (Child - Parent: Rohan Mehta)',
        courseType: 'CAR_PLUS_LICENCE',
        vehicleType: 'CAR',
        lessons: 20,
        duration: 45,
        theory: 2,
        sim: 4,
        instructorId: 'INST-01',
        vehicleId: 'CAR-07', // Classic "Car 7 won't start!" scenario
        startDate: today,
        startTime: '06:15',
        pickupRequired: true,
        pickupAddress: 'Kothrud, Near Karishma Society, Pune',
        preferFemale: false,
      },
      {
        learnerId: 'LRN-1002',
        learnerName: 'Ananya Sharma (Self)',
        courseType: 'CAR_LEARNER',
        vehicleType: 'CAR',
        lessons: 20,
        duration: 45,
        theory: 2,
        sim: 4,
        instructorId: 'INST-02',
        vehicleId: 'CAR-02',
        startDate: today,
        startTime: '07:00',
        pickupRequired: true,
        pickupAddress: 'Baner Road, Pancard Club, Pune',
        preferFemale: true,
      },
      {
        learnerId: 'LRN-1003',
        learnerName: 'Siddharth Rao (Self)',
        courseType: 'TWO_WHEELER',
        vehicleType: 'SCOOTER',
        lessons: 10,
        duration: 30,
        theory: 1,
        sim: 0,
        instructorId: 'INST-06',
        vehicleId: 'SCT-01',
        startDate: today,
        startTime: '07:00',
        pickupRequired: false,
        pickupAddress: null,
        preferFemale: false,
      },
      {
        learnerId: 'LRN-1004',
        learnerName: 'Meera Nair (Self)',
        courseType: 'CAR_PLUS_LICENCE',
        vehicleType: 'CAR',
        lessons: 20,
        duration: 45,
        theory: 2,
        sim: 4,
        instructorId: 'INST-04',
        vehicleId: 'CAR-04',
        startDate: addDays(today, -1),
        startTime: '17:00',
        pickupRequired: true,
        pickupAddress: 'Aundh, ITI Road, Pune',
        preferFemale: true,
      },
    ];

    for (const enr of sampleEnrollments) {
      const dates = generateLessonDates(enr.startDate, enr.lessons);
      const startMin = parseTimeToMinutes(enr.startTime);
      const endMin = startMin + enr.duration;
      const endTime = `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;

      const { rows: inserted } = await client.query(
        `
        INSERT INTO scheduling.enrollments (
          learner_id, learner_name, course_type, vehicle_type,
          total_lessons, completed_lessons, remaining_lessons,
          theory_sessions_total, simulator_sessions_total,
          primary_instructor_id, primary_vehicle_id,
          pickup_required, pickup_address, prefer_female_instructor,
          start_date, end_date, preferred_start_time, status, created_by
        )
        VALUES ($1,$2,$3,$4,$5,0,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'ACTIVE','SEED')
        RETURNING id
        `,
        [
          enr.learnerId,
          enr.learnerName,
          enr.courseType,
          enr.vehicleType,
          enr.lessons,
          enr.theory,
          enr.sim,
          enr.instructorId,
          enr.vehicleId,
          enr.pickupRequired,
          enr.pickupAddress,
          enr.preferFemale,
          dates[0],
          dates[dates.length - 1],
          enr.startTime,
        ]
      );

      const enrollmentId = inserted[0].id;
      const values = [];
      const placeholders = dates.map((d, i) => {
        const base = i * 16;
        values.push(
          enrollmentId,
          enr.learnerId,
          enr.learnerName,
          enr.instructorId,
          enr.vehicleId,
          'COURSE',
          enr.vehicleType,
          d,
          enr.startTime,
          endTime,
          startMin,
          endMin,
          enr.duration,
          i + 1,
          enr.pickupRequired,
          enr.pickupAddress
        );
        return `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5},$${base + 6},$${base + 7},$${base + 8},$${base + 9},$${base + 10},$${base + 11},$${base + 12},$${base + 13},$${base + 14},'SCHEDULED',$${base + 15},$${base + 16},'SEED')`;
      });

      await client.query(
        `
        INSERT INTO scheduling.lesson_slots (
          enrollment_id, learner_id, learner_name, instructor_id, vehicle_id,
          slot_type, vehicle_type, slot_date, start_time, end_time,
          start_minute, end_minute, duration_minutes, lesson_number, status,
          pickup_required, pickup_address, created_by
        )
        VALUES ${placeholders.join(',')}
        `,
        values
      );
    }

    logger.info('Seeded 10 instructors, 12 cars, 6 scooters, and 4 sample enrollments.');
  });
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  runSeed()
    .then(async () => {
      await pool.end();
      process.exit(0);
    })
    .catch(async (err) => {
      logger.error('Seed failed', { error: err.message, stack: err.stack });
      await pool.end();
      process.exit(1);
    });
}
