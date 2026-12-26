import { withTransaction, pool } from '../config/db.js';
import { COURSES } from '../config/constants.js';

async function seed() {
  await withTransaction(async (client) => {
    const existingLeads = await client.query('SELECT COUNT(*)::int AS count FROM leads');
    if (existingLeads.rows[0].count > 0) {
      console.log('[Seed] Onboarding data already seeded. Skipping.');
      return;
    }

    // Sample Field Staff Evaluation (PASS)
    const evalRes = await client.query(
      `INSERT INTO instructor_evaluations (
         candidate_name, candidate_phone, candidate_email, vehicle_specialization,
         driving_skill_score, teaching_skill_score, traffic_rules_score, overall_score,
         result, remarks, evaluated_by, provisioned_user_id, credential_event_emitted
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,TRUE)
       RETURNING id`,
      [
        'Sunita Deshmukh',
        '9823011122',
        'sunita.deshmukh@firstgear.in',
        'CAR',
        92,
        88,
        94,
        91.33,
        'PASS',
        'Strong calm coaching style; ideal for nervous beginners and morning shift.',
        '00000000-0000-0000-0000-000000000002',
        '00000000-0000-0000-0000-000000000010',
      ]
    );

    await client.query(
      `INSERT INTO instructor_profiles (
         user_id, evaluation_id, full_name, phone, email, gender, address,
         licence_number, licence_expiry, experience_years, shift,
         vehicle_specialization, profile_complete, status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,TRUE,'ACTIVE')`,
      [
        '00000000-0000-0000-0000-000000000010',
        evalRes.rows[0].id,
        'Sunita Deshmukh',
        '9823011122',
        'sunita.deshmukh@firstgear.in',
        'FEMALE',
        'Kothrud, Pune',
        'MH12-2019-0045123',
        '2032-08-15',
        6,
        'MORNING',
        'CAR',
      ]
    );

    // Sample Pune Leads (from FirstGear scenario: scooter college student, nervous office worker, father enrolling 18yo son)
    await client.query(
      `INSERT INTO leads (
         full_name, phone, email, source, vehicle_type, interested_course,
         has_learners_licence, pickup_required, pickup_address, preferred_time_slot,
         female_instructor_pref, wants_trial, trial_status, registration_track, status, notes
       ) VALUES
       ('Rutuja Kulkarni', '9850012345', 'rutuja.k@example.com', 'PHONE', 'SCOOTER', 'TWO_WHEELER',
        FALSE, FALSE, NULL, '07:00-07:30', TRUE, FALSE, 'NOT_REQUESTED', 'SELF', 'NEW',
        'College student from Karve Nagar looking for morning scooter lessons.'),
       ('Amit Joshi', '9822098765', 'amit.joshi@example.com', 'WHATSAPP', 'CAR', 'CAR_PLUS_LICENCE',
        FALSE, TRUE, 'Baner Road, Pune', '07:00-07:45', FALSE, TRUE, 'SCHEDULED', 'SELF', 'TRIAL_SCHEDULED',
        'Office worker, nervous beginner; requested a trial lesson first.')`
    );

    // Sample Parent + Child Enrollment
    const parentRes = await client.query(
      `INSERT INTO parent_profiles (
         full_name, phone, email, relationship, billing_address, city, pincode, preferred_payment_mode
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING id`,
      [
        'Rajesh Patil',
        '9823044556',
        'rajesh.patil@example.com',
        'FATHER',
        'Flat 402, Shivajinagar, Pune',
        'Pune',
        '411005',
        'UPI',
      ]
    );

    await client.query(
      `INSERT INTO learner_profiles (
         learner_code, parent_profile_id, registration_track, full_name, phone, email,
         date_of_birth, gender, address, vehicle_type, course_code, course_fee_inr,
         has_learners_licence, pickup_required, pickup_address, preferred_time_slot,
         status
       ) VALUES ($1,$2,'PARENT_CHILD',$3,$4,$5,$6,'MALE',$7,'CAR','CAR_PLUS_LICENCE',$8,FALSE,TRUE,$7,'08:00-08:45','DOCS_PENDING')`,
      [
        `FG-${new Date().getFullYear()}-${String(1).padStart(4, '0')}`,
        parentRes.rows[0].id,
        'Aarav Patil',
        '9823044557',
        'aarav.patil@example.com',
        '2008-12-01',
        'Flat 402, Shivajinagar, Pune',
        COURSES.CAR_PLUS_LICENCE.feeInr,
      ]
    );
    await client.query(`SELECT setval('onboarding.learner_code_seq', 1, true)`);

    console.log('[Seed] Seeded Pune sample data into onboarding schema.');
  });
}

seed()
  .catch((err) => {
    console.error('[Seed] Failed:', err.message);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
