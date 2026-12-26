import { AppError } from '../../middleware/error.middleware.js';
import * as learnerRepo from './learner.repo.js';

export async function searchLearners(filters) {
  return learnerRepo.searchLearners(filters);
}

export async function getLearnerHistory(id) {
  const history = await learnerRepo.getLearnerFullHistory(id);
  if (!history) {
    throw new AppError(404, 'Learner not found', 'LEARNER_NOT_FOUND');
  }
  return history;
}
