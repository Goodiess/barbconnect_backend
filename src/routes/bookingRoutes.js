import express from 'express';
import {
  createBooking,
  getUserBookings,
  getBookingById,
  updateBooking,
  cancelBooking,
  getBarbershopBookings,
  getAvailableTimeSlots,
  rescheduleBooking,
  approveBooking,
  rejectBooking
} from '../controllers/booking.js';
import authMiddleware from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(authMiddleware);

// Client booking routes
router.post('/', createBooking);
router.get('/user', getUserBookings);
router.get('/available-slots', getAvailableTimeSlots);
router.get('/barbershop/:barbershopId', getBarbershopBookings);
router.get('/:id', getBookingById);
router.put('/:id', updateBooking);
router.patch('/:id/cancel', cancelBooking);
router.patch('/:id/reschedule', rescheduleBooking);
router.patch('/:id/approve', approveBooking);
router.patch('/:id/reject', rejectBooking);

export default router;