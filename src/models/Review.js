import mongoose from 'mongoose';

const reviewSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  barbershop: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Barbershop',
    required: true
  },
  rating: {
    type: Number,
    min: 1,
    max: 5,
    required: true
  },
  comment: String
}, {
  timestamps: true
});

// Prevent duplicate reviews by same user on same shop
reviewSchema.index({ user: 1, barbershop: 1 }, { unique: true });

const Review = mongoose.model('Review', reviewSchema);

export default Review;
