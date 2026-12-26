/**
 * Compute exponential backoff delay in seconds for notification retries.
 */
export function computeRetryDelaySeconds(attempts) {
  return Math.min(3600, Math.pow(2, Math.max(0, attempts)) * 30);
}

/**
 * Build templated async notification payloads from domain events.
 * Returns an array (possibly empty) of notification rows to enqueue.
 */
export function buildNotificationsForEvent(event) {
  const { eventType, payload = {} } = event;

  switch (eventType) {
    case 'instructor.passed':
      return [
        {
          channel: 'SMS',
          recipientId: payload.instructorId || null,
          recipientContact: payload.phone || payload.email || 'pending-contact',
          templateCode: 'INSTRUCTOR_CREDENTIALS',
          subject: 'Welcome to FirstGear Driving School',
          body: `Congrats ${payload.instructorName || 'Instructor'}! Your FirstGear login ID is ${payload.loginId || payload.instructorId}. Please sign in and complete your profile.`,
        },
      ];

    case 'scheduling.slot.needs_substitute':
      return [
        {
          channel: 'WHATSAPP',
          recipientId: payload.learnerId || null,
          recipientContact: payload.learnerContact || payload.learnerId || 'pending-contact',
          templateCode: 'LESSON_DISRUPTION_ALERT',
          subject: 'Important update on your driving lesson',
          body: `FirstGear alert: Your lesson on ${payload.slotDate || ''} at ${payload.startTime || ''} needs a ${payload.cause === 'VEHICLE_BREAKDOWN' ? 'replacement vehicle' : 'substitute instructor'}. Our office is reassigning it right away.`,
        },
      ];

    case 'scheduling.slot.reassigned':
      return [
        {
          channel: 'SMS',
          recipientId: payload.learnerId || null,
          recipientContact: payload.learnerContact || payload.learnerId || 'pending-contact',
          templateCode: 'LESSON_REASSIGNED',
          subject: 'Lesson reassigned',
          body: `Update: Your ${payload.slotDate || ''} ${payload.startTime || ''} lesson has been moved to instructor ${payload.newInstructorId} / vehicle ${payload.newVehicleId}.`,
        },
      ];

    case 'fleet.vehicle.breakdown':
      return [
        {
          channel: 'IN_APP',
          recipientId: 'ADMIN',
          recipientContact: 'ops-desk@firstgear.pune',
          templateCode: 'VEHICLE_BREAKDOWN_OPS',
          subject: `Breakdown: ${payload.vehicleId}`,
          body: `${payload.label || payload.vehicleId} reported breakdown on ${payload.date || ''}: ${payload.reason || 'Unknown'}. Total breakdowns: ${payload.breakdownCount ?? 1}.`,
        },
      ];

    case 'fleet.rto.test_passed':
      return [
        {
          channel: 'WHATSAPP',
          recipientId: payload.learnerId || null,
          recipientContact: payload.learnerContact || payload.learnerId || 'pending-contact',
          templateCode: 'RTO_PASS_REVIEW_UPSELL',
          subject: 'Congratulations on passing your driving test!',
          body: `Congratulations! You passed your RTO driving test. Please share a quick review of FirstGear — and ask about our next course (${payload.nextCourseOffered || 'REFRESHER'})!`,
        },
      ];

    case 'fleet.rto.test_failed':
      return [
        {
          channel: 'SMS',
          recipientId: payload.learnerId || null,
          recipientContact: payload.learnerContact || payload.learnerId || 'pending-contact',
          templateCode: 'RTO_FAIL_RETEST_PROMPT',
          subject: 'Keep going — extra lessons recommended',
          body: `Don't worry! We recommend ${payload.extraLessonsRecommended || 3} focused extra lessons before your next RTO retest date. Call FirstGear office to book.`,
        },
      ];

    default:
      return [];
  }
}
