import * as userService from '../services/userService.js';
import * as bloodRequestService from '../services/bloodRequestService.js';
import * as donationService from '../services/donationService.js';
import { isValidObjectId } from '../utils/validation.js';

/**
 * Get Admin dashboard stats and pending hospital registrations.
 */
async function getDashboard(req, res) {
  try {
    await bloodRequestService.expireOverdueRequests();

    const [donorsCount, hospitalsCount, activeRequests, completedDonations, pendingHospitals] = await Promise.all([
      userService.countDonors(),
      userService.countHospitals(),
      bloodRequestService.countActive(),
      donationService.countCompleted(),
      userService.findPendingHospitals()
    ]);

    res.json({
      stats: {
        donorsCount,
        hospitalsCount,
        activeRequests,
        completedDonations
      },
      pendingHospitals: pendingHospitals.map(h => ({
        id: h.id,
        email: h.email,
        name: h.hospitalProfile?.name,
        address: h.hospitalProfile?.address,
        phone: h.hospitalProfile?.phone,
        licenseNumber: h.hospitalProfile?.licenseNumber
      }))
    });
  } catch (error) {
    console.error('Admin dashboard stats error:', error);
    res.status(500).json({ error: 'Server error loading admin dashboard.' });
  }
}

/**
 * Get list of all hospital profiles (without password hashes).
 */
async function getAllHospitals(req, res) {
  try {
    const hospitals = await userService.findAllHospitals();
    res.json(hospitals);
  } catch (error) {
    res.status(500).json({ error: 'Failed to load hospitals list.' });
  }
}

/**
 * Verify or unverify a hospital profile.
 */
async function verifyHospital(req, res) {
  const { id } = req.params;
  const { verify } = req.body;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ error: 'Invalid hospital user ID.' });
  }
  if (typeof verify !== 'boolean') {
    return res.status(400).json({ error: 'Verification boolean flag "verify" is required.' });
  }

  try {
    const updatedProfile = await userService.updateHospitalVerification(id, verify);
    res.json(updatedProfile);
  } catch (error) {
    console.error('Verify hospital error:', error);
    res.status(error.status || 500).json({ error: error.message || 'Failed to verify hospital.' });
  }
}

/**
 * Delete a user profile (cascades user, profiles, notifications, and active hospital requests).
 */
async function deleteUser(req, res) {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ error: 'Invalid user ID.' });
  }
  if (id === req.user.id) {
    return res.status(400).json({ error: 'You cannot delete your own administrator account.' });
  }

  try {
    await userService.deleteUser(id);
    res.json({ success: true, message: 'User account removed successfully.' });
  } catch (error) {
    console.error('Delete user error:', error);
    res.status(error.status || 500).json({ error: error.message || 'Failed to remove user account.' });
  }
}

export {
  getDashboard,
  getAllHospitals,
  verifyHospital,
  deleteUser
};
