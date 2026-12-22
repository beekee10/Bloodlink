import mongoose from 'mongoose';
import { DONATION_STATUSES } from '../utils/eligibility.js';

const DonationSchema = new mongoose.Schema({
  requestId: { type: mongoose.Schema.Types.ObjectId, ref: 'BloodRequest', required: true },
  donorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  status: { type: String, enum: DONATION_STATUSES, default: 'APPLIED' },
  scheduledDate: Date,
  completedAt: Date,
  certificateUrl: String
}, { timestamps: true });

DonationSchema.index({ requestId: 1, donorId: 1 }, { unique: true });

const Donation = mongoose.models.Donation || mongoose.model('Donation', DonationSchema);

export default Donation;
