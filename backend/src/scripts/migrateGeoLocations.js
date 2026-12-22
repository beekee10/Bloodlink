import '../config.js';
import mongoose from 'mongoose';
import connectDB from '../db.js';
import { DonorProfile, HospitalProfile } from '../models/mongooseModels.js';
import { extractAndValidateCoordinates } from '../utils/geoValidation.js';

/**
 * Migrates any GeoJSON `location.coordinates: [longitude, latitude]` records
 * back to explicit `latitude` and `longitude` fields and drops `2dsphere` indexes.
 */
async function migrateCollection(collectionName) {
  const collection = mongoose.connection.collection(collectionName);
  const docs = await collection.find({}).toArray();

  let migrated = 0;
  let alreadyValid = 0;

  for (const doc of docs) {
    if (
      Array.isArray(doc.location?.coordinates) &&
      doc.location.coordinates.length === 2
    ) {
      const lon = Number(doc.location.coordinates[0]);
      const lat = Number(doc.location.coordinates[1]);
      const check = extractAndValidateCoordinates({ latitude: lat, longitude: lon });
      if (check.valid) {
        await collection.updateOne(
          { _id: doc._id },
          {
            $set: { latitude: check.latitude, longitude: check.longitude },
            $unset: { location: '' }
          }
        );
        migrated++;
        continue;
      }
    }

    const legacyCheck = extractAndValidateCoordinates({
      latitude: doc.latitude,
      longitude: doc.longitude
    });
    if (legacyCheck.valid) {
      if (doc.location !== undefined) {
        await collection.updateOne({ _id: doc._id }, { $unset: { location: '' } });
      }
      alreadyValid++;
    }
  }

  try {
    await collection.dropIndex('location_2dsphere');
  } catch {
    // Index may not exist
  }

  return { total: docs.length, migrated, alreadyValid };
}

async function runMigration() {
  try {
    await connectDB();

    const donorStats = await migrateCollection('donorprofiles');
    const hospitalStats = await migrateCollection('hospitalprofiles');

    await DonorProfile.syncIndexes();
    await HospitalProfile.syncIndexes();

    console.log('Lat/Lon Migration Summary:');
    console.log('  donorprofiles:', donorStats);
    console.log('  hospitalprofiles:', hospitalStats);
  } catch (error) {
    console.error('Migration failed:', error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

runMigration();
