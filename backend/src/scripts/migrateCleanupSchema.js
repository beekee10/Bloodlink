import '../config.js';
import mongoose from 'mongoose';
import connectDB from '../db.js';
import {
  User,
  DonorProfile,
  HospitalProfile,
  BloodRequest,
  Donation,
  Notification
} from '../models/mongooseModels.js';

/**
 * Safely removes obsolete schema fields from existing documents without
 * deleting collections or user/donation history, and syncs all Mongoose indexes.
 */
async function runCleanupMigration() {
  try {
    await connectDB();

    const donorResult = await mongoose.connection.collection('donorprofiles').updateMany(
      {},
      { $unset: { profilePicture: '', location: '' } }
    );

    const hospitalResult = await mongoose.connection.collection('hospitalprofiles').updateMany(
      {},
      {
        $unset: {
          subscriptionStatus: '',
          trialEndsAt: '',
          subscriptionEndsAt: '',
          subscriptionPlan: '',
          billingCycle: '',
          subscriptionStartedAt: '',
          location: ''
        }
      }
    );

    const requestResult = await mongoose.connection.collection('bloodrequests').updateMany(
      {},
      {
        $unset: {
          aiPriority: '',
          aiScore: '',
          aiReason: '',
          unitsRequired: '',
          emergencyLevel: ''
        }
      }
    );

    await Promise.all([
      User.syncIndexes(),
      DonorProfile.syncIndexes(),
      HospitalProfile.syncIndexes(),
      BloodRequest.syncIndexes(),
      Donation.syncIndexes(),
      Notification.syncIndexes()
    ]);

    console.log('Schema Cleanup Migration Summary:');
    console.log(`  donorprofiles modified: ${donorResult.modifiedCount}`);
    console.log(`  hospitalprofiles modified: ${hospitalResult.modifiedCount}`);
    console.log(`  bloodrequests modified: ${requestResult.modifiedCount}`);
    console.log('  All collection indexes synced successfully.');
  } catch (error) {
    console.error('Cleanup migration failed:', error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

runCleanupMigration();
