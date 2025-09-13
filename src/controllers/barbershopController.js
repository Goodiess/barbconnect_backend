import cloudinaryMediaUpload from '../config/cloudinary.js';
import Barbershop from '../models/barberShop.js'
import Review from '../models/Review.js';
import fs from 'fs';

export const createBarbershop = async (req, res) => {
  try {
    console.log('Request user:', req.user);
    console.log('Request body:', req.body);
    console.log('Request file:', req.file);

    if (!req.user || req.user.role !== 'barber') {
      return res.status(403).json({
        status: 'error',
        message: 'Access denied. Only barbers can create barbershops',
        code: 'UNAUTHORIZED_ROLE'
      });
    }

    const { name, description, address, services, location } = req.body;

    // Validate required fields
    if (!name || !address) {
      return res.status(400).json({
        status: 'error',
        message: 'Name and address are required fields',
        code: 'MISSING_REQUIRED_FIELDS'
      });
    }

    // Handle profile picture upload
    let profilePic = null;
    if (req.file) {
      try {
        console.log('Uploading file to Cloudinary:', req.file.path);
        const uploadedProfilePic = await cloudinaryMediaUpload(req.file.path, 'profile-picture');
        profilePic = uploadedProfilePic.url;
        console.log('Cloudinary upload successful:', profilePic);
      } catch (uploadError) {
        console.error('Cloudinary upload error:', uploadError);
        return res.status(500).json({
          status: 'error',
          message: 'Failed to upload profile picture',
          code: 'UPLOAD_ERROR',
          error: process.env.NODE_ENV === 'development' ? uploadError.message : undefined
        });
      }
    }

    // Parse services - handle different input formats
    let parsedServices = services;
    if (typeof services === 'string') {
      try {
        // Try to parse as JSON first
        parsedServices = JSON.parse(services);
      } catch (parseError) {
        // If JSON parsing fails, treat as comma-separated string or single service
        if (services.includes(',')) {
          // Split by comma and trim whitespace
          parsedServices = services.split(',').map(s => s.trim()).filter(s => s.length > 0);
        } else {
          // Single service as string
          parsedServices = [services.trim()];
        }
        console.log('Parsed services from string:', parsedServices);
      }
    }

    // Parse location if it's a string (from form data)
    let parsedLocation = location;
    if (typeof location === 'string' && location) {
      try {
        parsedLocation = JSON.parse(location);
      } catch (parseError) {
        console.error('Location parsing error:', parseError);
        // Location might be optional, so don't fail here
        parsedLocation = null;
      }
    }

    console.log('Creating barbershop with data:', {
      owner: req.user._id,
      name,
      description,
      address,
      services: parsedServices,
      profilePic,
      location: parsedLocation,
    });

    // Create barbershop instance
    const barbershop = new Barbershop({
      owner: req.user._id,
      name,
      description,
      address,
      services: parsedServices,
      profilePic,
      location: parsedLocation,
    });

    // Save to database
    await barbershop.save();
    console.log('Barbershop saved successfully:', barbershop._id);

    return res.status(201).json({
      status: 'success',
      message: 'Barbershop created successfully',
      data: barbershop,
    });

  } catch (err) {
    console.error('Error creating barbershop:', err);

    // Handle Mongoose validation errors
    if (err.name === 'ValidationError') {
      return res.status(400).json({
        status: 'error',
        message: 'Validation failed',
        code: 'VALIDATION_ERROR',
        details: Object.values(err.errors).map(e => ({
          field: e.path,
          message: e.message
        }))
      });
    }

    // Handle duplicate key errors
    if (err.code === 11000) {
      const field = Object.keys(err.keyPattern)[0];
      return res.status(409).json({
        status: 'error',
        message: `Barbershop with this ${field} already exists`,
        code: 'DUPLICATE_ENTRY',
        field
      });
    }

    // Handle cast errors (invalid ObjectId, etc.)
    if (err.name === 'CastError') {
      return res.status(400).json({
        status: 'error',
        message: `Invalid ${err.path}: ${err.value}`,
        code: 'INVALID_DATA_TYPE'
      });
    }

    // Generic server error
    return res.status(500).json({
      status: 'error',
      message: 'Failed to create barbershop',
      code: 'INTERNAL_SERVER_ERROR',
      error: process.env.NODE_ENV === 'development' ? {
        message: err.message,
        stack: err.stack,
        name: err.name
      } : undefined
    });
  }
};
// Get single barbershop with reviews
export const getBarbershopById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!id || !id.match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid barbershop ID format',
        code: 'INVALID_ID_FORMAT'
      });
    }

    // Find the barbershop
    const shop = await Barbershop.findById(id)
      .populate('owner', 'name email');

    if (!shop) {
      return res.status(404).json({
        status: 'error',
        message: 'Barbershop not found',
        code: 'BARBERSHOP_NOT_FOUND'
      });
    }

    // Get reviews for this barbershop
    const reviews = await Review.find({ barbershop: id })
      .populate('user', 'name')
      .sort({ createdAt: -1 });

    // Calculate average rating
    const avgRating = reviews.length > 0 
      ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length 
      : 0;

    return res.status(200).json({
      status: 'success',
      message: 'Barbershop retrieved successfully',
      data: {
        ...shop.toObject(),
        reviews,
        reviewStats: {
          totalReviews: reviews.length,
          averageRating: Math.round(avgRating * 10) / 10 // Round to 1 decimal place
        }
      }
    });
  } catch (err) {
    return res.status(500).json({
      status: 'error',
      message: 'Failed to retrieve barbershop',
      code: 'INTERNAL_SERVER_ERROR',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  }
};

export const getBarbershops = async (req, res) => {
  try {
    const { page = 1, limit = 10, search } = req.query;
    const skip = (page - 1) * limit;

    let query = {};
    if (search) {
      query = {
        $or: [
          { name: { $regex: search, $options: 'i' } },
          { description: { $regex: search, $options: 'i' } }
        ]
      };
    }

    const shops = await Barbershop.find(query)
      .populate('owner', 'name email')
      .skip(skip)
      .limit(parseInt(limit))
      .sort({ createdAt: -1 });

    // Get review stats for each barbershop
    const shopsWithReviews = await Promise.all(
      shops.map(async (shop) => {
        const reviews = await Review.find({ barbershop: shop._id });
        const avgRating = reviews.length > 0 
          ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length 
          : 0;

        return {
          ...shop.toObject(),
          reviewStats: {
            totalReviews: reviews.length,
            averageRating: Math.round(avgRating * 10) / 10
          }
        };
      })
    );

    const total = await Barbershop.countDocuments(query);

    return res.status(200).json({
      status: 'success',
      message: 'Barbershops retrieved successfully',
      data: {
        shops: shopsWithReviews,
        pagination: {
          current: parseInt(page),
          total: Math.ceil(total / limit),
          count: shopsWithReviews.length,
          totalShops: total
        }
      }
    });
  } catch (err) {
    return res.status(500).json({
      status: 'error',
      message: 'Failed to retrieve barbershops',
      code: 'INTERNAL_SERVER_ERROR',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  }
};

// Optional: Get barbershops with more efficient aggregation pipeline for better performance
export const getBarbershopsOptimized = async (req, res) => {
  try {
    const { page = 1, limit = 10, search } = req.query;
    const skip = (page - 1) * limit;

    let matchStage = {};
    if (search) {
      matchStage = {
        $or: [
          { name: { $regex: search, $options: 'i' } },
          { description: { $regex: search, $options: 'i' } }
        ]
      };
    }

    const pipeline = [
      { $match: matchStage },
      {
        $lookup: {
          from: 'users',
          localField: 'owner',
          foreignField: '_id',
          as: 'owner',
          pipeline: [{ $project: { name: 1, email: 1 } }]
        }
      },
      {
        $lookup: {
          from: 'reviews',
          localField: '_id',
          foreignField: 'barbershop',
          as: 'reviews'
        }
      },
      {
        $addFields: {
          owner: { $arrayElemAt: ['$owner', 0] },
          reviewStats: {
            totalReviews: { $size: '$reviews' },
            averageRating: {
              $cond: {
                if: { $gt: [{ $size: '$reviews' }, 0] },
                then: {
                  $round: [
                    { $avg: '$reviews.rating' },
                    1
                  ]
                },
                else: 0
              }
            }
          }
        }
      },
      { $project: { reviews: 0 } }, // Remove reviews array to keep response clean
      { $sort: { createdAt: -1 } },
      { $skip: skip },
      { $limit: parseInt(limit) }
    ];

    const shops = await Barbershop.aggregate(pipeline);
    const total = await Barbershop.countDocuments(matchStage);

    return res.status(200).json({
      status: 'success',
      message: 'Barbershops retrieved successfully',
      data: {
        shops,
        pagination: {
          current: parseInt(page),
          total: Math.ceil(total / limit),
          count: shops.length,
          totalShops: total
        }
      }
    });
  } catch (err) {
    return res.status(500).json({
      status: 'error',
      message: 'Failed to retrieve barbershops',
      code: 'INTERNAL_SERVER_ERROR',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  }
};

// Additional helper function to get reviews for a specific barbershop
export const getBarbershopReviews = async (req, res) => {
  try {
    const { id } = req.params;
    const { page = 1, limit = 10 } = req.query;
    const skip = (page - 1) * limit;

    if (!id || !id.match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid barbershop ID format',
        code: 'INVALID_ID_FORMAT'
      });
    }

    // Check if barbershop exists
    const barbershopExists = await Barbershop.findById(id);
    if (!barbershopExists) {
      return res.status(404).json({
        status: 'error',
        message: 'Barbershop not found',
        code: 'BARBERSHOP_NOT_FOUND'
      });
    }

    const reviews = await Review.find({ barbershop: id })
      .populate('user', 'name')
      .skip(skip)
      .limit(parseInt(limit))
      .sort({ createdAt: -1 });

    const totalReviews = await Review.countDocuments({ barbershop: id });
    
    // Calculate rating distribution
    const ratingDistribution = await Review.aggregate([
      { $match: { barbershop: mongoose.Types.ObjectId(id) } },
      {
        $group: {
          _id: '$rating',
          count: { $sum: 1 }
        }
      },
      { $sort: { _id: -1 } }
    ]);

    const avgRating = reviews.length > 0 
      ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length 
      : 0;

    return res.status(200).json({
      status: 'success',
      message: 'Reviews retrieved successfully',
      data: {
        reviews,
        pagination: {
          current: parseInt(page),
          total: Math.ceil(totalReviews / limit),
          count: reviews.length,
          totalReviews
        },
        reviewStats: {
          totalReviews,
          averageRating: Math.round(avgRating * 10) / 10,
          ratingDistribution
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

export const updateBarbershop = async (req, res) => {
  try {
    if (!req.user || req.user.role !== 'barber') {
      return res.status(403).json({
        status: 'error',
        message: 'Access denied. Only barbers can update barbershops',
        code: 'UNAUTHORIZED_ROLE'
      });
    }

    const { id } = req.params;

    if (!id || !id.match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid barbershop ID format',
        code: 'INVALID_ID_FORMAT'
      });
    }

    const shop = await Barbershop.findById(id);
    
    if (!shop) {
      return res.status(404).json({
        status: 'error',
        message: 'Barbershop not found',
        code: 'BARBERSHOP_NOT_FOUND'
      });
    }

    if (shop.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        status: 'error',
        message: 'Access denied. You can only update your own barbershop',
        code: 'UNAUTHORIZED_OWNER'
      });
    }

    const allowedUpdates = ['name', 'description', 'address', 'services', 'location'];
    const updates = {};
    
    allowedUpdates.forEach(field => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'No valid fields to update',
        code: 'NO_UPDATES_PROVIDED'
      });
    }

    Object.assign(shop, updates);
    await shop.save();

    return res.status(200).json({
      status: 'success',
      message: 'Barbershop updated successfully',
      data: shop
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
      message: 'Failed to update barbershop',
      code: 'INTERNAL_SERVER_ERROR',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  }
};

export const deleteBarbershop = async (req, res) => {
  try {
    if (!req.user || req.user.role !== 'barber') {
      return res.status(403).json({
        status: 'error',
        message: 'Access denied. Only barbers can delete barbershops',
        code: 'UNAUTHORIZED_ROLE'
      });
    }

    const { id } = req.params;

    if (!id || !id.match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid barbershop ID format',
        code: 'INVALID_ID_FORMAT'
      });
    }

    const shop = await Barbershop.findById(id);
    
    if (!shop) {
      return res.status(404).json({
        status: 'error',
        message: 'Barbershop not found',
        code: 'BARBERSHOP_NOT_FOUND'
      });
    }

    if (shop.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        status: 'error',
        message: 'Access denied. You can only delete your own barbershop',
        code: 'UNAUTHORIZED_OWNER'
      });
    }

    await Barbershop.findByIdAndDelete(id);

    return res.status(200).json({
      status: 'success',
      message: 'Barbershop deleted successfully',
      data: {
        deletedId: id,
        deletedName: shop.name
      }
    });
  } catch (err) {
    return res.status(500).json({
      status: 'error',
      message: 'Failed to delete barbershop',
      code: 'INTERNAL_SERVER_ERROR',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  }
};

// Add photos to barbershop
export const addBarbershopPhotos = async (req, res) => {
  try {
    const { id } = req.params;

    // Check if user is authenticated
    if (!req.user) {
      return res.status(401).json({
        status: 'error',
        message: 'Authentication required',
        code: 'UNAUTHORIZED'
      });
    }

    // Find the barbershop
    const barbershop = await Barbershop.findById(id);
    if (!barbershop) {
      return res.status(404).json({
        status: 'error',
        message: 'Barbershop not found',
        code: 'BARBERSHOP_NOT_FOUND'
      });
    }

    // Check if user owns the barbershop
    if (barbershop.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        status: 'error',
        message: 'Access denied. You can only add photos to your own barbershop',
        code: 'FORBIDDEN'
      });
    }

    // Check if files were uploaded
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'No photos were uploaded',
        code: 'NO_FILES_UPLOADED'
      });
    }

    console.log(`Uploading ${req.files.length} photos for barbershop: ${barbershop.name}`);

    // Upload all photos to Cloudinary
    const uploadPromises = req.files.map(async (file) => {
      try {
        console.log(`Uploading file: ${file.path}`);
        const result = await cloudinaryMediaUpload(file.path, 'barbershop-photos');
        
        // Delete local file after upload
        fs.unlinkSync(file.path);
        
        return result.url;
      } catch (uploadError) {
        console.error(`Failed to upload file ${file.path}:`, uploadError);
        // Delete local file even if upload failed
        try {
          fs.unlinkSync(file.path);
        } catch (deleteError) {
          console.error(`Failed to delete local file ${file.path}:`, deleteError);
        }
        throw uploadError;
      }
    });

    let uploadedPhotoUrls;
    try {
      uploadedPhotoUrls = await Promise.all(uploadPromises);
      console.log(`Successfully uploaded ${uploadedPhotoUrls.length} photos`);
    } catch (uploadError) {
      return res.status(500).json({
        status: 'error',
        message: 'Failed to upload one or more photos',
        code: 'UPLOAD_ERROR',
        error: process.env.NODE_ENV === 'development' ? uploadError.message : undefined
      });
    }

    // Add new photo URLs to existing photos array
    barbershop.photos = [...barbershop.photos, ...uploadedPhotoUrls];
    
    // Save updated barbershop
    await barbershop.save();

    return res.status(200).json({
      status: 'success',
      message: `Successfully uploaded ${uploadedPhotoUrls.length} photos`,
      data: {
        barbershop: {
          id: barbershop._id,
          name: barbershop.name,
          totalPhotos: barbershop.photos.length,
          newPhotos: uploadedPhotoUrls,
          allPhotos: barbershop.photos
        }
      }
    });

  } catch (err) {
    console.error('Error adding barbershop photos:', err);

    // Clean up any uploaded files in case of error
    if (req.files) {
      req.files.forEach(file => {
        try {
          fs.unlinkSync(file.path);
        } catch (deleteError) {
          console.error(`Failed to delete local file ${file.path}:`, deleteError);
        }
      });
    }

    return res.status(500).json({
      status: 'error',
      message: 'Failed to add photos to barbershop',
      code: 'INTERNAL_SERVER_ERROR',
      error: process.env.NODE_ENV === 'development' ? {
        message: err.message,
        stack: err.stack
      } : undefined
    });
  }
};

// Delete a specific photo from barbershop
export const deleteBarbershopPhoto = async (req, res) => {
  try {
    const { id } = req.params;
    const { photoUrl } = req.body;

    // Check if user is authenticated
    if (!req.user) {
      return res.status(401).json({
        status: 'error',
        message: 'Authentication required',
        code: 'UNAUTHORIZED'
      });
    }

    // Validate photoUrl
    if (!photoUrl) {
      return res.status(400).json({
        status: 'error',
        message: 'Photo URL is required',
        code: 'MISSING_PHOTO_URL'
      });
    }

    // Find the barbershop
    const barbershop = await Barbershop.findById(id);
    if (!barbershop) {
      return res.status(404).json({
        status: 'error',
        message: 'Barbershop not found',
        code: 'BARBERSHOP_NOT_FOUND'
      });
    }

    // Check if user owns the barbershop
    if (barbershop.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        status: 'error',
        message: 'Access denied. You can only delete photos from your own barbershop',
        code: 'FORBIDDEN'
      });
    }

    // Check if photo exists in the barbershop
    if (!barbershop.photos.includes(photoUrl)) {
      return res.status(404).json({
        status: 'error',
        message: 'Photo not found in this barbershop',
        code: 'PHOTO_NOT_FOUND'
      });
    }

    // Remove photo from array
    barbershop.photos = barbershop.photos.filter(photo => photo !== photoUrl);
    
    // Save updated barbershop
    await barbershop.save();

    // TODO: Optionally delete from Cloudinary as well
    // const publicId = extractPublicIdFromUrl(photoUrl);
    // await cloudinary.uploader.destroy(publicId);

    return res.status(200).json({
      status: 'success',
      message: 'Photo deleted successfully',
      data: {
        barbershop: {
          id: barbershop._id,
          name: barbershop.name,
          totalPhotos: barbershop.photos.length,
          remainingPhotos: barbershop.photos
        }
      }
    });

  } catch (err) {
    console.error('Error deleting barbershop photo:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Failed to delete photo',
      code: 'INTERNAL_SERVER_ERROR',
      error: process.env.NODE_ENV === 'development' ? {
        message: err.message,
        stack: err.stack
      } : undefined
    });
  }
};

export const getBarbershopPhotos = async (req, res) => {
  try {
    const { id } = req.params;

    const barbershop = await Barbershop.findById(id).select('name photos');
    if (!barbershop) {
      return res.status(404).json({
        status: 'error',
        message: 'Barbershop not found',
        code: 'BARBERSHOP_NOT_FOUND'
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Photos retrieved successfully',
      data: {
        barbershop: {
          id: barbershop._id,
          name: barbershop.name,
          totalPhotos: barbershop.photos.length,
          photos: barbershop.photos
        }
      }
    });

  } catch (err) {
    console.error('Error getting barbershop photos:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Failed to get photos',
      code: 'INTERNAL_SERVER_ERROR',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  }
};