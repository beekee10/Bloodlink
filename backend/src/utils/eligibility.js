/**
 * Centralized preliminary donor eligibility rules and status transition maps.
 *
 * IMPORTANT: These checks are preliminary platform screening rules only.
 * Final medical eligibility and blood compatibility must always be determined
 * by qualified hospital or blood-bank staff.
 */

export const DONATION_COOLDOWN_DAYS = 90;
export const DONATION_COOLDOWN_MS = DONATION_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
export const MIN_DONOR_AGE = 17;
export const MAX_DONOR_AGE = 65;
export const MIN_DONOR_WEIGHT_KG = 50;

export const REQUEST_STATUSES = ['OPEN', 'ASSIGNED', 'COMPLETED', 'CANCELLED', 'EXPIRED'];
export const DONATION_STATUSES = ['APPLIED', 'SELECTED', 'SCHEDULED', 'COMPLETED', 'REJECTED', 'CANCELLED'];

export const REQUEST_TRANSITIONS = {
  OPEN: ['ASSIGNED', 'CANCELLED', 'EXPIRED'],
  ASSIGNED: ['OPEN', 'COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
  EXPIRED: []
};

export const DONATION_TRANSITIONS = {
  APPLIED: ['SELECTED', 'REJECTED', 'CANCELLED'],
  SELECTED: ['SCHEDULED', 'COMPLETED', 'CANCELLED'],
  SCHEDULED: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  REJECTED: [],
  CANCELLED: []
};

export function getCooldownCutoffDate(now = new Date()) {
  return new Date(now.getTime() - DONATION_COOLDOWN_MS);
}

export function isCooldownSatisfied(lastDonationDate, now = new Date()) {
  if (!lastDonationDate) return true;
  return now.getTime() - new Date(lastDonationDate).getTime() >= DONATION_COOLDOWN_MS;
}

export function isRequestExpired(request, now = new Date()) {
  if (!request?.requiredBefore) return false;
  return new Date(request.requiredBefore).getTime() <= now.getTime();
}

export function canTransitionRequest(fromStatus, toStatus) {
  return (REQUEST_TRANSITIONS[fromStatus] || []).includes(toStatus);
}

export function canTransitionDonation(fromStatus, toStatus) {
  return (DONATION_TRANSITIONS[fromStatus] || []).includes(toStatus);
}

/**
 * Evaluates preliminary donor eligibility against platform policy.
 * Not a medical clearance.
 */
export function checkPreliminaryDonorEligibility(donorProfile, requiredBloodGroup, { requireAvailable = false, now = new Date() } = {}) {
  if (!donorProfile) {
    return { eligible: false, reason: 'Donor profile not found.' };
  }

  if (requiredBloodGroup && donorProfile.bloodGroup !== requiredBloodGroup) {
    return {
      eligible: false,
      reason: `Blood group mismatch: this request requires ${requiredBloodGroup}.`
    };
  }

  if (requireAvailable && !donorProfile.availability) {
    return {
      eligible: false,
      reason: 'Donor profile is currently marked as unavailable.'
    };
  }

  if (typeof donorProfile.age === 'number' && (donorProfile.age < MIN_DONOR_AGE || donorProfile.age > MAX_DONOR_AGE)) {
    return {
      eligible: false,
      reason: `Preliminary policy requires donor age between ${MIN_DONOR_AGE} and ${MAX_DONOR_AGE} years.`
    };
  }

  if (typeof donorProfile.weight === 'number' && donorProfile.weight < MIN_DONOR_WEIGHT_KG) {
    return {
      eligible: false,
      reason: `Preliminary policy requires a minimum weight of ${MIN_DONOR_WEIGHT_KG} kg.`
    };
  }

  if (!isCooldownSatisfied(donorProfile.lastDonationDate, now)) {
    return {
      eligible: false,
      reason: `Preliminary policy requires at least ${DONATION_COOLDOWN_DAYS} days between whole blood donations.`
    };
  }

  return { eligible: true };
}
