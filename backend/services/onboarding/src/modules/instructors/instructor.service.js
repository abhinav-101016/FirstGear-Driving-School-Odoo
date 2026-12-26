import { withTransaction } from '../../config/db.js';
import { EVENTS, ROLES } from '../../config/constants.js';
import { AppError } from '../../middleware/error.middleware.js';
import { enqueueOutboxEvent, dispatchOutboxEvent } from '../../events/eventBus.js';
import * as instructorRepo from './instructor.repo.js';

export async function updateInstructorProfile(input, currentUser) {
  const targetUserId =
    currentUser.role === ROLES.ADMIN && input.userId ? input.userId : currentUser.userId;

  const licenceExpiryDate = new Date(`${input.licenceExpiry}T00:00:00Z`);
  if (licenceExpiryDate < new Date()) {
    throw new AppError(400, 'Instructor driving licence must not be expired', 'LICENCE_EXPIRED');
  }

  const { profile, outboxEvent } = await withTransaction(async (client) => {
    const saved = await instructorRepo.upsertProfile(client, targetUserId, input);
    const outbox = await enqueueOutboxEvent(client, {
      eventType: EVENTS.INSTRUCTOR_PROFILE_COMPLETED,
      aggregateType: 'instructor_profile',
      aggregateId: saved.id,
      payload: {
        instructorProfileId: saved.id,
        userId: saved.user_id,
        fullName: saved.full_name,
        gender: saved.gender,
        shift: saved.shift,
        vehicleSpecialization: saved.vehicle_specialization,
        profileComplete: saved.profile_complete,
      },
    });
    return { profile: saved, outboxEvent: outbox };
  });

  await dispatchOutboxEvent(outboxEvent);
  return profile;
}

export async function getInstructorProfile(userId) {
  const profile = await instructorRepo.findByUserId(userId);
  if (!profile) {
    throw new AppError(404, 'Instructor profile not found', 'INSTRUCTOR_NOT_FOUND');
  }
  return profile;
}
