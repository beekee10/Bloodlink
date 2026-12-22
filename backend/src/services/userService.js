import mongoose from 'mongoose';
import { User, DonorProfile, HospitalProfile, BloodRequest, Donation, Notification } from '../models/mongooseModels.js';
import { runInTransaction } from '../utils/transaction.js';
import {
  getCooldownCutoffDate,
  MAX_DONOR_AGE,
  MIN_DONOR_AGE,
  MIN_DONOR_WEIGHT_KG
} from '../utils/eligibility.js';
import { calculateDistance } from './matching.js';
import AppError from '../utils/appError.js';

function formatProfile(profile) {
  if (!profile) return null;
  return {
    ...profile,
    id: profile._id.toString(),
    userId: profile.userId.toString()
  };
}

async function attachProfiles(user) {
  if (!user) return null;
  user.id = user._id.toString();

  const [donorProfile, hospitalProfile] = await Promise.all([
    DonorProfile.findOne({ userId: user._id }).lean(),
    HospitalProfile.findOne({ userId: user._id }).lean()
  ]);

  user.donorProfile = formatProfile(donorProfile);
  user.hospitalProfile = formatProfile(hospitalProfile);
  return user;
}

/**
 * Find user by email (without password hash) with profiles included.
 */
async function findByEmail(email) {
  const user = await User.findOne({ email }).select('-password').lean();
  return attachProfiles(user);
}

/**
 * Find user by email including password hash (ONLY for credential verification during login).
 */
async function findByEmailWithPassword(email) {
  const user = await User.findOne({ email }).lean();
  return attachProfiles(user);
}

/**
 * Find user by ID (without password hash) with profiles included.
 */
async function findById(id) {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
  const user = await User.findById(id).select('-password').lean();
  return attachProfiles(user);
}

/**
 * Create a user along with their donor or hospital profile atomically in a MongoDB transaction.
 */
async function createUserWithProfile({
  email,
  password,
  role,
  name,
  phone,
  address,
  latitude,
  longitude,
  additionalDetails
}) {
  return runInTransaction(async (session) => {
    const [newUser] = await User.create([{
      email,
      password,
      role
    }], { session });

    const userId = newUser._id;

    if (role === 'DONOR') {
      const { bloodGroup, age, gender, weight } = additionalDetails || {};
      await DonorProfile.create([{
        userId,
        name,
        phone: phone || '',
        address: address || '',
        latitude,
        longitude,
        bloodGroup,
        age,
        gender: gender || 'Male',
        weight,
        availability: true
      }], { session });
    } else if (role === 'HOSPITAL') {
      const { licenseNumber } = additionalDetails || {};
      await HospitalProfile.create([{
        userId,
        name,
        address: address || '',
        phone: phone || '',
        latitude,
        longitude,
        licenseNumber,
        isVerified: false
      }], { session });
    }

    const result = newUser.toObject();
    delete result.password;
    result.id = result._id.toString();
    return result;
  });
}

/**
 * Find a donor profile by its user ID.
 */
async function findDonorProfileByUserId(userId) {
  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) return null;
  const profile = await DonorProfile.findOne({ userId: new mongoose.Types.ObjectId(userId) }).lean();
  return formatProfile(profile);
}

/**
 * Find a hospital profile by its user ID.
 */
async function findHospitalProfileByUserId(userId) {
  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) return null;
  const profile = await HospitalProfile.findOne({ userId: new mongoose.Types.ObjectId(userId) }).lean();
  return formatProfile(profile);
}

/**
 * Update donor profile.
 */
async function updateDonorProfile(userId, data) {
  const {
    name,
    phone,
    address,
    latitude,
    longitude,
    bloodGroup,
    age,
    gender,
    weight,
    availability
  } = data;

  const updateData = {};
  if (name !== undefined) updateData.name = name;
  if (phone !== undefined) updateData.phone = phone;
  if (address !== undefined) updateData.address = address;
  if (latitude !== undefined) updateData.latitude = latitude;
  if (longitude !== undefined) updateData.longitude = longitude;
  if (bloodGroup !== undefined) updateData.bloodGroup = bloodGroup;
  if (age !== undefined) updateData.age = age;
  if (gender !== undefined) updateData.gender = gender;
  if (weight !== undefined) updateData.weight = weight;
  if (availability !== undefined) updateData.availability = Boolean(availability);

  const profile = await DonorProfile.findOneAndUpdate(
    { userId: new mongoose.Types.ObjectId(userId) },
    updateData,
    { returnDocument: 'after', runValidators: true }
  ).lean();

  return formatProfile(profile);
}

/**
 * Update hospital profile.
 * If a verified hospital modifies its license number or organization name,
 * verification is revoked until reviewed again by an Admin.
 */
async function updateHospitalProfile(userId, data) {
  const { name, address, phone, latitude, longitude, licenseNumber } = data;
  const userObjId = new mongoose.Types.ObjectId(userId);

  return runInTransaction(async (session) => {
    const existing = await HospitalProfile.findOne({ userId: userObjId }).session(session).lean();
    if (!existing) {
      throw new AppError('Hospital profile not found.', 404);
    }

    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (address !== undefined) updateData.address = address;
    if (phone !== undefined) updateData.phone = phone;
    if (latitude !== undefined) updateData.latitude = latitude;
    if (longitude !== undefined) updateData.longitude = longitude;
    if (licenseNumber !== undefined) updateData.licenseNumber = licenseNumber;

    const licenseChanged =
      licenseNumber !== undefined &&
      licenseNumber.trim().toUpperCase() !== (existing.licenseNumber || '').trim().toUpperCase();
    const nameChanged =
      name !== undefined &&
      name.trim().toLowerCase() !== (existing.name || '').trim().toLowerCase();

    let verificationRevoked = false;
    if (existing.isVerified && (licenseChanged || nameChanged)) {
      updateData.isVerified = false;
      verificationRevoked = true;
    }

    const updated = await HospitalProfile.findOneAndUpdate(
      { userId: userObjId },
      updateData,
      { returnDocument: 'after', runValidators: true, session }
    ).lean();

    if (verificationRevoked) {
      await Notification.create([{
        userId: userObjId,
        title: 'Re-verification Required',
        message: 'You updated verified facility details (name or license number). An Admin must re-verify your hospital before you can create new blood requests.',
        isRead: false
      }], { session });
    }

    return {
      profile: formatProfile(updated),
      verificationRevoked
    };
  });
}

/**
 * Cascade delete user, profiles, notifications, and cancel any active requests in a transaction.
 */
async function deleteUser(id) {
  const userObjId = new mongoose.Types.ObjectId(id);

  return runInTransaction(async (session) => {
    const user = await User.findById(userObjId).session(session).lean();
    if (!user) {
      throw new AppError('User account not found.', 404);
    }
    if (user.role === 'ADMIN') {
      throw new AppError('Administrator accounts cannot be deleted through this endpoint.', 403);
    }

    await DonorProfile.deleteOne({ userId: userObjId }, { session });
    await HospitalProfile.deleteOne({ userId: userObjId }, { session });
    await Notification.deleteMany({ userId: userObjId }, { session });

    if (user.role === 'HOSPITAL') {
      const openReqs = await BloodRequest.find({
        hospitalId: userObjId,
        status: { $in: ['OPEN', 'ASSIGNED'] }
      }).select('_id').session(session).lean();
      const openReqIds = openReqs.map(r => r._id);

      if (openReqIds.length > 0) {
        await BloodRequest.updateMany(
          { _id: { $in: openReqIds } },
          { status: 'CANCELLED', selectedDonorId: null, selectedApplicationId: null },
          { session }
        );
        await Donation.updateMany(
          { requestId: { $in: openReqIds }, status: { $in: ['APPLIED', 'SELECTED', 'SCHEDULED'] } },
          { status: 'REJECTED' },
          { session }
        );
      }
    }

    await User.findByIdAndDelete(userObjId, { session });
  });
}

/**
 * Count total users with DONOR role.
 */
async function countDonors() {
  return User.countDocuments({ role: 'DONOR' });
}

/**
 * Count total users with HOSPITAL role.
 */
async function countHospitals() {
  return User.countDocuments({ role: 'HOSPITAL' });
}

/**
 * Get all hospital users (without password hashes) with profiles.
 */
async function findAllHospitals() {
  const hospitals = await User.find({ role: 'HOSPITAL' }).select('-password').lean();
  const profiles = await HospitalProfile.find({}).lean();

  return hospitals.map(h => {
    const id = h._id.toString();
    const matchedProfile = profiles.find(p => p.userId.toString() === id);
    return {
      ...h,
      id,
      hospitalProfile: formatProfile(matchedProfile)
    };
  });
}

/**
 * Find hospital users (without password hashes) that are pending verification.
 */
async function findPendingHospitals() {
  const pendingProfiles = await HospitalProfile.find({ isVerified: false }).lean();
  const userIds = pendingProfiles.map(p => p.userId);
  const users = await User.find({ _id: { $in: userIds } }).select('-password').lean();

  return users.map(u => {
    const id = u._id.toString();
    const matchedProfile = pendingProfiles.find(p => p.userId.toString() === id);
    return {
      ...u,
      id,
      hospitalProfile: formatProfile(matchedProfile)
    };
  });
}

/**
 * Update hospital verification status and notify hospital inside a transaction.
 */
async function updateHospitalVerification(userId, verify) {
  const userObjId = new mongoose.Types.ObjectId(userId);
  const isVerified = verify === true;

  return runInTransaction(async (session) => {
    const profile = await HospitalProfile.findOneAndUpdate(
      { userId: userObjId },
      { isVerified },
      { returnDocument: 'after', session }
    ).lean();

    if (!profile) {
      throw new AppError('Hospital profile not found.', 404);
    }

    await Notification.create([{
      userId: userObjId,
      title: isVerified ? 'Account Verified!' : 'Account Verification Suspended',
      message: isVerified
        ? 'Your hospital profile has been verified by the Admin. You can now publish blood requests.'
        : 'Your hospital verification has been suspended. Please contact platform support.',
      isRead: false
    }], { session });

    return formatProfile(profile);
  });
}

/**
 * Find eligible available donors within a geographical radius using the Haversine formula.
 */
async function findMatchingEligibleDonors({ bloodGroup, longitude, latitude, radiusKm }) {
  const cooldownCutoff = getCooldownCutoffDate();

  const profiles = await DonorProfile.find({
    bloodGroup,
    availability: true,
    age: { $gte: MIN_DONOR_AGE, $lte: MAX_DONOR_AGE },
    weight: { $gte: MIN_DONOR_WEIGHT_KG },
    $or: [
      { lastDonationDate: null },
      { lastDonationDate: { $lte: cooldownCutoff } }
    ]
  }).lean();

  return profiles
    .filter(p => {
      if (!Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) return false;
      const distance = calculateDistance(latitude, longitude, p.latitude, p.longitude);
      return distance <= radiusKm;
    })
    .map(formatProfile);
}

export {
  findByEmail,
  findByEmailWithPassword,
  findById,
  createUserWithProfile,
  findDonorProfileByUserId,
  findHospitalProfileByUserId,
  updateDonorProfile,
  updateHospitalProfile,
  deleteUser,
  countDonors,
  countHospitals,
  findAllHospitals,
  findPendingHospitals,
  updateHospitalVerification,
  findMatchingEligibleDonors
};
