import mongoose from 'mongoose';

const HospitalProfileSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  name: { type: String, required: true },
  address: { type: String, default: '' },
  phone: { type: String, default: '' },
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
  licenseNumber: { type: String, default: 'TEMP-LIC-000' },
  isVerified: { type: Boolean, default: false }
}, { timestamps: true });

const HospitalProfile = mongoose.models.HospitalProfile || mongoose.model('HospitalProfile', HospitalProfileSchema);

export default HospitalProfile;
