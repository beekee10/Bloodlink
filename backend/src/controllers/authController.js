import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import * as userService from '../services/userService.js';
import { extractAndValidateCoordinates } from '../utils/geoValidation.js';
import {
  sanitizeString,
  validateDonorDetails,
  validateEmail,
  validatePassword
} from '../utils/validation.js';

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET environment variable is not defined');
}

const ALLOWED_PUBLIC_ROLES = ['DONOR', 'HOSPITAL'];

const generateToken = (user) => {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
};

/**
 * Register a new DONOR or HOSPITAL user with profile.
 * Administrator registration is strictly disallowed via public signup.
 */
async function register(req, res) {
  const { email, password, role, name, phone, address, latitude, longitude, additionalDetails } = req.body;

  const emailCheck = validateEmail(email);
  if (!emailCheck.valid) {
    return res.status(400).json({ error: emailCheck.error });
  }

  const passwordCheck = validatePassword(password);
  if (!passwordCheck.valid) {
    return res.status(400).json({ error: passwordCheck.error });
  }

  const normalizedRole = sanitizeString(role).toUpperCase();
  if (!ALLOWED_PUBLIC_ROLES.includes(normalizedRole)) {
    return res.status(403).json({
      error: 'Public registration is restricted to DONOR and HOSPITAL roles.'
    });
  }

  const cleanName = sanitizeString(name);
  if (!cleanName) {
    return res.status(400).json({ error: 'Name is required.' });
  }

  const coordCheck = extractAndValidateCoordinates({ latitude, longitude });
  if (!coordCheck.valid) {
    return res.status(400).json({ error: coordCheck.error });
  }

  let validatedDetails = {};
  if (normalizedRole === 'DONOR') {
    const donorCheck = validateDonorDetails(additionalDetails || {}, { partial: false });
    if (!donorCheck.valid) {
      return res.status(400).json({ error: donorCheck.error });
    }
    validatedDetails = donorCheck.data;
  } else {
    const licenseNumber = sanitizeString(additionalDetails?.licenseNumber);
    if (!licenseNumber) {
      return res.status(400).json({ error: 'Medical license number is required for hospital registration.' });
    }
    validatedDetails = { licenseNumber };
  }

  try {
    const existingUser = await userService.findByEmail(emailCheck.email);
    if (existingUser) {
      return res.status(409).json({ error: 'User with this email already exists.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const result = await userService.createUserWithProfile({
      email: emailCheck.email,
      password: hashedPassword,
      role: normalizedRole,
      name: cleanName,
      phone: sanitizeString(phone),
      address: sanitizeString(address),
      latitude: coordCheck.latitude,
      longitude: coordCheck.longitude,
      additionalDetails: validatedDetails
    });

    const userWithProfile = await userService.findById(result.id);
    const token = generateToken(userWithProfile);

    res.status(201).json({
      token,
      user: {
        id: userWithProfile.id,
        email: userWithProfile.email,
        role: userWithProfile.role,
        profile: userWithProfile.role === 'DONOR' ? userWithProfile.donorProfile : userWithProfile.hospitalProfile
      }
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ error: 'User with this email already exists.' });
    }
    console.error('Registration error:', error);
    res.status(error.status || 500).json({ error: error.message || 'Server error during registration.' });
  }
}

/**
 * Login existing user.
 */
async function login(req, res) {
  const { email, password } = req.body;

  const emailCheck = validateEmail(email);
  if (!emailCheck.valid || !password) {
    return res.status(400).json({ error: 'Please provide a valid email and password.' });
  }

  try {
    const user = await userService.findByEmailWithPassword(emailCheck.email);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = generateToken(user);
    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        profile: user.role === 'DONOR' ? user.donorProfile : user.hospitalProfile
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Server error during login.' });
  }
}

/**
 * Get current session info (expects authenticateToken middleware).
 */
async function getMe(req, res) {
  try {
    const user = await userService.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    res.json({
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        profile: user.role === 'DONOR' ? user.donorProfile : user.hospitalProfile
      }
    });
  } catch (error) {
    console.error('getMe error:', error);
    res.status(500).json({ error: 'Server error loading session.' });
  }
}

export {
  register,
  login,
  getMe
};
