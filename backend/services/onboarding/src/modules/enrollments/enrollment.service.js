import { withTransaction } from '../../config/db.js';
import { COURSES, EVENTS, ROLES } from '../../config/constants.js';
import { AppError } from '../../middleware/error.middleware.js';
import { enqueueOutboxEvent, dispatchOutboxEvent } from '../../events/eventBus.js';
import * as enrollmentRepo from './enrollment.repo.js';
import * as leadRepo from '../leads/lead.repo.js';

export function resolveCourse(courseCode) {
  const course = COURSES[courseCode];
  if (!course) {
    throw new AppError(400, `Unsupported courseCode: ${courseCode}`, 'INVALID_COURSE');
  }
  return course;
}

export async function registerSelf(input, currentUser) {
  const course = resolveCourse(input.courseCode);
  const createdBy = currentUser?.userId || null;

  const { learner, outboxEvent } = await withTransaction(async (client) => {
    const saved = await enrollmentRepo.insertLearnerProfile(client, {
      ...input,
      userId: currentUser?.role === ROLES.SELF ? currentUser.userId : null,
      registrationTrack: 'SELF',
      courseCode: course.code,
      courseFeeInr: course.feeInr,
      createdBy,
    });

    if (input.leadId) {
      await leadRepo.markLeadConverted(client, input.leadId, saved.id, 'SELF');
    }

    const outbox = await enqueueOutboxEvent(client, {
      eventType: EVENTS.LEARNER_REGISTERED_SELF,
      aggregateType: 'learner_profile',
      aggregateId: saved.id,
      payload: {
        learnerId: saved.id,
        learnerCode: saved.learner_code,
        registrationTrack: 'SELF',
        fullName: saved.full_name,
        phone: saved.phone,
        email: saved.email,
        courseCode: course.code,
        courseFeeInr: course.feeInr,
        lessons: course.lessons,
        durationMin: course.durationMin,
        vehicleType: saved.vehicle_type,
        permissions: { billingAccess: true, schedulingAccess: true },
      },
    });

    return { learner: saved, outboxEvent: outbox };
  });

  await dispatchOutboxEvent(outboxEvent);
  return {
    learner,
    course: {
      code: course.code,
      name: course.name,
      feeInr: course.feeInr,
      lessons: course.lessons,
      durationMin: course.durationMin,
    },
    accessProfile: {
      accountRole: ROLES.SELF,
      billingAccess: true,
      schedulingAccess: true,
    },
  };
}

export async function registerParentChild(input, currentUser) {
  const course = resolveCourse(input.child.courseCode);
  const createdBy = currentUser?.userId || null;

  const { parent, learner, outboxEvent } = await withTransaction(async (client) => {
    const parentRow = await enrollmentRepo.insertParentProfile(
      client,
      input.parent,
      currentUser?.role === ROLES.PARENT ? currentUser.userId : null
    );

    const childRow = await enrollmentRepo.insertLearnerProfile(client, {
      ...input.child,
      parentProfileId: parentRow.id,
      registrationTrack: 'PARENT_CHILD',
      courseCode: course.code,
      courseFeeInr: course.feeInr,
      createdBy,
    });

    if (input.child.leadId) {
      await leadRepo.markLeadConverted(client, input.child.leadId, childRow.id, 'PARENT_CHILD');
    }

    const outbox = await enqueueOutboxEvent(client, {
      eventType: EVENTS.LEARNER_REGISTERED_PARENT_CHILD,
      aggregateType: 'learner_profile',
      aggregateId: childRow.id,
      payload: {
        learnerId: childRow.id,
        learnerCode: childRow.learner_code,
        parentProfileId: parentRow.id,
        registrationTrack: 'PARENT_CHILD',
        parent: {
          fullName: parentRow.full_name,
          phone: parentRow.phone,
          email: parentRow.email,
          billingAddress: parentRow.billing_address,
        },
        child: {
          fullName: childRow.full_name,
          phone: childRow.phone,
          email: childRow.email,
          courseCode: course.code,
          courseFeeInr: course.feeInr,
          vehicleType: childRow.vehicle_type,
        },
        accessRules: {
          parentRole: ROLES.PARENT,
          parentBillingAccess: true,
          childRole: ROLES.CHILD,
          childBillingAccess: false, // 403 Forbidden on /payments/* and /billing/*
        },
      },
    });

    return { parent: parentRow, learner: childRow, outboxEvent: outbox };
  });

  await dispatchOutboxEvent(outboxEvent);
  return {
    parent,
    learner,
    course: {
      code: course.code,
      name: course.name,
      feeInr: course.feeInr,
      lessons: course.lessons,
      durationMin: course.durationMin,
    },
    accessProfile: {
      parentRole: ROLES.PARENT,
      parentBillingAccess: true,
      childRole: ROLES.CHILD,
      childBillingAccess: false,
    },
  };
}
