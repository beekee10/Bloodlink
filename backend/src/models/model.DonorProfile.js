import mongoose from 'mongoose';

const DonorProfileSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  name: { type: String, required: true },
  phone: { type: String, default: '' },
  bloodGroup: { type: String, default: 'O+' },
  age: { type: Number, default: 25 },
  gender: { type: String, default: 'Male' },
  weight: { type: Number, default: 70 },
  address: { type: String, default: '' },
  latitude: {
    type: Number,
    required: true,
    min: [-90, 'Latitude must be >= -90'],
    max: [90, 'Latitude must be <= 90']
  },
  longitude: {
    type: Number,
    required: true,
    min: [-180, 'Longitude must be >= -180'],
    max: [180, 'Longitude must be <= 180']
  },
  availability: { type: Boolean, default: true },
  lastDonationDate: { type: Date, default: null }
}, { timestamps: true });

DonorProfileSchema.index({ bloodGroup: 1, availability: 1 });

const DonorProfile = mongoose.models.DonorProfile || mongoose.model('DonorProfile', DonorProfileSchema);

export default DonorProfile;
