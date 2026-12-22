import * as userService from '../services/userService.js';
import * as bloodRequestService from '../services/bloodRequestService.js';
import * as donationService from '../services/donationService.js';
import { isValidObjectId, validateFutureDate } from '../utils/validation.js';
import { isTransactionConflictError } from '../utils/transaction.js';

/**
 * Apply as a donor for a specific blood request inside an ACID transaction.
 */
async function applyDonation(req, res) {
  const { requestId } = req.body;
  if (!isValidObjectId(requestId)) {
    return res.status(400).json({ error: 'A valid blood request ID is required.' });
  }

  try {
    await bloodRequestService.expireOverdueRequests({ _id: requestId });
    const donation = await donationService.applyDonationTransaction({
      requestId,
      donorId: req.user.id
    });
    res.status(201).json(donation);
  } catch (error) {
    if (isTransactionConflictError(error)) {
      return res.status(409).json({ error: 'Blood request status changed concurrently. Please refresh and try again.' });
    }
    if (!error.status || error.status >= 500) {
      console.error('Apply donation error:', error);
    }
    res.status(error.status || 500).json({ error: error.message || 'Server error during application.' });
  }
}

/**
 * Get all donation applications for a specific blood request (unranked, owning hospital only).
 * Donor phone number is only exposed once the donor is SELECTED, SCHEDULED, or COMPLETED.
 */
async function getApplicationsByRequest(req, res) {
  const { requestId } = req.params;
  if (!isValidObjectId(requestId)) {
    return res.status(400).json({ error: 'Invalid blood request ID.' });
  }

  try {
    const request = await bloodRequestService.findById(requestId);
    if (!request) {
      return res.status(404).json({ error: 'Blood request not found.' });
    }

    if (request.hospitalId !== req.user.id) {
      return res.status(403).json({ error: 'Unauthorized: You can only view applications for your own requests.' });
    }

    const applications = await donationService.findManyByRequestId(requestId);

    const formatted = applications.map(app => {
      const canViewContact = ['SELECTED', 'SCHEDULED', 'COMPLETED'].includes(app.status);
      return {
        id: app.id,
        status: app.status,
        scheduledDate: app.scheduledDate,
        completedAt: app.completedAt,
        createdAt: app.createdAt,
        donor: {
          id: app.donor?.id,
          name: app.donor?.donorProfile?.name,
          phone: canViewContact ? app.donor?.donorProfile?.phone : null,
          bloodGroup: app.donor?.donorProfile?.bloodGroup,
          gender: app.donor?.donorProfile?.gender,
          age: app.donor?.donorProfile?.age,
          weight: app.donor?.donorProfile?.weight
        }
      };
    });

    res.json(formatted);
  } catch (error) {
    res.status(500).json({ error: 'Server error loading applications.' });
  }
}

/**
 * Update the status of a donation application (Hospital view) inside a MongoDB transaction.
 */
async function updateDonationStatus(req, res) {
  const { id } = req.params;
  const { status, scheduledDate } = req.body;

  if (!isValidObjectId(id)) {
    return res.status(400).json({ error: 'Invalid application ID.' });
  }
  if (!status) {
    return res.status(400).json({ error: 'Status is required.' });
  }

  if (status === 'SCHEDULED') {
    const dateCheck = validateFutureDate(scheduledDate, 'Scheduled appointment date');
    if (!dateCheck.valid) {
      return res.status(400).json({ error: dateCheck.error });
    }
  }

  try {
    const result = await donationService.updateDonationStatusTransaction({
      donationId: id,
      hospitalId: req.user.id,
      status,
      scheduledDate
    });
    res.json(result);
  } catch (error) {
    if (isTransactionConflictError(error)) {
      return res.status(409).json({ error: 'Application state changed concurrently. Please refresh.' });
    }
    if (!error.status || error.status >= 500) {
      console.error('Update donation status error:', error);
    }
    res.status(error.status || 500).json({ error: error.message || 'Server error updating status.' });
  }
}

/**
 * Cancel a donation application by the donor inside a MongoDB transaction.
 */
async function cancelDonation(req, res) {
  const { id } = req.params;
  if (!isValidObjectId(id)) {
    return res.status(400).json({ error: 'Invalid donation application ID.' });
  }

  try {
    const updated = await donationService.cancelDonationTransaction({
      donationId: id,
      donorId: req.user.id
    });
    res.json(updated);
  } catch (error) {
    if (isTransactionConflictError(error)) {
      return res.status(409).json({ error: 'Application state changed concurrently. Please refresh.' });
    }
    if (!error.status || error.status >= 500) {
      console.error('Cancel donation error:', error);
    }
    res.status(error.status || 500).json({ error: error.message || 'Server error cancelling donation.' });
  }
}

/**
 * Fetch certificate details for a completed donation.
 */
async function getCertificate(req, res) {
  const { id } = req.params;
  if (!isValidObjectId(id)) {
    return res.status(400).json({ error: 'Invalid donation ID.' });
  }

  try {
    const donation = await donationService.findByIdWithDetails(id);
    if (!donation || !donation.request) {
      return res.status(404).json({ error: 'Donation record not found.' });
    }

    if (donation.donorId !== req.user.id && donation.request.hospitalId !== req.user.id && req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Access forbidden: You cannot view this certificate.' });
    }

    if (donation.status !== 'COMPLETED') {
      return res.status(400).json({ error: 'Donation has not been completed. Certificate is unavailable.' });
    }

    const hosp = await userService.findById(donation.request.hospitalId);

    res.json({
      certificateId: donation.certificateUrl,
      completedAt: donation.completedAt,
      bloodGroup: donation.request.bloodGroup,
      donor: {
        name: donation.donor?.donorProfile?.name,
        gender: donation.donor?.donorProfile?.gender,
        age: donation.donor?.donorProfile?.age
      },
      hospital: {
        name: hosp?.hospitalProfile?.name,
        address: hosp?.hospitalProfile?.address,
        licenseNumber: hosp?.hospitalProfile?.licenseNumber
      }
    });
  } catch (error) {
    res.status(500).json({ error: 'Server error loading certificate.' });
  }
}

export {
  applyDonation,
  getApplicationsByRequest,
  updateDonationStatus,
  cancelDonation,
  getCertificate
};
