import { withTransaction } from '../../config/db.js';
import { COURSES, EVENTS } from '../../config/constants.js';
import { AppError } from '../../middleware/error.middleware.js';
import { enqueueOutboxEvent, dispatchOutboxEvent } from '../../events/eventBus.js';
import * as leadRepo from './lead.repo.js';
import * as enrollmentRepo from '../enrollments/enrollment.repo.js';

export async function createLead(input, createdBy) {
  const { lead, outboxEvent } = await withTransaction(async (client) => {
    const saved = await leadRepo.insertLead(client, input, createdBy);
    const outbox = await enqueueOutboxEvent(client, {
      eventType: EVENTS.LEAD_CREATED,
      aggregateType: 'lead',
      aggregateId: saved.id,
      payload: {
        leadId: saved.id,
        fullName: saved.full_name,
        phone: saved.phone,
        source: saved.source,
        vehicleType: saved.vehicle_type,
        wantsTrial: saved.wants_trial,
        status: saved.status,
      },
    });
    return { lead: saved, outboxEvent: outbox };
  });

  await dispatchOutboxEvent(outboxEvent);
  return lead;
}

export async function getLeads(filters) {
  return leadRepo.listLeads(filters);
}

export async function getLeadById(id) {
  const lead = await leadRepo.findLeadById(id);
  if (!lead) throw new AppError(404, 'Lead not found', 'LEAD_NOT_FOUND');
  return lead;
}

export async function patchLead(id, patch) {
  const updated = await leadRepo.updateLead(id, patch);
  if (!updated) throw new AppError(404, 'Lead not found', 'LEAD_NOT_FOUND');
  return updated;
}

/**
 * Converts a lead (including a trial lesson lead) into a full learner enrollment
 * in a single transaction WITHOUT requiring staff to re-enter lead data.
 */
export async function convertLeadToEnrollment(leadId, conversionInput, createdBy) {
  const course = COURSES[conversionInput.courseCode];
  if (!course) {
    throw new AppError(400, 'Invalid courseCode', 'INVALID_COURSE');
  }

  const { lead, learner, parent, outboxEvent } = await withTransaction(async (client) => {
    const existing = await leadRepo.findLeadById(leadId, client);
    if (!existing) {
      throw new AppError(404, 'Lead not found', 'LEAD_NOT_FOUND');
    }
    if (existing.status === 'CONVERTED' || existing.converted_learner_id) {
      throw new AppError(409, 'Lead has already been converted to an enrollment', 'ALREADY_CONVERTED');
    }

    let parentRow = null;
    if (conversionInput.registrationTrack === 'PARENT_CHILD') {
      parentRow = await enrollmentRepo.insertParentProfile(client, conversionInput.parent);
    }

    const learnerRow = await enrollmentRepo.insertLearnerProfile(client, {
      leadId: existing.id,
      parentProfileId: parentRow?.id || null,
      registrationTrack: conversionInput.registrationTrack,
      fullName: existing.full_name,
      phone: existing.phone,
      email: existing.email,
      dateOfBirth: conversionInput.dateOfBirth || null,
      gender: conversionInput.gender || null,
      address: conversionInput.address || existing.pickup_address || null,
      vehicleType: existing.vehicle_type,
      courseCode: course.code,
      courseFeeInr: course.feeInr,
      hasLearnersLicence: existing.has_learners_licence,
      llNumber: existing.ll_number,
      llIssueDate: conversionInput.llIssueDate || null,
      pickupRequired: existing.pickup_required,
      pickupAddress: existing.pickup_address,
      preferredTimeSlot: existing.preferred_time_slot,
      femaleInstructorPref: existing.female_instructor_pref,
      createdBy,
    });

    const updatedLead = await leadRepo.markLeadConverted(
      client,
      existing.id,
      learnerRow.id,
      conversionInput.registrationTrack
    );

    const outbox = await enqueueOutboxEvent(client, {
      eventType: EVENTS.LEAD_CONVERTED,
      aggregateType: 'lead',
      aggregateId: existing.id,
      payload: {
        leadId: existing.id,
        learnerId: learnerRow.id,
        learnerCode: learnerRow.learner_code,
        parentProfileId: parentRow?.id || null,
        registrationTrack: conversionInput.registrationTrack,
        courseCode: course.code,
        courseFeeInr: course.feeInr,
        vehicleType: learnerRow.vehicle_type,
        source: existing.source,
      },
    });

    return { lead: updatedLead, learner: learnerRow, parent: parentRow, outboxEvent: outbox };
  });

  await dispatchOutboxEvent(outboxEvent);
  return { lead, learner, ...(parent ? { parent } : {}) };
}
