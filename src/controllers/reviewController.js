import Review from '../models/Review.js';
import mongoose from 'mongoose';

const addReview = async (req, res) => {
  try {
    if (!req.user || req.user.role !== 'client') {
      return res.status(403).json({
        status: 'error',
        message: 'Access denied. Only clients can leave reviews',
        code: 'UNAUTHORIZED_ROLE'
      });
    }

    const { barbershopId } = req.params;
    const { rating, comment } = req.body;

    if (!barbershopId || !barbershopId.match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid barbershop ID format',
        code: 'INVALID_BARBERSHOP_ID'
      });
    }

    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({
        status: 'error',
        message: 'Rating must be between 1 and 5',
        code: 'INVALID_RATING'
      });
    }

    if (!comment || comment.trim().length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Review comment is required',
        code: 'MISSING_COMMENT'
      });
    }

    const review = new Review({
      user: req.user._id,
      barbershop: barbershopId,
      rating: parseInt(rating),
      comment: comment.trim()
    });

    await review.save();
    await review.populate('user', 'name email');

    return res.status(201).json({
      status: 'success',
      message: 'Review added successfully',
      data: review
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        status: 'error',
        message: 'You have already reviewed this barbershop',
        code: 'DUPLICATE_REVIEW'
      });
    }

    if (err.name === 'ValidationError') {
      return res.status(400).json({
        status: 'error',
        message: 'Validation failed',
        code: 'VALIDATION_ERROR',
        details: Object.values(err.errors).map(e => e.message)
      });
    }

    if (err.name === 'CastError' && err.path === 'barbershop') {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid barbershop ID',
        code: 'INVALID_BARBERSHOP_REFERENCE'
      });
    }

    return res.status(500).json({
      status: 'error',
      message: 'Failed to add review',
      code: 'INTERNAL_SERVER_ERROR',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  }
};

const getReviews = async (req, res) => {
  try {
    const { barbershopId } = req.params;
    const { page = 1, limit = 10, sort = '-createdAt' } = req.query;

    if (!barbershopId || !barbershopId.match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid barbershop ID format',
        code: 'INVALID_BARBERSHOP_ID'
      });
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const reviews = await Review.find({ barbershop: barbershopId })
      .populate('user', 'name')
      .populate('barbershop', 'name')
      .sort(sort)
      .skip(skip)
      .limit(parseInt(limit));

    const totalReviews = await Review.countDocuments({ barbershop: barbershopId });

    const avgRating = await Review.aggregate([
      { $match: { barbershop: new mongoose.Types.ObjectId(barbershopId) } },
      { $group: { _id: null, averageRating: { $avg: '$rating' }, totalReviews: { $sum: 1 } } }
    ]);

    const statistics = avgRating.length > 0 
      ? {
          averageRating: Math.round(avgRating[0].averageRating * 10) / 10,
          totalReviews: avgRating[0].totalReviews
        }
      : { averageRating: 0, totalReviews: 0 };

    return res.status(200).json({
      status: 'success',
      message: 'Reviews retrieved successfully',
      data: {
        reviews,
        statistics,
        pagination: {
          current: parseInt(page),
          total: Math.ceil(totalReviews / parseInt(limit)),
          count: reviews.length,
          totalReviews
        }
      }
    });
  } catch (err) {
    return res.status(500).json({
      status: 'error',
      message: 'Failed to retrieve reviews',
      code: 'INTERNAL_SERVER_ERROR',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  }
};

const updateReview = async (req, res) => {
  try {
    if (!req.user || req.user.role !== 'client') {
      return res.status(403).json({
        status: 'error',
        message: 'Access denied. Only clients can update reviews',
        code: 'UNAUTHORIZED_ROLE'
      });
    }

    const { id } = req.params;
    const { rating, comment } = req.body;

    if (!id || !id.match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid review ID format',
        code: 'INVALID_REVIEW_ID'
      });
    }

    const review = await Review.findOne({
      _id: id,
      user: req.user._id
    });

    if (!review) {
      return res.status(404).json({
        status: 'error',
        message: 'Review not found or you are not authorized to update it',
        code: 'REVIEW_NOT_FOUND'
      });
    }

    const updates = {};
    if (rating !== undefined) {
      if (rating < 1 || rating > 5) {
        return res.status(400).json({
          status: 'error',
          message: 'Rating must be between 1 and 5',
          code: 'INVALID_RATING'
        });
      }
      updates.rating = parseInt(rating);
    }

    if (comment !== undefined) {
      if (comment.trim().length === 0) {
        return res.status(400).json({
          status: 'error',
          message: 'Review comment cannot be empty',
          code: 'EMPTY_COMMENT'
        });
      }
      updates.comment = comment.trim();
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'No valid fields to update',
        code: 'NO_UPDATES_PROVIDED'
      });
    }

    Object.assign(review, updates);
    review.updatedAt = new Date();
    await review.save();
    await review.populate('user', 'name email');

    return res.status(200).json({
      status: 'success',
      message: 'Review updated successfully',
      data: review
    });
  } catch (err) {
    if (err.name === 'ValidationError') {
      return res.status(400).json({
        status: 'error',
        message: 'Validation failed',
        code: 'VALIDATION_ERROR',
        details: Object.values(err.errors).map(e => e.message)
      });
    }

    return res.status(500).json({
      status: 'error',
      message: 'Failed to update review',
      code: 'INTERNAL_SERVER_ERROR',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  }
};

const deleteReview = async (req, res) => {
  try {
    if (!req.user || req.user.role !== 'client') {
      return res.status(403).json({
        status: 'error',
        message: 'Access denied. Only clients can delete reviews',
        code: 'UNAUTHORIZED_ROLE'
      });
    }

    const { id } = req.params;

    if (!id || !id.match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid review ID format',
        code: 'INVALID_REVIEW_ID'
      });
    }

    const review = await Review.findOneAndDelete({
      _id: id,
      user: req.user._id
    });

    if (!review) {
      return res.status(404).json({
        status: 'error',
        message: 'Review not found or you are not authorized to delete it',
        code: 'REVIEW_NOT_FOUND'
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Review deleted successfully',
      data: {
        deletedId: id,
        deletedRating: review.rating
      }
    });
  } catch (err) {
    return res.status(500).json({
      status: 'error',
      message: 'Failed to delete review',
      code: 'INTERNAL_SERVER_ERROR',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  }
};

const getUserReviews = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        status: 'error',
        message: 'Authentication required',
        code: 'AUTHENTICATION_REQUIRED'
      });
    }

    const { page = 1, limit = 10 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const reviews = await Review.find({ user: req.user._id })
      .populate('barbershop', 'name address')
      .sort('-createdAt')
      .skip(skip)
      .limit(parseInt(limit));

    const totalReviews = await Review.countDocuments({ user: req.user._id });

    return res.status(200).json({
      status: 'success',
      message: 'User reviews retrieved successfully',
      data: {
        reviews,
        pagination: {
          current: parseInt(page),
          total: Math.ceil(totalReviews / parseInt(limit)),
          count: reviews.length,
          totalReviews
        }
      }
    });
  } catch (err) {
    return res.status(500).json({
      status: 'error',
      message: 'Failed to retrieve user reviews',
      code: 'INTERNAL_SERVER_ERROR',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  }
};

export {
  addReview,
  getReviews,
  updateReview,
  deleteReview,
  getUserReviews
};