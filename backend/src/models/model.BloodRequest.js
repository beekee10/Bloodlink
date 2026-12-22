import mongoose from 'mongoose';
import { REQUEST_STATUSES } from '../utils/eligibility.js';

const BloodRequestSchema = new mongoose.Schema({
  hospitalId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  bloodGroup: { type: String, required: true },
  description: { type: String, required: true },
  requiredBefore: { type: Date, required: true },
  radius: { type: Number, required: true },
  status: { type: String, enum: REQUEST_STATUSES, default: 'OPEN' },
  selectedDonorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  selectedApplicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Donation', default: null }
}, { timestamps: true });

BloodRequestSchema.index({ status: 1, requiredBefore: 1 });
BloodRequestSchema.index({ hospitalId: 1, createdAt: -1 });

const BloodRequest = mongoose.models.BloodRequest || mongoose.model('BloodRequest', BloodRequestSchema);

export default BloodRequest;
