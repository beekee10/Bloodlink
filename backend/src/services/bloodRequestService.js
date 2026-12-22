import mongoose from 'mongoose';
import { BloodRequest, Donation, HospitalProfile } from '../models/mongooseModels.js';
import { runInTransaction } from '../utils/transaction.js';
import { canTransitionRequest, isRequestExpired } from '../utils/eligibility.js';
import { createBulkNotifications } from './notificationService.js';
import AppError from '../utils/appError.js';

function formatRequest(reqObj) {
  if (!reqObj) return null;
  return {
    ...reqObj,
    id: reqObj._id.toString(),
    hospitalId: reqObj.hospitalId.toString(),
    selectedDonorId: reqObj.selectedDonorId ? reqObj.selectedDonorId.toString() : null,
    selectedApplicationId: reqObj.selectedApplicationId ? reqObj.selectedApplicationId.toString() : null
  };
}

/**
 * Mark overdue OPEN requests as EXPIRED and reject any pending APPLIED applications.
 */
async function expireOverdueRequests(extraFilter = {}) {
  const now = new Date();
  const overdue = await BloodRequest.find({
    ...extraFilter,
    status: 'OPEN',
    requiredBefore: { $lte: now }
  }).select('_id').lean();

  if (overdue.length === 0) return 0;

  const overdueIds = overdue.map(r => r._id);
  await runInTransaction(async (session) => {
    await BloodRequest.updateMany(
      { _id: { $in: overdueIds }, status: 'OPEN', requiredBefore: { $lte: now } },
      { status: 'EXPIRED' },
      { session }
    );
    await Donation.updateMany(
      { requestId: { $in: overdueIds }, status: 'APPLIED' },
      { status: 'REJECTED' },
      { session }
    );
  });

  return overdue.length;
}

/**
 * Create a new blood request.
 */
async function createBloodRequest({
  hospitalId,
  bloodGroup,
  description,
  requiredBefore,
  radius
}) {
  const reqObj = await BloodRequest.create({
    hospitalId: new mongoose.Types.ObjectId(hospitalId),
    bloodGroup,
    description,
    requiredBefore: new Date(requiredBefore),
    radius: Number(radius),
    status: 'OPEN',
    selectedDonorId: null,
    selectedApplicationId: null
  });

  return formatRequest(reqObj.toObject());
}

/**
 * Find blood request by ID.
 */
async function findById(id) {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
  const reqObj = await BloodRequest.findById(id).lean();
  return formatRequest(reqObj);
}

/**
 * Find all blood requests matching conditions.
 */
async function findMany(where = {}) {
  const query = { ...where };
  if (query.hospitalId && typeof query.hospitalId === 'string') {
    query.hospitalId = new mongoose.Types.ObjectId(query.hospitalId);
  }

  const requests = await BloodRequest.find(query).sort({ createdAt: -1 }).lean();
  return requests.map(formatRequest);
}

/**
 * Reopen an ASSIGNED blood request inside a MongoDB transaction after the selected donor cancels.
 */
async function reopenRequestTransaction(requestId, hospitalId) {
  const reqObjId = new mongoose.Types.ObjectId(requestId);
  const hospObjId = new mongoose.Types.ObjectId(hospitalId);
  const now = new Date();

  return runInTransaction(async (session) => {
    const existing = await BloodRequest.findById(reqObjId).session(session).lean();
    if (!existing) {
      throw new AppError('Blood request not found.', 404);
    }
    if (existing.hospitalId.toString() !== hospitalId) {
      throw new AppError('Unauthorized: You can only reopen your own requests.', 403);
    }
    if (isRequestExpired(existing, now)) {
      throw new AppError('Cannot reopen an expired blood request. Please create a new request.', 400);
    }
    if (!canTransitionRequest(existing.status, 'OPEN')) {
      throw new AppError(`Cannot reopen a request with status ${existing.status}.`, 400);
    }

    const activeSelection = await Donation.findOne({
      requestId: reqObjId,
      status: { $in: ['SELECTED', 'SCHEDULED', 'COMPLETED'] }
    }).session(session).lean();

    if (activeSelection) {
      throw new AppError('Cannot reopen request while a selected or scheduled donor is still active.', 400);
    }

    const reopened = await BloodRequest.findOneAndUpdate(
      {
        _id: reqObjId,
        hospitalId: hospObjId,
        status: 'ASSIGNED',
        requiredBefore: { $gt: now }
      },
      {
        $set: {
          status: 'OPEN',
          selectedDonorId: null,
          selectedApplicationId: null
        }
      },
      { returnDocument: 'after', session }
    ).lean();

    if (!reopened) {
      throw new AppError('Blood request state changed concurrently. Please refresh and try again.', 409);
    }

    return formatRequest(reopened);
  });
}

/**
 * Cancel a blood request and reject active applications inside a MongoDB transaction.
 */
async function cancelRequestTransaction(requestId, hospitalId) {
  const reqObjId = new mongoose.Types.ObjectId(requestId);
  const hospObjId = new mongoose.Types.ObjectId(hospitalId);

  return runInTransaction(async (session) => {
    const existing = await BloodRequest.findById(reqObjId).session(session).lean();
    if (!existing) {
      throw new AppError('Blood request not found.', 404);
    }
    if (existing.hospitalId.toString() !== hospitalId) {
      throw new AppError('Unauthorized: You can only cancel your own requests.', 403);
    }
    if (!canTransitionRequest(existing.status, 'CANCELLED')) {
      throw new AppError(`Cannot cancel a request with status ${existing.status}.`, 400);
    }

    const updated = await BloodRequest.findOneAndUpdate(
      { _id: reqObjId, hospitalId: hospObjId, status: { $in: ['OPEN', 'ASSIGNED'] } },
      { $set: { status: 'CANCELLED' } },
      { returnDocument: 'after', session }
    ).lean();

    if (!updated) {
      throw new AppError('Request status changed concurrently. Please refresh.', 409);
    }

    const activeApps = await Donation.find({
      requestId: reqObjId,
      status: { $in: ['APPLIED', 'SELECTED', 'SCHEDULED'] }
    }).select('donorId').session(session).lean();

    if (activeApps.length > 0) {
      await Donation.updateMany(
        { requestId: reqObjId, status: { $in: ['APPLIED', 'SELECTED', 'SCHEDULED'] } },
        { $set: { status: 'REJECTED' } },
        { session }
      );

      const hospitalProfile = await HospitalProfile.findOne({ userId: hospObjId }).session(session).lean();
      const hospitalName = hospitalProfile?.name || 'The hospital';

      await createBulkNotifications(
        activeApps.map(a => a.donorId),
        'Blood Request Cancelled',
        `${hospitalName} has cancelled their ${existing.bloodGroup} blood request.`,
        session
      );
    }

    return formatRequest(updated);
  });
}

/**
 * Count total active (OPEN and unexpired) requests.
 */
async function countActive() {
  return BloodRequest.countDocuments({ status: 'OPEN', requiredBefore: { $gt: new Date() } });
}

/**
 * Count requests for a hospital by status.
 */
async function countByHospitalIdAndStatus(hospitalId, status) {
  return BloodRequest.countDocuments({ hospitalId: new mongoose.Types.ObjectId(hospitalId), status });
}

/**
 * Find all blood requests created by a specific hospital, including applications count.
 */
async function findManyByHospitalId(hospitalId) {
  const requests = await BloodRequest.find({ hospitalId: new mongoose.Types.ObjectId(hospitalId) })
    .sort({ createdAt: -1 })
    .lean();

  const formattedList = [];
  for (const r of requests) {
    const formatted = formatRequest(r);
    const appCount = await Donation.countDocuments({ requestId: r._id });
    formatted._count = { applications: appCount };
    formattedList.push(formatted);
  }
  return formattedList;
}

export {
  expireOverdueRequests,
  createBloodRequest,
  findById,
  findMany,
  reopenRequestTransaction,
  cancelRequestTransaction,
  countActive,
  countByHospitalIdAndStatus,
  findManyByHospitalId
};
