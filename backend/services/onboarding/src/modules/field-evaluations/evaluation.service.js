import { withTransaction } from '../../config/db.js';
import { EVENTS } from '../../config/constants.js';
import { enqueueOutboxEvent, dispatchOutboxEvent } from '../../events/eventBus.js';
import { requestInstructorProvisioning } from '../../events/authClient.js';
import * as evaluationRepo from './evaluation.repo.js';
import * as instructorRepo from '../instructors/instructor.repo.js';

export function computeEvaluationOutcome({ drivingSkillScore, teachingSkillScore, trafficRulesScore, result }) {
  const overallScore = Number(
    ((drivingSkillScore + teachingSkillScore + trafficRulesScore) / 3).toFixed(2)
  );
  const autoPass =
    overallScore >= 70 &&
    drivingSkillScore >= 60 &&
    teachingSkillScore >= 60 &&
    trafficRulesScore >= 60;
  return {
    overallScore,
    result: result || (autoPass ? 'PASS' : 'FAIL'),
  };
}

export async function recordEvaluation(input, evaluatedBy) {
  const { overallScore, result } = computeEvaluationOutcome(input);

  const { evaluation, outboxEvent } = await withTransaction(async (client) => {
    const saved = await evaluationRepo.insertEvaluation(client, {
      ...input,
      overallScore,
      result,
      evaluatedBy,
    });

    const eventType = result === 'PASS' ? EVENTS.INSTRUCTOR_PASSED : EVENTS.INSTRUCTOR_FAILED;
    const outbox = await enqueueOutboxEvent(client, {
      eventType,
      aggregateType: 'instructor_evaluation',
      aggregateId: saved.id,
      payload: {
        evaluationId: saved.id,
        candidateName: saved.candidate_name,
        candidatePhone: saved.candidate_phone,
        candidateEmail: saved.candidate_email,
        vehicleSpecialization: saved.vehicle_specialization,
        overallScore: Number(saved.overall_score),
        result: saved.result,
        evaluatedBy,
      },
    });

    return { evaluation: saved, outboxEvent: outbox };
  });

  // Async/graceful event dispatch + non-fatal Auth provisioning hint
  const published = await dispatchOutboxEvent(outboxEvent);
  let provisioning = { status: result === 'PASS' ? 'QUEUED_OUTBOX' : 'NOT_APPLICABLE' };

  if (result === 'PASS') {
    const authRes = await requestInstructorProvisioning({
      evaluationId: evaluation.id,
      fullName: evaluation.candidate_name,
      phone: evaluation.candidate_phone,
      email: evaluation.candidate_email,
      vehicleSpecialization: evaluation.vehicle_specialization,
    });

    if (authRes.ok && authRes.userId) {
      await evaluationRepo.updateProvisionedUser(evaluation.id, authRes.userId);
      await instructorRepo.ensurePlaceholderProfile({
        userId: authRes.userId,
        evaluationId: evaluation.id,
        fullName: evaluation.candidate_name,
        phone: evaluation.candidate_phone,
        email: evaluation.candidate_email,
        vehicleSpecialization: evaluation.vehicle_specialization,
      });
      provisioning = {
        status: 'PROVISIONED',
        userId: authRes.userId,
        loginId: authRes.loginId,
        email: authRes.email,
        temporaryPassword: authRes.temporaryPassword,
      };
    } else {
      provisioning = {
        status: published ? 'EVENT_PUBLISHED' : 'QUEUED_OUTBOX',
        note: 'Auth service unreachable; credential provisioning will complete asynchronously.',
      };
    }
  }

  return { evaluation, provisioning };
}

export async function getEvaluations(filters) {
  return evaluationRepo.listEvaluations(filters);
}
