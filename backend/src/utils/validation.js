import mongoose from 'mongoose';
import { MAX_DONOR_AGE, MIN_DONOR_AGE, MIN_DONOR_WEIGHT_KG } from './eligibility.js';

export const VALID_BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
export const VALID_GENDERS = ['Male', 'Female', 'Other'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidObjectId(id) {
  return typeof id === 'string' && mongoose.Types.ObjectId.isValid(id);
}

export function sanitizeString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export function validateEmail(email) {
  const cleaned = sanitizeString(email).toLowerCase();
  if (!cleaned || !EMAIL_REGEX.test(cleaned)) {
    return { valid: false, error: 'Please provide a valid email address.' };
  }
  return { valid: true, email: cleaned };
}

export function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 6) {
    return { valid: false, error: 'Password must be at least 6 characters long.' };
  }
  return { valid: true };
}

export function validateBloodGroup(bloodGroup) {
  const cleaned = sanitizeString(bloodGroup).toUpperCase();
  if (!VALID_BLOOD_GROUPS.includes(cleaned)) {
    return { valid: false, error: `Blood group must be one of: ${VALID_BLOOD_GROUPS.join(', ')}.` };
  }
  return { valid: true, bloodGroup: cleaned };
}

export function validateDonorDetails({ age, weight, gender, bloodGroup }, { partial = false } = {}) {
  const result = {};

  if (!partial || bloodGroup !== undefined) {
    const bgCheck = validateBloodGroup(bloodGroup);
    if (!bgCheck.valid) return bgCheck;
    result.bloodGroup = bgCheck.bloodGroup;
  }

  if (!partial || age !== undefined) {
    const parsedAge = Number(age);
    if (!Number.isInteger(parsedAge) || parsedAge < MIN_DONOR_AGE || parsedAge > MAX_DONOR_AGE) {
      return {
        valid: false,
        error: `Donor age must be a whole number between ${MIN_DONOR_AGE} and ${MAX_DONOR_AGE}.`
      };
    }
    result.age = parsedAge;
  }

  if (!partial || weight !== undefined) {
    const parsedWeight = Number(weight);
    if (!Number.isFinite(parsedWeight) || parsedWeight < MIN_DONOR_WEIGHT_KG || parsedWeight > 300) {
      return {
        valid: false,
        error: `Donor weight must be at least ${MIN_DONOR_WEIGHT_KG} kg.`
      };
    }
    result.weight = parsedWeight;
  }

  if (gender !== undefined) {
    const cleanedGender = sanitizeString(gender);
    if (!VALID_GENDERS.includes(cleanedGender)) {
      return { valid: false, error: `Gender must be one of: ${VALID_GENDERS.join(', ')}.` };
    }
    result.gender = cleanedGender;
  }

  return { valid: true, data: result };
}

export function validateFutureDate(dateValue, fieldLabel = 'Date') {
  const parsed = new Date(dateValue);
  if (!dateValue || Number.isNaN(parsed.getTime())) {
    return { valid: false, error: `${fieldLabel} must be a valid date and time.` };
  }
  if (parsed.getTime() <= Date.now()) {
    return { valid: false, error: `${fieldLabel} must be in the future.` };
  }
  return { valid: true, date: parsed };
}
