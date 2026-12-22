import '../config.js';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import connectDB from '../db.js';
import { User } from '../models/mongooseModels.js';
import { validateEmail, validatePassword } from '../utils/validation.js';

/**
 * Controlled CLI script to provision an ADMIN account.
 * Usage: node src/scripts/createAdmin.js <email> <password>
 * Or via environment variables ADMIN_EMAIL and ADMIN_PASSWORD.
 */
async function createAdmin() {
  const rawEmail = process.argv[2] || process.env.ADMIN_EMAIL;
  const rawPassword = process.argv[3] || process.env.ADMIN_PASSWORD;

  const emailCheck = validateEmail(rawEmail);
  if (!emailCheck.valid) {
    console.error(emailCheck.error);
    process.exit(1);
  }

  const passwordCheck = validatePassword(rawPassword);
  if (!passwordCheck.valid) {
    console.error(passwordCheck.error);
    process.exit(1);
  }

  try {
    await connectDB();

    const existing = await User.findOne({ email: emailCheck.email }).lean();
    if (existing) {
      console.error(`Account with email ${emailCheck.email} already exists (role: ${existing.role}).`);
      process.exitCode = 1;
      return;
    }

    const hashedPassword = await bcrypt.hash(rawPassword, 10);
    const admin = await User.create({
      email: emailCheck.email,
      password: hashedPassword,
      role: 'ADMIN'
    });

    console.log(`Admin account created successfully: ${admin.email} (id: ${admin._id.toString()})`);
  } catch (error) {
    console.error('Failed to create admin account:', error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

createAdmin();
