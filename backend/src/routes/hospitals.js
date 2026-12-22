import express from 'express';
import { authenticateToken, checkRole } from '../middleware/auth.js';
import { getProfile, updateProfile, getDashboard } from '../controllers/hospitalController.js';

const router = express.Router();

// Get Hospital Profile
router.get('/profile', authenticateToken, checkRole(['HOSPITAL']), getProfile);

// Update Hospital Profile
router.put('/profile', authenticateToken, checkRole(['HOSPITAL']), updateProfile);

// Get Hospital Dashboard Analytics & Stats
router.get('/dashboard', authenticateToken, checkRole(['HOSPITAL']), getDashboard);

export default router;
