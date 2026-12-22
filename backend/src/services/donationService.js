import mongoose from 'mongoose';
import { Donation, BloodRequest, DonorProfile, HospitalProfile } from '../models/mongooseModels.js';
import { runInTransaction } from '../utils/transaction.js';
import {
  canTransitionDonation,
  canTransitionRequest,
  checkPreliminaryDonorEligibility,
  isRequestExpired
} from '../utils/eligibility.js';
import { createNotification, createBulkNotifications } from './notificationService.js';
import AppError from '../utils/appError.js';

function formatDonation(doc) {
  if (!doc) return null;
  return {
    ...doc,
    id: doc._id.toString(),
    requestId: doc.requestId?._id ? doc.requestId._id.toString() : doc.requestId.toString(),
    donorId: doc.donorId?._id ? doc.donorId._id.toString() : doc.donorId.toString()
  };
}

/**
 * Submit a donor application inside an ACID transaction using a conditional write on BloodRequest
 * so concurrent donor selection cannot race with late applications.
 */
async function applyDonationTransaction({ requestId, donorId }) {
  const reqObjId = new mongoose.Types.ObjectId(requestId);
  const donorObjId = new mongoose.Types.ObjectId(donorId);

  try {
    return await runInTransaction(async (session) => {
      const now = new Date();

      // Conditional write on shared BloodRequest document inside transaction
      const openRequest = await BloodRequest.findOneAndUpdate(
        {
          _id: reqObjId,
          status: 'OPEN',
          requiredBefore: { $gt: now }
        },
        { $set: { updatedAt: now } },
        { returnDocument: 'after', session }
      ).lean();

      if (!openRequest) {
        const existingReq = await BloodRequest.findById(reqObjId).session(session).lean();
        if (!existingReq) {
          throw new AppError('Blood request not found.', 404);
        }
        if (existingReq.status === 'EXPIRED' || (existingReq.status === 'OPEN' && isRequestExpired(existingReq, now))) {
          throw new AppError('This blood request has expired and is no longer accepting applications.', 400);
        }
        throw new AppError(`This blood request is no longer accepting applications (status: ${existingReq.status}).`, 409);
      }

      const donorProfile = await DonorProfile.findOne({ userId: donorObjId }).session(session).lean();
      const eligibility = checkPreliminaryDonorEligibility(donorProfile, openRequest.bloodGroup, { now });
      if (!eligibility.eligible) {
        throw new AppError(eligibility.reason, 400);
      }

      const existingApp = await Donation.findOne({
        requestId: reqObjId,
        donorId: donorObjId
      }).session(session).lean();

      let savedDonation;
      if (existingApp) {
        if (existingApp.status === 'REJECTED') {
          // Request was reopened after an earlier round; reuse unique record cleanly
          savedDonation = await Donation.findOneAndUpdate(
            { _id: existingApp._id, status: 'REJECTED' },
            {
              $set: {
                status: 'APPLIED',
                scheduledDate: null,
                completedAt: null,
                certificateUrl: null
              }
            },
            { returnDocument: 'after', session }
          ).lean();
        } else {
          throw new AppError('You have already applied to this blood request.', 409);
        }
      } else {
        const [created] = await Donation.create([{
          requestId: reqObjId,
          donorId: donorObjId,
          status: 'APPLIED'
        }], { session });
        savedDonation = created.toObject();
      }

      await createNotification(
        openRequest.hospitalId,
        'New Donor Application',
        `${donorProfile.name} (${donorProfile.bloodGroup}) has applied to your ${openRequest.bloodGroup} blood request.`,
        session
      );

      return formatDonation(savedDonation);
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError('You have already applied to this blood request.', 409);
    }
    throw error;
  }
}

/**
 * Atomically select one donor for an OPEN request inside a MongoDB transaction.
 * Rejects remaining APPLIED applications and notifies all affected donors.
 */
async function selectDonorTransaction({ requestId, hospitalId, applicationId }) {
  const reqObjId = new mongoose.Types.ObjectId(requestId);
  const hospObjId = new mongoose.Types.ObjectId(hospitalId);
  const appObjId = new mongoose.Types.ObjectId(applicationId);

  return runInTransaction(async (session) => {
    const now = new Date();

    const application = await Donation.findById(appObjId).session(session).lean();
    if (!application || application.requestId.toString() !== requestId) {
      throw new AppError('Application not found for this blood request.', 404);
    }
    if (application.status !== 'APPLIED') {
      throw new AppError(`Only APPLIED applications can be selected (current status: ${application.status}).`, 400);
    }

    // Conditional atomic update on shared BloodRequest document
    const updatedRequest = await BloodRequest.findOneAndUpdate(
      {
        _id: reqObjId,
        hospitalId: hospObjId,
        status: 'OPEN',
        requiredBefore: { $gt: now }
      },
      {
        $set: {
          status: 'ASSIGNED',
          selectedDonorId: application.donorId,
          selectedApplicationId: application._id
        }
      },
      { returnDocument: 'after', session }
    ).lean();

    if (!updatedRequest) {
      const existingReq = await BloodRequest.findById(reqObjId).session(session).lean();
      if (!existingReq) {
        throw new AppError('Blood request not found.', 404);
      }
      if (existingReq.hospitalId.toString() !== hospitalId) {
        throw new AppError('Unauthorized: You can only select donors for your own requests.', 403);
      }
      if (existingReq.status === 'OPEN' && isRequestExpired(existingReq, now)) {
        throw new AppError('Cannot select a donor because the request deadline has passed.', 400);
      }
      throw new AppError(`Cannot select a donor because this request is ${existingReq.status}.`, 409);
    }

    const selectedApp = await Donation.findOneAndUpdate(
      { _id: appObjId, requestId: reqObjId, status: 'APPLIED' },
      { $set: { status: 'SELECTED' } },
      { returnDocument: 'after', session }
    ).lean();

    if (!selectedApp) {
      throw new AppError('Selected application is no longer available.', 409);
    }

    const othersToReject = await Donation.find({
      requestId: reqObjId,
      _id: { $ne: appObjId },
      status: 'APPLIED'
    }).select('donorId').session(session).lean();

    if (othersToReject.length > 0) {
      await Donation.updateMany(
        { requestId: reqObjId, _id: { $ne: appObjId }, status: 'APPLIED' },
        { $set: { status: 'REJECTED' } },
        { session }
      );
    }

    const hospitalProfile = await HospitalProfile.findOne({ userId: hospObjId }).session(session).lean();
    const hospitalName = hospitalProfile?.name || 'The hospital';

    await createNotification(
      application.donorId,
      'You Were Selected to Donate!',
      `${hospitalName} has selected you for their ${updatedRequest.bloodGroup} blood request. They will schedule your appointment shortly.`,
      session
    );

    if (othersToReject.length > 0) {
      await createBulkNotifications(
        othersToReject.map(d => d.donorId),
        'Blood Request Assigned',
        `${hospitalName} has selected another donor for their ${updatedRequest.bloodGroup} blood request. Thank you for applying!`,
        session
      );
    }

    return {
      request: {
        ...updatedRequest,
        id: updatedRequest._id.toString(),
        hospitalId: updatedRequest.hospitalId.toString(),
        selectedDonorId: updatedRequest.selectedDonorId.toString(),
        selectedApplicationId: updatedRequest.selectedApplicationId.toString()
      },
      selectedApplication: formatDonation(selectedApp),
      rejectedCount: othersToReject.length
    };
  });
}

/**
 * Find donation by ID, including associated request.
 */
async function findById(id) {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
  const donation = await Donation.findById(id).populate('requestId').lean();
  if (!donation) return null;

  donation.id = donation._id.toString();
  donation.donorId = donation.donorId.toString();

  const reqObj = donation.requestId;
  if (reqObj && reqObj._id) {
    donation.request = {
      ...reqObj,
      id: reqObj._id.toString(),
      hospitalId: reqObj.hospitalId.toString(),
      selectedDonorId: reqObj.selectedDonorId ? reqObj.selectedDonorId.toString() : null,
      selectedApplicationId: reqObj.selectedApplicationId ? reqObj.selectedApplicationId.toString() : null
    };
    donation.requestId = reqObj._id.toString();
  } else {
    donation.request = null;
    donation.requestId = donation.requestId ? donation.requestId.toString() : '';
  }

  return donation;
}

/**
 * Find donation by ID with full details (donor profile & request) for certificates (password excluded).
 */
async function findByIdWithDetails(id) {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
  const donation = await Donation.findById(id)
    .populate('donorId', '-password')
    .populate('requestId')
    .lean();

  if (!donation) return null;

  donation.id = donation._id.toString();

  const donorObj = donation.donorId;
  if (donorObj && donorObj._id) {
    donation.donor = {
      ...donorObj,
      id: donorObj._id.toString()
    };
    donation.donorId = donorObj._id.toString();

    const donorProfile = await DonorProfile.findOne({ userId: donorObj._id }).lean();
    if (donorProfile) {
      donorProfile.id = donorProfile._id.toString();
      donorProfile.userId = donorProfile.userId.toString();
    }
    donation.donor.donorProfile = donorProfile;
  } else {
    donation.donor = null;
    donation.donorId = donation.donorId ? donation.donorId.toString() : '';
  }

  const reqObj = donation.requestId;
  if (reqObj && reqObj._id) {
    donation.request = {
      ...reqObj,
      id: reqObj._id.toString(),
      hospitalId: reqObj.hospitalId.toString()
    };
    donation.requestId = reqObj._id.toString();
  } else {
    donation.request = null;
    donation.requestId = donation.requestId ? donation.requestId.toString() : '';
  }

  return donation;
}

/**
 * Find all donations for a specific request, including donor profiles (password excluded).
 */
async function findManyByRequestId(requestId) {
  const apps = await Donation.find({ requestId: new mongoose.Types.ObjectId(requestId) })
    .populate('donorId', '-password')
    .sort({ createdAt: 1 })
    .lean();

  for (const app of apps) {
    app.id = app._id.toString();
    app.requestId = app.requestId.toString();

    const donorObj = app.donorId;
    if (donorObj && donorObj._id) {
      app.donor = {
        ...donorObj,
        id: donorObj._id.toString()
      };
      app.donorId = donorObj._id.toString();

      const donorProfile = await DonorProfile.findOne({ userId: donorObj._id }).lean();
      if (donorProfile) {
        donorProfile.id = donorProfile._id.toString();
        donorProfile.userId = donorProfile.userId.toString();
      }
      app.donor.donorProfile = donorProfile;
    } else {
      app.donor = null;
      app.donorId = app.donorId ? app.donorId.toString() : '';
    }
  }
  return apps;
}

/**
 * Find all donations submitted by a donor, including request details.
 */
async function findManyByDonorId(donorId) {
  const donations = await Donation.find({ donorId: new mongoose.Types.ObjectId(donorId) })
    .populate('requestId')
    .sort({ createdAt: -1 })
    .lean();

  for (const d of donations) {
    d.id = d._id.toString();
    d.donorId = d.donorId.toString();

    const reqObj = d.requestId;
    if (reqObj && reqObj._id) {
      d.request = {
        ...reqObj,
        id: reqObj._id.toString(),
        hospitalId: reqObj.hospitalId.toString()
      };
      d.requestId = reqObj._id.toString();
    } else {
      d.request = null;
      d.requestId = d.requestId ? d.requestId.toString() : '';
    }
  }
  return donations;
}

/**
 * Update donation status (SCHEDULED, COMPLETED, REJECTED) inside an ACID MongoDB transaction.
 * Completing a donation atomically updates DonorProfile.lastDonationDate and BloodRequest.status = COMPLETED.
 */
async function updateDonationStatusTransaction({ donationId, hospitalId, status, scheduledDate }) {
  const donObjId = new mongoose.Types.ObjectId(donationId);
  const hospObjId = new mongoose.Types.ObjectId(hospitalId);

  return runInTransaction(async (session) => {
    const donation = await Donation.findById(donObjId).session(session).lean();
    if (!donation) {
      throw new AppError('Application record not found.', 404);
    }

    const request = await BloodRequest.findById(donation.requestId).session(session).lean();
    if (!request) {
      throw new AppError('Associated blood request not found.', 404);
    }

    if (request.hospitalId.toString() !== hospitalId) {
      throw new AppError('Unauthorized hospital operation.', 403);
    }

    if (!['SCHEDULED', 'COMPLETED', 'REJECTED'].includes(status)) {
      throw new AppError('Invalid status requested.', 400);
    }

    if (!canTransitionDonation(donation.status, status)) {
      throw new AppError(`Cannot transition donation from ${donation.status} to ${status}.`, 400);
    }

    if (status === 'SCHEDULED' && request.status !== 'ASSIGNED') {
      throw new AppError('Only a selected donor on an ASSIGNED request can be scheduled.', 400);
    }
    if (status === 'COMPLETED' && !canTransitionRequest(request.status, 'COMPLETED')) {
      throw new AppError(`Cannot complete donation when blood request is ${request.status}.`, 400);
    }
    if (status === 'REJECTED' && request.status !== 'OPEN') {
      throw new AppError('Only pending applications on an OPEN request can be rejected individually.', 400);
    }

    const updateFields = { status };
    if (status === 'SCHEDULED') {
      updateFields.scheduledDate = new Date(scheduledDate);
    } else if (status === 'COMPLETED') {
      updateFields.completedAt = new Date();
      updateFields.certificateUrl = `BLOODLINK-CERT-${donObjId.toString()}-${Date.now().toString().slice(-4)}`;
    }

    const updatedDonation = await Donation.findOneAndUpdate(
      { _id: donObjId, status: donation.status },
      { $set: updateFields },
      { returnDocument: 'after', session }
    ).lean();

    if (!updatedDonation) {
      throw new AppError('Application status changed concurrently. Please refresh.', 409);
    }

    if (status === 'COMPLETED') {
      const completionDate = updateFields.completedAt;
      await DonorProfile.findOneAndUpdate(
        { userId: donation.donorId },
        { $set: { lastDonationDate: completionDate } },
        { session }
      );
      await BloodRequest.findOneAndUpdate(
        { _id: request._id, status: 'ASSIGNED' },
        { $set: { status: 'COMPLETED' } },
        { session }
      );
    }

    const hospitalProfile = await HospitalProfile.findOne({ userId: hospObjId }).session(session).lean();
    const hospitalName = hospitalProfile?.name || 'The hospital';

    let notificationTitle = 'Donation Application Updated';
    let notificationMsg = `Your application status is now ${status}.`;

    if (status === 'SCHEDULED') {
      notificationTitle = 'Donation Appointment Scheduled';
      notificationMsg = `Your donation is scheduled at ${hospitalName} for ${new Date(scheduledDate).toLocaleString()}.`;
    } else if (status === 'COMPLETED') {
      notificationTitle = 'Donation Completed! Thank You!';
      notificationMsg = `You successfully donated blood at ${hospitalName}. Your certificate is ready in your donation history.`;
    } else if (status === 'REJECTED') {
      notificationTitle = 'Application Not Accepted';
      notificationMsg = `Your donation application to ${hospitalName} was not accepted.`;
    }

    await createNotification(donation.donorId, notificationTitle, notificationMsg, session);

    return formatDonation(updatedDonation);
  });
}

/**
 * Cancel a donation application by the donor inside a MongoDB transaction.
 */
async function cancelDonationTransaction({ donationId, donorId }) {
  const donObjId = new mongoose.Types.ObjectId(donationId);
  const donorObjId = new mongoose.Types.ObjectId(donorId);

  return runInTransaction(async (session) => {
    const donation = await Donation.findById(donObjId).session(session).lean();
    if (!donation) {
      throw new AppError('Donation application not found.', 404);
    }

    if (donation.donorId.toString() !== donorId) {
      throw new AppError('Unauthorized: You can only cancel your own application.', 403);
    }

    if (!canTransitionDonation(donation.status, 'CANCELLED')) {
      throw new AppError(`Cannot cancel an application with status ${donation.status}.`, 400);
    }

    const request = await BloodRequest.findById(donation.requestId).session(session).lean();
    if (!request) {
      throw new AppError('Associated blood request not found.', 404);
    }

    const updated = await Donation.findOneAndUpdate(
      { _id: donObjId, donorId: donorObjId, status: donation.status },
      { $set: { status: 'CANCELLED' } },
      { returnDocument: 'after', session }
    ).lean();

    if (!updated) {
      throw new AppError('Application status changed concurrently. Please refresh.', 409);
    }

    const donorProfile = await DonorProfile.findOne({ userId: donorObjId }).session(session).lean();
    const donorName = donorProfile?.name || 'A donor';
    const wasSelected = request.selectedApplicationId?.toString() === donationId;

    await createNotification(
      request.hospitalId,
      wasSelected ? 'Selected Donor Cancelled' : 'Donor Withdrew Application',
      wasSelected
        ? `${donorName} cancelled their selected donation for ${request.bloodGroup}. You can reopen the blood request to accept new donors.`
        : `${donorName} withdrew their application for ${request.bloodGroup}.`,
      session
    );

    return formatDonation(updated);
  });
}

/**
 * Count total completed donations.
 */
async function countCompleted() {
  return Donation.countDocuments({ status: 'COMPLETED' });
}

/**
 * Count total active/pending donations for a specific hospital.
 */
async function countPendingByHospitalId(hospitalId) {
  const requests = await BloodRequest.find({ hospitalId: new mongoose.Types.ObjectId(hospitalId) }).select('_id').lean();
  const requestIds = requests.map(r => r._id);
  return Donation.countDocuments({
    requestId: { $in: requestIds },
    status: { $in: ['APPLIED', 'SELECTED', 'SCHEDULED'] }
  });
}

/**
 * Count total completed donations for a specific hospital.
 */
async function countCompletedByHospitalId(hospitalId) {
  const requests = await BloodRequest.find({ hospitalId: new mongoose.Types.ObjectId(hospitalId) }).select('_id').lean();
  const requestIds = requests.map(r => r._id);
  return Donation.countDocuments({
    requestId: { $in: requestIds },
    status: 'COMPLETED'
  });
}

export {
  applyDonationTransaction,
  selectDonorTransaction,
  findById,
  findByIdWithDetails,
  findManyByRequestId,
  findManyByDonorId,
  updateDonationStatusTransaction,
  cancelDonationTransaction,
  countCompleted,
  countPendingByHospitalId,
  countCompletedByHospitalId
};
