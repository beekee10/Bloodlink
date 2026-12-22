import { calculateDistance } from '../services/matching.js';
import { extractAndValidateCoordinates } from '../utils/geoValidation.js';
import { checkPreliminaryDonorEligibility } from '../utils/eligibility.js';
import { isValidObjectId, sanitizeString, validateDonorDetails } from '../utils/validation.js';
import * as userService from '../services/userService.js';
import * as bloodRequestService from '../services/bloodRequestService.js';
import * as donationService from '../services/donationService.js';
import * as notificationService from '../services/notificationService.js';

/**
 * Get donor profile.
 */
async function getProfile(req, res) {
  try {
    const profile = await userService.findDonorProfileByUserId(req.user.id);
    if (!profile) return res.status(404).json({ error: 'Donor profile not found.' });
    res.json(profile);
  } catch (error) {
    res.status(500).json({ error: 'Server error loading profile.' });
  }
}

/**
 * Update donor profile (never allows direct modification of lastDonationDate).
 */
async function updateProfile(req, res) {
  try {
    const updatePayload = {};
    if (req.body.name !== undefined) {
      const cleanName = sanitizeString(req.body.name);
      if (!cleanName) return res.status(400).json({ error: 'Name cannot be empty.' });
      updatePayload.name = cleanName;
    }
    if (req.body.phone !== undefined) updatePayload.phone = sanitizeString(req.body.phone);
    if (req.body.address !== undefined) updatePayload.address = sanitizeString(req.body.address);
    if (req.body.availability !== undefined) updatePayload.availability = Boolean(req.body.availability);

    if (
      req.body.bloodGroup !== undefined ||
      req.body.age !== undefined ||
      req.body.weight !== undefined ||
      req.body.gender !== undefined
    ) {
      const donorCheck = validateDonorDetails(req.body, { partial: true });
      if (!donorCheck.valid) {
        return res.status(400).json({ error: donorCheck.error });
      }
      Object.assign(updatePayload, donorCheck.data);
    }

    if (
      req.body.latitude !== undefined ||
      req.body.longitude !== undefined
    ) {
      const coordCheck = extractAndValidateCoordinates({
        latitude: req.body.latitude,
        longitude: req.body.longitude
      });
      if (!coordCheck.valid) {
        return res.status(400).json({ error: coordCheck.error });
      }
      updatePayload.latitude = coordCheck.latitude;
      updatePayload.longitude = coordCheck.longitude;
    }

    const updatedProfile = await userService.updateDonorProfile(req.user.id, updatePayload);
    if (!updatedProfile) {
      return res.status(404).json({ error: 'Donor profile not found.' });
    }
    res.json(updatedProfile);
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
}

/**
 * Get matching, unexpired blood requests for donor dashboard.
 */
async function getDashboard(req, res) {
  try {
    await bloodRequestService.expireOverdueRequests();

    const donor = await userService.findById(req.user.id);
    if (!donor || !donor.donorProfile) {
      return res.status(404).json({ error: 'Donor profile details not found.' });
    }

    const donorCoordCheck = extractAndValidateCoordinates({
      latitude: donor.donorProfile.latitude,
      longitude: donor.donorProfile.longitude
    });
    if (!donorCoordCheck.valid) {
      return res.status(400).json({ error: 'Donor location coordinates are missing or invalid. Please update your profile.' });
    }

    const { latitude: donorLat, longitude: donorLon } = donorCoordCheck;
    const donorBlood = donor.donorProfile.bloodGroup;
    const preliminaryEligibility = checkPreliminaryDonorEligibility(donor.donorProfile, donorBlood);

    const openRequests = await bloodRequestService.findMany({
      status: 'OPEN',
      bloodGroup: donorBlood,
      requiredBefore: { $gt: new Date() }
    });

    const requestsWithDistance = [];
    for (const reqObj of openRequests) {
      const hospitalUser = await userService.findById(reqObj.hospitalId);
      if (!hospitalUser || !hospitalUser.hospitalProfile) continue;

      const hospCoordCheck = extractAndValidateCoordinates({
        latitude: hospitalUser.hospitalProfile.latitude,
        longitude: hospitalUser.hospitalProfile.longitude
      });
      if (!hospCoordCheck.valid) continue;

      const { latitude: hospLat, longitude: hospLon } = hospCoordCheck;
      const { name: hospName, address: hospAddr } = hospitalUser.hospitalProfile;
      const distance = calculateDistance(donorLat, donorLon, hospLat, hospLon);

      if (distance > reqObj.radius) continue;

      requestsWithDistance.push({
        ...reqObj,
        hospitalName: hospName,
        hospitalAddress: hospAddr,
        hospitalLatitude: hospLat,
        hospitalLongitude: hospLon,
        distance
      });
    }

    requestsWithDistance.sort((a, b) => a.distance - b.distance);

    res.json({
      donorProfile: donor.donorProfile,
      preliminaryEligibility,
      nearbyRequests: requestsWithDistance
    });
  } catch (error) {
    console.error('Donor dashboard error:', error);
    res.status(500).json({ error: 'Server error loading dashboard.' });
  }
}

/**
 * Get donor donation history (list applications).
 */
async function getHistory(req, res) {
  try {
    const donations = await donationService.findManyByDonorId(req.user.id);

    const donationsWithHospitals = [];
    for (const don of donations) {
      const hospitalUser = don.request?.hospitalId ? await userService.findById(don.request.hospitalId) : null;
      donationsWithHospitals.push({
        ...don,
        hospitalName: hospitalUser?.hospitalProfile?.name || 'Unknown Hospital'
      });
    }

    res.json(donationsWithHospitals);
  } catch (error) {
    console.error('History error:', error);
    res.status(500).json({ error: 'Server error loading history.' });
  }
}

/**
 * Fetch notifications for authenticated user.
 */
async function getNotifications(req, res) {
  try {
    const notifications = await notificationService.findManyByUserId(req.user.id);
    res.json(notifications);
  } catch (error) {
    res.status(500).json({ error: 'Server error fetching notifications.' });
  }
}

/**
 * Mark notification as read (only if owned by authenticated user).
 */
async function markNotificationAsRead(req, res) {
  const { id } = req.params;
  if (!isValidObjectId(id)) {
    return res.status(400).json({ error: 'Invalid notification ID.' });
  }

  try {
    const updated = await notificationService.markAsRead(id, req.user.id);
    if (!updated) {
      return res.status(404).json({ error: 'Notification not found.' });
    }
    res.json({ success: true, notification: updated });
  } catch (error) {
    res.status(500).json({ error: 'Failed to mark notification as read.' });
  }
}

export {
  getProfile,
  updateProfile,
  getDashboard,
  getHistory,
  getNotifications,
  markNotificationAsRead
};
