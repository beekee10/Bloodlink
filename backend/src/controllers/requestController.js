import { extractAndValidateCoordinates, validateRadius } from '../utils/geoValidation.js';
import { isValidObjectId, sanitizeString, validateBloodGroup, validateFutureDate } from '../utils/validation.js';
import { isTransactionConflictError } from '../utils/transaction.js';
import * as userService from '../services/userService.js';
import * as bloodRequestService from '../services/bloodRequestService.js';
import * as donationService from '../services/donationService.js';
import * as notificationService from '../services/notificationService.js';

/**
 * Helper to bulk-notify matching nearby donors using Haversine distance matching.
 */
async function notifyMatchingDonors(hospital, request, isReopened = false) {
  const coordCheck = extractAndValidateCoordinates({
    latitude: hospital.hospitalProfile.latitude,
    longitude: hospital.hospitalProfile.longitude
  });
  if (!coordCheck.valid) {
    throw new Error(coordCheck.error);
  }

  const { longitude: hospitalLon, latitude: hospitalLat } = coordCheck;
  const matchedProfiles = await userService.findMatchingEligibleDonors({
    bloodGroup: request.bloodGroup,
    longitude: hospitalLon,
    latitude: hospitalLat,
    radiusKm: request.radius
  });

  if (matchedProfiles.length === 0) return 0;

  // Bulk insert notifications for all matched donors
  const userIds = matchedProfiles.map(p => p.userId);
  await notificationService.createBulkNotifications(
    userIds,
    isReopened ? `Reopened Blood Request: ${request.bloodGroup}` : `Blood Request Alert: ${request.bloodGroup}`,
    `${hospital.hospitalProfile.name} needs a ${request.bloodGroup} donor within ${request.radius} km (deadline: ${new Date(request.requiredBefore).toLocaleDateString()}).`
  );

  return matchedProfiles.length;
}

/**
 * Create a new blood request and bulk-notify matching nearby donors.
 */
async function createRequest(req, res) {
  const { bloodGroup, description, requiredBefore, radius } = req.body;

  const bgCheck = validateBloodGroup(bloodGroup);
  if (!bgCheck.valid) {
    return res.status(400).json({ error: bgCheck.error });
  }

  const cleanDescription = sanitizeString(description);
  if (!cleanDescription) {
    return res.status(400).json({ error: 'Request description is required.' });
  }

  const deadlineCheck = validateFutureDate(requiredBefore, 'Deadline');
  if (!deadlineCheck.valid) {
    return res.status(400).json({ error: deadlineCheck.error });
  }

  const radiusCheck = validateRadius(radius);
  if (!radiusCheck.valid) {
    return res.status(400).json({ error: radiusCheck.error });
  }

  try {
    const hospital = await userService.findById(req.user.id);
    if (!hospital || !hospital.hospitalProfile) {
      return res.status(404).json({ error: 'Hospital profile not found.' });
    }

    if (!hospital.hospitalProfile.isVerified) {
      return res.status(403).json({ error: 'Your hospital account is awaiting Admin verification. You cannot post requests yet.' });
    }

    const coordCheck = extractAndValidateCoordinates({
      latitude: hospital.hospitalProfile.latitude,
      longitude: hospital.hospitalProfile.longitude
    });
    if (!coordCheck.valid) {
      return res.status(400).json({ error: 'Hospital location coordinates are missing or invalid. Please update your profile.' });
    }

    const request = await bloodRequestService.createBloodRequest({
      hospitalId: req.user.id,
      bloodGroup: bgCheck.bloodGroup,
      description: cleanDescription,
      requiredBefore: deadlineCheck.date,
      radius: radiusCheck.radius
    });

    const matchedDonorsCount = await notifyMatchingDonors(hospital, request, false);

    res.status(201).json({
      request,
      matchedDonorsCount
    });
  } catch (error) {
    console.error('Create request error:', error);
    res.status(error.status || 500).json({ error: error.message || 'Server error creating request.' });
  }
}

/**
 * List all blood requests (Admin only).
 */
async function getAllRequests(req, res) {
  try {
    await bloodRequestService.expireOverdueRequests();
    const requests = await bloodRequestService.findMany();

    const enrichedRequests = [];
    for (const reqObj of requests) {
      const hosp = await userService.findById(reqObj.hospitalId);
      enrichedRequests.push({
        ...reqObj,
        hospitalName: hosp?.hospitalProfile?.name || 'Verified Hospital'
      });
    }

    res.json(enrichedRequests);
  } catch (error) {
    res.status(500).json({ error: 'Server error loading requests.' });
  }
}

/**
 * Get blood request by ID (restricted to owning hospital or admin).
 */
async function getRequestById(req, res) {
  const { id } = req.params;
  if (!isValidObjectId(id)) {
    return res.status(400).json({ error: 'Invalid blood request ID.' });
  }

  try {
    await bloodRequestService.expireOverdueRequests({ _id: id });
    const request = await bloodRequestService.findById(id);

    if (!request) {
      return res.status(404).json({ error: 'Blood request not found.' });
    }

    if (req.user.role !== 'ADMIN' && request.hospitalId !== req.user.id) {
      return res.status(403).json({ error: 'Access forbidden: You can only view details for your own requests.' });
    }

    const hospital = await userService.findById(request.hospitalId);
    if (!hospital || !hospital.hospitalProfile) {
      return res.status(404).json({ error: 'Associated hospital profile not found.' });
    }

    res.json({
      request,
      hospital: hospital.hospitalProfile
    });
  } catch (error) {
    console.error('Get request details error:', error);
    res.status(500).json({ error: 'Server error fetching request details.' });
  }
}

/**
 * Atomically select one donor application for a blood request inside a MongoDB transaction.
 */
async function selectDonor(req, res) {
  const { id } = req.params;
  const { applicationId } = req.body;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ error: 'Invalid blood request ID.' });
  }
  if (!isValidObjectId(applicationId)) {
    return res.status(400).json({ error: 'Valid application ID is required.' });
  }

  try {
    await bloodRequestService.expireOverdueRequests({ _id: id });
    const result = await donationService.selectDonorTransaction({
      requestId: id,
      hospitalId: req.user.id,
      applicationId
    });
    res.json(result);
  } catch (error) {
    if (isTransactionConflictError(error)) {
      return res.status(409).json({ error: 'Request state changed concurrently. Please refresh and try again.' });
    }
    if (!error.status || error.status >= 500) {
      console.error('Select donor error:', error);
    }
    res.status(error.status || 500).json({ error: error.message || 'Server error selecting donor.' });
  }
}

/**
 * Reopen an ASSIGNED blood request after the selected donor cancels.
 */
async function reopenRequest(req, res) {
  const { id } = req.params;
  if (!isValidObjectId(id)) {
    return res.status(400).json({ error: 'Invalid blood request ID.' });
  }

  try {
    const hospital = await userService.findById(req.user.id);
    if (!hospital || !hospital.hospitalProfile) {
      return res.status(404).json({ error: 'Hospital profile not found.' });
    }
    if (!hospital.hospitalProfile.isVerified) {
      return res.status(403).json({ error: 'Your hospital account requires Admin verification to reopen requests.' });
    }

    const reopened = await bloodRequestService.reopenRequestTransaction(id, req.user.id);
    const matchedDonorsCount = await notifyMatchingDonors(hospital, reopened, true);

    res.json({
      request: reopened,
      matchedDonorsCount
    });
  } catch (error) {
    if (isTransactionConflictError(error)) {
      return res.status(409).json({ error: 'Request state changed concurrently. Please refresh and try again.' });
    }
    console.error('Reopen request error:', error);
    res.status(error.status || 500).json({ error: error.message || 'Server error reopening request.' });
  }
}

/**
 * Cancel a blood request and reject any active applications inside a transaction.
 */
async function closeRequest(req, res) {
  const { id } = req.params;
  if (!isValidObjectId(id)) {
    return res.status(400).json({ error: 'Invalid blood request ID.' });
  }

  try {
    const updated = await bloodRequestService.cancelRequestTransaction(id, req.user.id);
    res.json(updated);
  } catch (error) {
    if (isTransactionConflictError(error)) {
      return res.status(409).json({ error: 'Request state changed concurrently. Please refresh and try again.' });
    }
    console.error('Close request error:', error);
    res.status(error.status || 500).json({ error: error.message || 'Failed to cancel request.' });
  }
}

export {
  createRequest,
  getAllRequests,
  getRequestById,
  selectDonor,
  reopenRequest,
  closeRequest
};
