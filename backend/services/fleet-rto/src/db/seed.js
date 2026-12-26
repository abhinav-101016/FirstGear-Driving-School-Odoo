import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, withTransaction } from '../config/db.js';
import { logger } from '../utils/logger.js';
import { addDays, computeLLDates, todayInIst } from '../modules/rto/rto.rules.js';

const __filename = fileURLToPath(import.meta.url);

const MOCK_QUESTIONS = [
  {
    category: 'ROAD_SIGNS',
    question: 'What does a red octagonal road sign mean?',
    options: ['Give Way', 'STOP completely', 'No Parking', 'Speed Limit'],
    correct: 1,
    explanation: 'An octagonal red sign is the mandatory STOP sign.',
  },
  {
    category: 'ROAD_SIGNS',
    question: 'An inverted red-bordered triangle sign instructs drivers to:',
    options: ['Overtake carefully', 'Give Way to traffic on main road', 'Sound horn continuously', 'No entry'],
    correct: 1,
    explanation: 'Inverted triangle means Give Way / Yield to cross or main-road traffic.',
  },
  {
    category: 'TRAFFIC_RULES',
    question: 'On a two-way road without lane markings, which side must you keep to in India?',
    options: ['Right side', 'Center', 'Left side', 'Either side'],
    correct: 2,
    explanation: 'India follows left-hand traffic rules.',
  },
  {
    category: 'RTO_RULES',
    question: 'How long must a Learner Licence (LL) holder wait before taking the permanent driving test?',
    options: ['7 days', '15 days', 'At least 30 days', '60 days'],
    correct: 2,
    explanation: 'Under Motor Vehicles rules, you must hold an LL for at least 30 days before the DL test.',
  },
  {
    category: 'RTO_RULES',
    question: 'How long is an Indian Learner Licence (LL) valid?',
    options: ['3 months', '6 months', '1 year', '2 years'],
    correct: 1,
    explanation: 'A Learner Licence expires 6 months after issue.',
  },
  {
    category: 'SAFETY',
    question: 'When approaching a pedestrian crossing (zebra crossing), you must:',
    options: ['Accelerate past quickly', 'Slow down and stop to let pedestrians cross', 'Flash high beams and keep moving', 'Honk loudly'],
    correct: 1,
    explanation: 'Pedestrians have right of way at zebra crossings.',
  },
  {
    category: 'TRAFFIC_RULES',
    question: 'What does a flashing amber/yellow traffic signal indicate?',
    options: ['Stop immediately', 'Proceed only when green', 'Slow down and proceed with caution', 'U-turn permitted'],
    correct: 2,
    explanation: 'Flashing amber warns drivers to slow down and watch for cross traffic/pedestrians.',
  },
  {
    category: 'TRAFFIC_RULES',
    question: 'Which lane is generally used for overtaking on a multi-lane Indian highway?',
    options: ['Left-most lane', 'Right side of the vehicle ahead', 'Road shoulder', 'Service lane'],
    correct: 1,
    explanation: 'Always overtake from the right side after signalling.',
  },
  {
    category: 'ROAD_SIGNS',
    question: 'A circular sign with blue background and a white left arrow indicates:',
    options: ['No left turn', 'Compulsory turn left', 'Left curve ahead', 'Parking on left'],
    correct: 1,
    explanation: 'Blue circular signs are mandatory signs; a left arrow means compulsory turn left.',
  },
  {
    category: 'SAFETY',
    question: 'When driving uphill behind another vehicle on a steep slope, you should:',
    options: ['Tailgate closely', 'Maintain safe extra distance in case of rollback', 'Switch to neutral', 'Use hazard lights only'],
    correct: 1,
    explanation: 'Leaving space prevents collisions if the vehicle ahead rolls back during hill start.',
  },
  {
    category: 'RTO_RULES',
    question: 'Which vehicle documents must be carried (or shown digitally via DigiLocker/mParivahan)?',
    options: ['Only Driving Licence', 'RC, Insurance, PUC, and Driving Licence', 'Only Aadhaar Card', 'Only fuel receipt'],
    correct: 1,
    explanation: 'Valid DL, RC, Insurance, and PUC certificates are mandatory.',
  },
  {
    category: 'SAFETY',
    question: 'When you hear an approaching ambulance siren behind you, what should you do?',
    options: ['Race ahead of it', 'Give way by moving safely to the left', 'Stop in the middle of the road', 'Turn on high beam'],
    correct: 1,
    explanation: 'Emergency vehicles have unconditional right of way.',
  },
  {
    category: 'TRAFFIC_RULES',
    question: 'When are you NOT allowed to overtake another vehicle?',
    options: ['On a clear straight highway', 'Near a blind curve, bridge, or pedestrian crossing', 'When lane is dashed', 'After checking mirrors'],
    correct: 1,
    explanation: 'Never overtake at blind turns, hills, bridges, or zebra crossings.',
  },
  {
    category: 'ROAD_SIGNS',
    question: 'A red triangle warning sign with a wavy/zig-zag symbol means:',
    options: ['Slippery road', 'Steep descent', 'School zone', 'Railway crossing'],
    correct: 0,
    explanation: 'Warning triangles alert drivers to hazards like slippery surfaces ahead.',
  },
  {
    category: 'SAFETY',
    question: 'What is the legal blood alcohol limit for driving in India under Section 185 MV Act?',
    options: ['30 mg per 100 ml of blood', '80 mg per 100 ml of blood', '100 mg per 100 ml of blood', '50 mg per 100 ml of blood'],
    correct: 0,
    explanation: 'Exceeding 30 mg alcohol per 100 ml of blood is a punishable offence.',
  },
];

export async function runSeed() {
  const today = todayInIst();

  await withTransaction(async (client) => {
    // 12 dual-control cars + 6 scooters matching Scheduling seed
    for (let i = 0; i < 12; i += 1) {
      const num = String(i + 1).padStart(2, '0');
      const isAuto = i >= 10;
      const isCar7 = i === 6; // "Car 7 won't start!" repeat-breakdown example
      const isCar3 = i === 2; // Due for service soon
      await client.query(
        `
        INSERT INTO fleet.vehicles (
          vehicle_id, registration_no, label, vehicle_type, make_model,
          transmission, dual_control, status, insurance_policy_no,
          insurance_expiry_date, puc_expiry_date, fitness_expiry_date,
          last_service_date, next_service_due_date, odometer_km, next_service_due_km,
          breakdown_count
        )
        VALUES ($1,$2,$3,'CAR',$4,$5,TRUE,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
        ON CONFLICT (vehicle_id) DO NOTHING
        `,
        [
          `CAR-${num}`,
          `MH-12-FG-${1001 + i}`,
          `Car ${i + 1} (${isAuto ? 'i20 Auto' : i % 2 === 0 ? 'Swift Dual-Control' : 'Alto Dual-Control'})`,
          isAuto ? 'Hyundai i20 IVT' : i % 2 === 0 ? 'Maruti Swift' : 'Maruti Alto K10',
          isAuto ? 'AUTOMATIC' : 'MANUAL',
          i === 11 ? 'MAINTENANCE' : 'AVAILABLE',
          `POL-CAR-${1001 + i}`,
          addDays(today, isCar7 ? 24 : 180 + i * 10),
          addDays(today, 90 + i * 5),
          addDays(today, 300),
          addDays(today, -120),
          addDays(today, isCar3 ? 5 : 60),
          22000 + i * 1500,
          isCar3 ? 22000 + i * 1500 + 250 : 27000 + i * 1500,
          isCar7 ? 3 : i === 11 ? 2 : 0,
        ]
      );
    }

    for (let i = 0; i < 6; i += 1) {
      const num = String(i + 1).padStart(2, '0');
      const isScooter2 = i === 1; // "a scooter's insurance runs out next week"
      await client.query(
        `
        INSERT INTO fleet.vehicles (
          vehicle_id, registration_no, label, vehicle_type, make_model,
          transmission, dual_control, status, insurance_policy_no,
          insurance_expiry_date, puc_expiry_date, last_service_date,
          next_service_due_date, odometer_km, next_service_due_km, breakdown_count
        )
        VALUES ($1,$2,$3,'SCOOTER',$4,'AUTOMATIC',FALSE,'AVAILABLE',$5,$6,$7,$8,$9,$10,$11,0)
        ON CONFLICT (vehicle_id) DO NOTHING
        `,
        [
          `SCT-${num}`,
          `MH-12-FG-${2001 + i}`,
          `Scooter ${i + 1} (${i % 2 === 0 ? 'Activa 6G' : 'Jupiter'})`,
          i % 2 === 0 ? 'Honda Activa 6G' : 'TVS Jupiter',
          `POL-SCT-${2001 + i}`,
          addDays(today, isScooter2 ? 7 : 150 + i * 15),
          addDays(today, 120),
          addDays(today, -60),
          addDays(today, 45),
          9000 + i * 800,
          12000 + i * 800,
        ]
      );
    }

    // Sample vehicle logs (idempotent check)
    const { rows: logCount } = await client.query('SELECT COUNT(*)::int AS cnt FROM fleet.vehicle_logs');
    if (logCount[0].cnt === 0) {
      await client.query(
        `
        INSERT INTO fleet.vehicle_logs (vehicle_id, log_type, log_date, odometer_km, fuel_liters, cost_inr, vendor_or_station, description, created_by)
        VALUES
          ('CAR-07', 'BREAKDOWN', $1, 31020, NULL, 2400, 'Kothrud Garage', 'Starter motor relay failed', 'SEED'),
          ('CAR-07', 'BREAKDOWN', $2, 30910, NULL, 1800, 'Kothrud Garage', 'Battery terminal corrosion', 'SEED'),
          ('CAR-07', 'FUEL', $3, 30850, 32.5, 3412.50, 'HP Petrol Pump Baner', 'Full tank refill', 'SEED'),
          ('CAR-02', 'FUEL', $3, 23400, 28.0, 2940.00, 'IndianOil Aundh', 'Regular petrol', 'SEED'),
          ('CAR-03', 'SERVICE', $4, 24800, NULL, 4200, 'FirstGear Partner Workshop', '10k km periodic service & clutch check', 'SEED'),
          ('SCT-01', 'FUEL', $3, 9020, 4.5, 472.50, 'BPCL Shivajinagar', 'Scooter refill', 'SEED')
        `,
        [addDays(today, -12), addDays(today, -30), addDays(today, -3), addDays(today, -110)]
      );
    }

    // Seed mock test question bank
    const { rows: qCount } = await client.query('SELECT COUNT(*)::int AS cnt FROM fleet.mock_test_questions');
    if (qCount[0].cnt === 0) {
      for (const q of MOCK_QUESTIONS) {
        await client.query(
          `
          INSERT INTO fleet.mock_test_questions (category, question_text, options, correct_index, explanation)
          VALUES ($1,$2,$3::jsonb,$4,$5)
          `,
          [q.category, q.question, JSON.stringify(q.options), q.correct, q.explanation]
        );
      }
    }

    // Seed sample Lesson 12/20 progress ("Steering is fine, but reverse parking & hill start still go wrong")
    const { rows: pCount } = await client.query('SELECT COUNT(*)::int AS cnt FROM fleet.lesson_progress');
    if (pCount[0].cnt === 0) {
      await client.query(
        `
        INSERT INTO fleet.lesson_progress (
          slot_id, learner_id, learner_name, instructor_id, instructor_name,
          lesson_date, lesson_number, skills, overall_rating, notes, next_focus_areas
        )
        VALUES ($1,$2,$3,$4,$5,$6,12,$7::jsonb,3,$8,$9::text[])
        `,
        [
          'SLOT-DEMO-LRN1001-12',
          'LRN-1001',
          'Aarav Mehta (Child - Parent: Rohan Mehta)',
          'INST-01',
          'Rajesh Kulkarni',
          addDays(today, -1),
          JSON.stringify([
            { skill: 'steering', rating: 4, status: 'CONFIDENT', note: 'Smooth lane turns' },
            { skill: 'clutch_brake', rating: 3, status: 'PRACTICING', note: 'Better modulation in traffic' },
            { skill: 'reverse_parking', rating: 2, status: 'NEEDS_WORK', note: 'Struggles with mirror reference angle' },
            { skill: 'hill_start', rating: 2, status: 'NEEDS_WORK', note: 'Stalled twice on slope' },
          ]),
          'Steady progress overall. Needs focused drills on reverse parking and hill start before test.',
          ['reverse_parking', 'hill_start'],
        ]
      );
    }

    // Seed sample RTO applications (showing 30-day wait, eligible for test, and expiring LL!)
    const { rows: rCount } = await client.query('SELECT COUNT(*)::int AS cnt FROM fleet.rto_applications');
    if (rCount[0].cnt === 0) {
      const apps = [
        {
          learnerId: 'LRN-1001',
          learnerName: 'Aarav Mehta',
          courseType: 'CAR_PLUS_LICENCE',
          vehicleType: 'CAR',
          stage: 'WAITING_30_DAYS',
          docsVerified: true,
          llNo: 'MH12/LL/2026/1001',
          llIssued: addDays(today, -18), // 12 more days to wait before 30-day test!
          vehicle: 'CAR-07',
        },
        {
          learnerId: 'LRN-1002',
          learnerName: 'Ananya Sharma',
          courseType: 'CAR_LEARNER',
          vehicleType: 'CAR',
          stage: 'LL_ISSUED',
          docsVerified: true,
          llNo: 'MH12/LL/2026/1002',
          llIssued: addDays(today, -162), // LL expires in ~20 days! Alert fires!
          vehicle: 'CAR-02',
        },
        {
          learnerId: 'LRN-1004',
          learnerName: 'Meera Nair',
          courseType: 'CAR_PLUS_LICENCE',
          vehicleType: 'CAR',
          stage: 'LL_ISSUED',
          docsVerified: true,
          llNo: 'MH12/LL/2026/1004',
          llIssued: addDays(today, -45), // Past 30 days, ready to book driving test!
          vehicle: 'CAR-04',
        },
      ];
      for (const a of apps) {
        const llDates = computeLLDates(a.llIssued);
        await client.query(
          `
          INSERT INTO fleet.rto_applications (
            learner_id, learner_name, course_type, vehicle_type, stage, docs_verified,
            ll_number, ll_issued_date, earliest_test_date, ll_expiry_date,
            practiced_vehicle_id, test_day_vehicle_id
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)
          `,
          [
            a.learnerId, a.learnerName, a.courseType, a.vehicleType, a.stage,
            a.docsVerified, a.llNo, a.llIssued, llDates.earliestTestDate,
            llDates.llExpiryDate, a.vehicle,
          ]
        );
      }
    }

    logger.info('Seeded 12 cars, 6 scooters, fuel/breakdown logs, 15 mock-test questions, progress & RTO records.');
  });
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  runSeed()
    .then(async () => {
      await pool.end();
      process.exit(0);
    })
    .catch(async (err) => {
      logger.error('Fleet seed failed', { error: err.message });
      await pool.end();
      process.exit(1);
    });
}
