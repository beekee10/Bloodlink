import * as userService from '../services/userService.js';
import * as bloodRequestService from '../services/bloodRequestService.js';
import * as donationService from '../services/donationService.js';
import { extractAndValidateCoordinates } from '../utils/geoValidation.js';
import { sanitizeString } from '../utils/validation.js';

/**
 * Get hospital profile.
 */
async function getProfile(req, res) {
  try {
    const profile = await userService.findHospitalProfileByUserId(req.user.id);
    if (!profile) return res.status(404).json({ error: 'Hospital profile not found.' });
    res.json(profile);
  } catch (error) {
    res.status(500).json({ error: 'Server error loading profile.' });
  }
}

/**
 * Update hospital profile.
 * If verified name or license number changes, verification is automatically suspended pending re-review.
 */
async function updateProfile(req, res) {
  try {
    const updatePayload = {};
    if (req.body.name !== undefined) {
      const cleanName = sanitizeString(req.body.name);
      if (!cleanName) return res.status(400).json({ error: 'Hospital name cannot be empty.' });
      updatePayload.name = cleanName;
    }
    if (req.body.address !== undefined) updatePayload.address = sanitizeString(req.body.address);
    if (req.body.phone !== undefined) updatePayload.phone = sanitizeString(req.body.phone);
    if (req.body.licenseNumber !== undefined) {
      const cleanLicense = sanitizeString(req.body.licenseNumber);
      if (!cleanLicense) return res.status(400).json({ error: 'License number cannot be empty.' });
      updatePayload.licenseNumber = cleanLicense;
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

    const { profile, verificationRevoked } = await userService.updateHospitalProfile(req.user.id, updatePayload);
    res.json({ profile, verificationRevoked });
  } catch (error) {
    console.error('Update hospital profile error:', error);
    res.status(error.status || 500).json({ error: error.message || 'Failed to update hospital profile.' });
  }
}

/**
 * Get hospital dashboard statistics and analytics.
 */
async function getDashboard(req, res) {
  try {
    await bloodRequestService.expireOverdueRequests({ hospitalId: req.user.id });

    const profile = await userService.findHospitalProfileByUserId(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Hospital profile not found.' });
    }

    const [activeRequestsCount, completedDonationsCount, pendingApplicationsCount, ownRequests] = await Promise.all([
      bloodRequestService.countByHospitalIdAndStatus(req.user.id, 'OPEN'),
      donationService.countCompletedByHospitalId(req.user.id),
      donationService.countPendingByHospitalId(req.user.id),
      bloodRequestService.findManyByHospitalId(req.user.id)
    ]);

    res.json({
      profile,
      stats: {
        activeRequestsCount,
        completedDonationsCount,
        pendingApplicationsCount
      },
      requests: ownRequests
    });
  } catch (error) {
    console.error('Hospital dashboard statistics loading error:', error);
    res.status(500).json({ error: 'Server error loading analytics.' });
  }
}

export {
  getProfile,
  updateProfile,
  getDashboard
};
