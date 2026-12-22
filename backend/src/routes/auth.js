import express from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { register, login, getMe } from '../controllers/authController.js';

const router = express.Router();

// 1. REGISTER USER (DONOR or HOSPITAL only)
router.post('/register', register);

// 2. LOGIN USER
router.post('/login', login);

// 3. GET CURRENT SESSION INFO
router.get('/me', authenticateToken, getMe);

export default router;
