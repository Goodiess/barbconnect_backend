import express from 'express';
import {
  createBarbershop,
  getBarbershops,
  getBarbershopById,
  updateBarbershop,
  deleteBarbershop,
  getBarbershopPhotos,
  addBarbershopPhotos,
  deleteBarbershopPhoto
} from '../controllers/barbershopController.js';
import authMiddleware from '../middleware/authMiddleware.js';
import upload from '../config/multer.js';

const router = express.Router();

router.post('/create', authMiddleware, upload.single('profilePic'), createBarbershop);
router.get('/', getBarbershops);
router.get('/:id', getBarbershopById);
router.put('/:id', authMiddleware, updateBarbershop);
router.delete('/:id', authMiddleware, deleteBarbershop);
router.post('/add/:id/photos', 
  authMiddleware, 
  upload.array('photos', 10),
  addBarbershopPhotos
);
router.get('/:id/photos', getBarbershopPhotos);
router.delete('/barbershop/:id/photos', 
  authMiddleware, 
  deleteBarbershopPhoto
);


export default router;