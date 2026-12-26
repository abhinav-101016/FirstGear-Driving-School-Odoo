export async function generateLearnerCode(client) {
  const res = await client.query(`SELECT nextval('onboarding.learner_code_seq') AS seq`);
  const seq = String(res.rows[0].seq).padStart(4, '0');
  const year = new Date().getFullYear();
  return `FG-${year}-${seq}`;
}

export async function insertParentProfile(client, data, userId = null) {
  const res = await client.query(
    `INSERT INTO parent_profiles (
       user_id, full_name, phone, email, relationship,
       billing_address, city, pincode, gst_number, preferred_payment_mode
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     RETURNING *`,
    [
      userId,
      data.fullName,
      data.phone,
      data.email || null,
      data.relationship || 'PARENT',
      data.billingAddress,
      data.city || 'Pune',
      data.pincode || null,
      data.gstNumber || null,
      data.preferredPaymentMode || null,
    ]
  );
  return res.rows[0];
}

export async function insertLearnerProfile(client, data) {
  const learnerCode = await generateLearnerCode(client);
  const res = await client.query(
    `INSERT INTO learner_profiles (
       learner_code, user_id, lead_id, parent_profile_id, registration_track,
       full_name, phone, email, date_of_birth, gender, address,
       vehicle_type, course_code, course_fee_inr,
       has_learners_licence, ll_number, ll_issue_date,
       pickup_required, pickup_address, preferred_time_slot, female_instructor_pref,
       status, created_by
     ) VALUES (
       $1,$2,$3,$4,$5,
       $6,$7,$8,$9,$10,$11,
       $12,$13,$14,
       $15,$16,$17,
       $18,$19,$20,$21,
       'DOCS_PENDING',$22
     )
     RETURNING *`,
    [
      learnerCode,
      data.userId || null,
      data.leadId || null,
      data.parentProfileId || null,
      data.registrationTrack,
      data.fullName,
      data.phone,
      data.email || null,
      data.dateOfBirth || null,
      data.gender || null,
      data.address || null,
      data.vehicleType,
      data.courseCode,
      data.courseFeeInr,
      Boolean(data.hasLearnersLicence),
      data.llNumber || null,
      data.llIssueDate || null,
      Boolean(data.pickupRequired),
      data.pickupAddress || null,
      data.preferredTimeSlot || null,
      Boolean(data.femaleInstructorPref),
      data.createdBy || null,
    ]
  );
  return res.rows[0];
}
