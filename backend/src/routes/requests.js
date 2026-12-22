import express from 'express';
import { authenticateToken, checkRole } from '../middleware/auth.js';
import { createRequest, getAllRequests, getRequestById, selectDonor, reopenRequest, closeRequest } from '../controllers/requestController.js';

const router = express.Router();

// 1. CREATE BLOOD REQUEST (With Automatic Nearby Matching & Notifications)
router.post('/', authenticateToken, checkRole(['HOSPITAL']), createRequest);

// 2. LIST ALL BLOOD REQUESTS (Admin only)
router.get('/', authenticateToken, checkRole(['ADMIN']), getAllRequests);

// 3. GET BLOOD REQUEST BY ID (Owning Hospital or Admin)
router.get('/:id', authenticateToken, checkRole(['HOSPITAL', 'ADMIN']), getRequestById);

// 4. SELECT ONE DONOR APPLICATION FOR REQUEST
router.post('/:id/select', authenticateToken, checkRole(['HOSPITAL']), selectDonor);

// 5. REOPEN REQUEST AFTER SELECTED DONOR CANCELS
router.put('/:id/reopen', authenticateToken, checkRole(['HOSPITAL']), reopenRequest);

// 6. CANCEL REQUEST
router.put('/:id/close', authenticateToken, checkRole(['HOSPITAL']), closeRequest);

export default router;
