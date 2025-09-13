import express from 'express';
import { 
  addReview, 
  getReviews, 
  updateReview, 
  deleteReview, 
  getUserReviews 
} from '../controllers/reviewController.js';
import authMiddleware from '../middleware/authMiddleware.js';

const router = express.Router();

router.post('/add/:barbershopId', authMiddleware, addReview);
router.get('/:barbershopId', getReviews);
router.put('/:id', authMiddleware, updateReview);
router.delete('/:id', authMiddleware, deleteReview);
router.get('/user/my-reviews', authMiddleware, getUserReviews);

export default router;