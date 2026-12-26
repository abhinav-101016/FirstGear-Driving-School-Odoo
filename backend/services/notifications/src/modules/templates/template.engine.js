/**
 * Compute exponential backoff delay (seconds) capped at 1 hour.
 */
export function computeBackoffSeconds(attemptNumber) {
  return Math.min(3600, Math.pow(2, Math.max(0, attemptNumber)) * 30);
}

/**
 * Interpolate {{variable}} placeholders in a template string safely.
 */
export function renderTemplate(template, variables = {}) {
  if (!template) return '';
  return String(template).replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key) => {
    const val = variables[key];
    return val !== undefined && val !== null ? String(val) : '';
  });
}

/**
 * Check whether a user preference allows sending on the given channel.
 */
export function isChannelAllowed(channel, prefs) {
  if (!prefs) return true;
  if (channel === 'SMS') return prefs.sms_opt_in !== false;
  if (channel === 'EMAIL') return prefs.email_opt_in !== false;
  if (channel === 'WHATSAPP') return prefs.whatsapp_opt_in !== false;
  if (channel === 'IN_APP') return prefs.in_app_opt_in !== false;
  return true;
}

/**
 * Map incoming FirstGear domain events to notification jobs & scheduled reminders.
 */
export function mapDomainEventToNotifications(event) {
  const { eventType, payload = {} } = event;
  const jobs = [];
  const reminders = [];

  switch (eventType) {
    case 'instructor.passed':
      jobs.push({
        channel: 'SMS',
        priority: 'HIGH',
        recipientId: payload.instructorId,
        recipientRole: 'INSTRUCTOR',
        recipientContact: payload.phone || payload.email || 'pending-phone',
        templateCode: 'INSTRUCTOR_CREDENTIALS',
        variables: {
          instructorName: payload.instructorName || 'Instructor',
          loginId: payload.loginId || payload.instructorId,
        },
      });
      break;

    case 'scheduling.enrollment.created': {
      jobs.push({
        channel: 'WHATSAPP',
        priority: 'NORMAL',
        recipientId: payload.learnerId,
        recipientRole: 'LEARNER',
        recipientContact: payload.learnerPhone || payload.learnerId || 'pending-phone',
        templateCode: 'ENROLLMENT_CONFIRMED',
        variables: {
          learnerName: payload.learnerName || 'Learner',
          courseType: payload.courseType,
          startDate: payload.startDate,
          startTime: payload.startTime,
          totalLessons: payload.totalLessons,
        },
      });
      jobs.push({
        channel: 'IN_APP',
        priority: 'NORMAL',
        recipientId: payload.learnerId,
        recipientRole: 'LEARNER',
        recipientContact: payload.learnerId || 'learner',
        subject: 'Course locked & scheduled',
        body: `Your ${payload.courseType} course (${payload.totalLessons} lessons) is confirmed starting ${payload.startDate} at ${payload.startTime}.`,
      });
      if (payload.parentUserId) {
        jobs.push({
          channel: 'IN_APP',
          priority: 'NORMAL',
          recipientId: payload.parentUserId,
          recipientRole: 'PARENT',
          recipientContact: payload.parentUserId,
          subject: `Course booked for ${payload.learnerName || 'your child'}`,
          body: `${payload.courseType} (${payload.totalLessons} lessons) locked starting ${payload.startDate} at ${payload.startTime}.`,
        });
        jobs.push({
          channel: 'WHATSAPP',
          priority: 'NORMAL',
          recipientId: payload.parentUserId,
          recipientRole: 'PARENT',
          recipientContact: payload.parentPhone || payload.parentUserId,
          templateCode: 'ENROLLMENT_CONFIRMED',
          variables: {
            learnerName: payload.learnerName || 'Learner',
            courseType: payload.courseType,
            startDate: payload.startDate,
            startTime: payload.startTime,
            totalLessons: payload.totalLessons,
          },
        });
      }
      if (payload.startDate && payload.startTime) {
        const firstLesson = new Date(`${payload.startDate}T${payload.startTime}:00+05:30`);
        if (!Number.isNaN(firstLesson.getTime())) {
          const sendAt = new Date(firstLesson.getTime() - 24 * 60 * 60 * 1000);
          reminders.push({
            reminderType: 'LESSON_DAY_BEFORE',
            referenceId: payload.enrollmentId || payload.learnerId,
            recipientId: payload.learnerId,
            recipientContact: payload.learnerPhone || payload.learnerId || 'pending-phone',
            channel: 'WHATSAPP',
            templateCode: 'DAY_BEFORE_LESSON_REMINDER',
            subject: 'Tomorrow driving lesson reminder',
            body: `Reminder: Your FirstGear lesson starts tomorrow (${payload.startDate}) at ${payload.startTime}. Please be ready 5 min early.`,
            payload,
            sendAt: sendAt > new Date() ? sendAt.toISOString() : new Date(Date.now() + 60000).toISOString(),
          });
        }
      }
      break;
    }

    case 'scheduling.slot.needs_substitute':
      jobs.push({
        channel: 'WHATSAPP',
        priority: 'HIGH',
        recipientId: payload.learnerId,
        recipientRole: 'LEARNER',
        recipientContact: payload.learnerPhone || payload.learnerId || 'pending-phone',
        templateCode: 'LESSON_DISRUPTION_ALERT',
        variables: {
          slotDate: payload.slotDate || '',
          startTime: payload.startTime || '',
          issue: payload.cause === 'VEHICLE_BREAKDOWN' ? 'vehicle breakdown' : 'instructor unavailability',
        },
      });
      break;

    case 'scheduling.slot.reassigned':
      jobs.push({
        channel: 'SMS',
        priority: 'HIGH',
        recipientId: payload.learnerId,
        recipientRole: 'LEARNER',
        recipientContact: payload.learnerPhone || payload.learnerId || 'pending-phone',
        templateCode: 'LESSON_REASSIGNED',
        variables: {
          slotDate: payload.slotDate || '',
          startTime: payload.startTime || '',
          newInstructorId: payload.newInstructorId || '',
          newVehicleId: payload.newVehicleId || '',
        },
      });
      break;

    case 'scheduling.slot.cancelled':
      jobs.push({
        channel: 'SMS',
        priority: 'NORMAL',
        recipientId: payload.learnerId,
        recipientRole: 'LEARNER',
        recipientContact: payload.learnerPhone || payload.learnerId || 'pending-phone',
        templateCode: 'LESSON_CANCELLED',
        variables: {
          slotDate: payload.slotDate || '',
          startTime: payload.startTime || '',
          cancelOutcome: payload.isLateCancel
            ? 'Late cancel (<3h): 1 lesson deducted from quota.'
            : 'Free cancel: slot released without deduction.',
        },
      });
      break;

    case 'billing.payment.recorded':
      jobs.push({
        channel: 'EMAIL',
        priority: 'NORMAL',
        recipientId: payload.learnerId,
        recipientRole: 'PAYER',
        recipientContact: payload.payerEmail || payload.learnerId || 'pending-email',
        templateCode: 'PAYMENT_RECEIPT',
        variables: {
          amountInr: payload.schoolFeeInr ?? payload.amountInr ?? 0,
          govtFeeInr: payload.govtFeeInr ?? 0,
          method: payload.method || 'UPI',
        },
      });
      break;

    case 'fleet.vehicle.breakdown':
      jobs.push({
        channel: 'IN_APP',
        priority: 'HIGH',
        recipientId: 'ADM-01',
        recipientRole: 'ADMIN',
        recipientContact: 'ADM-01',
        templateCode: 'VEHICLE_BREAKDOWN_OPS',
        variables: {
          vehicleId: payload.vehicleId || '',
          date: payload.date || '',
          reason: payload.reason || 'Breakdown reported',
          breakdownCount: payload.breakdownCount ?? 1,
        },
      });
      break;

    case 'fleet.rto.stage_updated': {
      if (payload.llExpiryDate && !['TEST_PASSED', 'DL_ISSUED'].includes(payload.stage)) {
        const contact = payload.learnerPhone || payload.learnerId || 'pending-phone';
        const name = payload.learnerName || 'Learner';
        const schedule = [
          {
            offsetDays: -2,
            type: 'RTO_LL_EXPIRY_2_DAYS',
            subject: 'LL expires in 2 days',
            body: `Reminder for ${name}: your Learner Licence expires on ${payload.llExpiryDate} (in 2 days).`,
          },
          {
            offsetDays: 0,
            type: 'RTO_LL_EXPIRY_TODAY',
            subject: 'LL expires today',
            body: `Urgent for ${name}: your Learner Licence expires today (${payload.llExpiryDate}).`,
          },
        ];

        for (const item of schedule) {
          const base = new Date(`${payload.llExpiryDate}T09:00:00+05:30`);
          base.setUTCDate(base.getUTCDate() + item.offsetDays);
          reminders.push({
            reminderType: item.type,
            referenceId: payload.applicationId || payload.learnerId,
            recipientId: payload.learnerId,
            recipientContact: contact,
            channel: 'WHATSAPP',
            subject: item.subject,
            body: item.body,
            payload,
            sendAt: (base > new Date() ? base : new Date(Date.now() + 60000)).toISOString(),
          });
        }
      }
      break;
    }

    case 'rto.test_passed':
    case 'fleet.rto.test_passed': {
      const nextLabel =
        payload.courseType === 'TWO_WHEELER'
          ? 'Car Learner (₹7,500) or Car + Licence (₹10,500)'
          : 'Refresher (₹700/lesson)';
      const body = `Congrats ${payload.learnerName || ''}! You passed your driving test. Please leave a quick 1–5 star review in FirstGear — next step: ${nextLabel}.`;
      jobs.push({
        channel: 'IN_APP',
        priority: 'NORMAL',
        recipientId: payload.learnerId,
        recipientRole: 'LEARNER',
        recipientContact: payload.learnerId || 'learner',
        subject: 'Congratulations — driving test passed!',
        body,
      });
      jobs.push({
        channel: 'WHATSAPP',
        priority: 'NORMAL',
        recipientId: payload.learnerId,
        recipientRole: 'LEARNER',
        recipientContact: payload.learnerPhone || payload.learnerId || 'pending-phone',
        templateCode: 'RTO_PASS_REVIEW_UPSELL',
        variables: { nextCourseOffered: nextLabel },
      });
      if (payload.parentUserId) {
        jobs.push({
          channel: 'IN_APP',
          priority: 'NORMAL',
          recipientId: payload.parentUserId,
          recipientRole: 'PARENT',
          recipientContact: payload.parentUserId,
          subject: `${payload.learnerName || 'Your child'} passed the driving test!`,
          body,
        });
        jobs.push({
          channel: 'WHATSAPP',
          priority: 'NORMAL',
          recipientId: payload.parentUserId,
          recipientRole: 'PARENT',
          recipientContact: payload.parentPhone || payload.parentUserId,
          templateCode: 'RTO_PASS_REVIEW_UPSELL',
          variables: { nextCourseOffered: nextLabel },
        });
      }
      break;
    }

    case 'rto.test_failed':
    case 'fleet.rto.test_failed': {
      const extraCount = payload.extraLessonsRecommended || 3;
      const body = `Driving test not cleared? Book an extra practice lesson (₹450; ${extraCount} recommended) and request a new RTO retest date from your FirstGear console.`;
      jobs.push({
        channel: 'IN_APP',
        priority: 'HIGH',
        recipientId: payload.learnerId,
        recipientRole: 'LEARNER',
        recipientContact: payload.learnerId || 'learner',
        subject: 'Action needed: book extra lessons & retest',
        body,
      });
      jobs.push({
        channel: 'WHATSAPP',
        priority: 'NORMAL',
        recipientId: payload.learnerId,
        recipientRole: 'LEARNER',
        recipientContact: payload.learnerPhone || payload.learnerId || 'pending-phone',
        templateCode: 'RTO_FAIL_RETEST_PROMPT',
        variables: { extraLessons: extraCount },
      });
      if (payload.parentUserId) {
        jobs.push({
          channel: 'IN_APP',
          priority: 'HIGH',
          recipientId: payload.parentUserId,
          recipientRole: 'PARENT',
          recipientContact: payload.parentUserId,
          subject: `Retest needed for ${payload.learnerName || 'your child'}`,
          body,
        });
        jobs.push({
          channel: 'WHATSAPP',
          priority: 'NORMAL',
          recipientId: payload.parentUserId,
          recipientRole: 'PARENT',
          recipientContact: payload.parentPhone || payload.parentUserId,
          templateCode: 'RTO_FAIL_RETEST_PROMPT',
          variables: { extraLessons: extraCount },
        });
      }
      break;
    }

    default:
      break;
  }

  return { jobs, reminders };
}

export const DEFAULT_TEMPLATES = Object.freeze([
  {
    templateCode: 'INSTRUCTOR_CREDENTIALS',
    channel: 'SMS',
    subject: 'Welcome to FirstGear Driving School',
    bodyTemplate: 'Congrats {{instructorName}}! Your FirstGear login ID is {{loginId}}. Sign in to change your password and complete your profile.',
    variables: ['instructorName', 'loginId'],
  },
  {
    templateCode: 'ENROLLMENT_CONFIRMED',
    channel: 'WHATSAPP',
    subject: 'Enrollment confirmed',
    bodyTemplate: 'Welcome {{learnerName}}! Your {{courseType}} course ({{totalLessons}} lessons) starts on {{startDate}} at {{startTime}}.',
    variables: ['learnerName', 'courseType', 'totalLessons', 'startDate', 'startTime'],
  },
  {
    templateCode: 'DAY_BEFORE_LESSON_REMINDER',
    channel: 'WHATSAPP',
    subject: 'Lesson tomorrow reminder',
    bodyTemplate: 'Reminder: Your FirstGear driving lesson is tomorrow ({{startDate}}) at {{startTime}}. See you on time!',
    variables: ['startDate', 'startTime'],
  },
  {
    templateCode: 'LESSON_DISRUPTION_ALERT',
    channel: 'WHATSAPP',
    subject: 'Lesson update',
    bodyTemplate: 'FirstGear alert: Your lesson on {{slotDate}} at {{startTime}} was impacted by {{issue}}. Our office is assigning a replacement now.',
    variables: ['slotDate', 'startTime', 'issue'],
  },
  {
    templateCode: 'LESSON_REASSIGNED',
    channel: 'SMS',
    subject: 'Lesson reassigned',
    bodyTemplate: 'Update: Your {{slotDate}} {{startTime}} lesson is now assigned to instructor {{newInstructorId}} with vehicle {{newVehicleId}}.',
    variables: ['slotDate', 'startTime', 'newInstructorId', 'newVehicleId'],
  },
  {
    templateCode: 'LESSON_CANCELLED',
    channel: 'SMS',
    subject: 'Lesson cancellation update',
    bodyTemplate: 'Your lesson on {{slotDate}} at {{startTime}} is cancelled. {{cancelOutcome}}',
    variables: ['slotDate', 'startTime', 'cancelOutcome'],
  },
  {
    templateCode: 'PAYMENT_RECEIPT',
    channel: 'EMAIL',
    subject: 'FirstGear GST Payment Receipt',
    bodyTemplate: 'We received INR {{amountInr}} (school fee) + INR {{govtFeeInr}} (govt RTO fee) via {{method}}. Thank you!',
    variables: ['amountInr', 'govtFeeInr', 'method'],
  },
  {
    templateCode: 'VEHICLE_BREAKDOWN_OPS',
    channel: 'IN_APP',
    subject: 'Vehicle Breakdown Alert',
    bodyTemplate: 'Vehicle {{vehicleId}} broke down on {{date}}: {{reason}}. Total breakdowns: {{breakdownCount}}.',
    variables: ['vehicleId', 'date', 'reason', 'breakdownCount'],
  },
  {
    templateCode: 'RTO_PASS_REVIEW_UPSELL',
    channel: 'WHATSAPP',
    subject: 'Congrats on passing your RTO test!',
    bodyTemplate: 'Congratulations on passing your driving test! Please share a quick review of FirstGear — and ask us about {{nextCourseOffered}}!',
    variables: ['nextCourseOffered'],
  },
  {
    templateCode: 'RTO_FAIL_RETEST_PROMPT',
    channel: 'SMS',
    subject: 'Extra lessons recommended',
    bodyTemplate: 'Keep going! We recommend {{extraLessons}} extra practice lessons before booking your RTO retest date. Call FirstGear office.',
    variables: ['extraLessons'],
  },
]);
