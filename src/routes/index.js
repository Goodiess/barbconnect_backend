import express from 'express';
import authRoutes from './authRoutes.js';
import barbershopRoutes from './barbershopRoutes.js';
import reviewRoutes from './reviewRoutes.js';
import bookingsRoutes from './bookingRoutes.js';

const router = express.Router();

router.use('/auth', authRoutes);
router.use('/barbershops', barbershopRoutes);
router.use('/reviews', reviewRoutes);
router.use('/bookings', bookingsRoutes);

router.get('/', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'Barbconnect API Routes',
    availableRoutes: {
      authentication: {
        base: '/api/auth',
        endpoints: [
          'POST /api/auth/register - User registration',
          'POST /api/auth/login - User login',
          'POST /api/auth/refresh-token - Refresh JWT token',
          'POST /api/auth/logout - User logout',
          'GET /api/auth/profile - Get user profile'
        ]
      },
      barbershops: {
        base: '/api/barbershops',
        endpoints: [
          'POST /api/barbershops/create - Create barbershop (barber only)',
          'GET /api/barbershops - Get all barbershops',
          'GET /api/barbershops/nearby - Get nearby barbershops',
          'GET /api/barbershops/:id - Get barbershop by ID',
          'PUT /api/barbershops/:id - Update barbershop (owner only)',
          'DELETE /api/barbershops/:id - Delete barbershop (owner only)'
        ]
      },
      reviews: {
        base: '/api/reviews',
        endpoints: [
          'POST /api/reviews/:barbershopId - Add review (client only)',
          'GET /api/reviews/:barbershopId - Get barbershop reviews',
          'PUT /api/reviews/:id - Update review (author only)',
          'DELETE /api/reviews/:id - Delete review (author only)',
          'GET /api/reviews/user/my-reviews - Get user reviews'
        ]
      },
      bookings: {
        base: '/api/bookings',
        endpoints: [
          'POST /api/bookings - Create new booking',
          'GET /api/bookings/user - Get user bookings with pagination',
          'GET /api/bookings/available-slots - Get available time slots for barber',
          'GET /api/bookings/barbershop/:barbershopId - Get barbershop bookings (owner/admin only)',
          'GET /api/bookings/:id - Get booking by ID',
          'PUT /api/bookings/:id - Update booking (owner only)',
          'PATCH /api/bookings/:id/cancel - Cancel booking (owner only)',
          'PATCH /api/bookings/;id/reschedule - Reschedule booking ( barber only)',
                    'PATCH /api/bookings/:id/approve - Approve booking (barber only)',
          'PATCH /api/bookings/:id/reject - Reject booking (barber only)',

        ]
      },
      upload: {
        base: '/api/upload',
        endpoints: [
          'POST /api/upload/single - Upload single image',
          'POST /api/upload/multiple - Upload multiple images',
          'DELETE /api/upload/image - Delete image'
        ]
      }
    }
  });
});

export default router;