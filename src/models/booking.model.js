import mongoose from 'mongoose';

const bookingSchema = new mongoose.Schema({
  client: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Client is required']
  },
  barbershop: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Barbershop',
    required: [true, 'Barbershop is required']
  },
  barber: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Barber is required']
  },
  services: [{
    name: {
      type: String,
      required: [true, 'Service name is required']
    },
    price: {
      type: Number,
      required: [true, 'Service price is required'],
      min: [0, 'Price cannot be negative']
    },
    duration: {
      type: Number, // in minutes
      required: [true, 'Service duration is required'],
      min: [1, 'Duration must be at least 1 minute']
    }
  }],
  appointmentDate: {
    type: Date,
    required: [true, 'Appointment date is required'],
    validate: {
      validator: function(value) {
        return value > new Date();
      },
      message: 'Appointment date must be in the future'
    }
  },
  appointmentTime: {
    type: String, // Format: "HH:MM" (24-hour format)
    required: [true, 'Appointment time is required'],
    match: [/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, 'Invalid time format (use HH:MM)']
  },
  totalPrice: {
    type: Number,
    // required: true,
    min: [0, 'Total price cannot be negative']
  },
  totalDuration: {
    type: Number, // in minutes
    // required: true,
    min: [1, 'Total duration must be at least 1 minute']
  },
  status: {
    type: String,
    enum: {
      values: ['pending', 'confirmed', 'in-progress', 'completed','rescheduled','rejected','cancelled', 'no-show'],
      message: 'Status must be one of: pending, confirmed, in-progress, completed, cancelled, no-show'
    },
    default: 'pending'
  },
  paymentStatus: {
    type: String,
    enum: {
      values: ['unpaid', 'paid', 'refunded'],
      message: 'Payment status must be one of: unpaid, paid, refunded'
    },
    default: 'unpaid'
  },
  paymentMethod: {
    type: String,
    enum: ['cash', 'card', 'online', 'wallet'],
    default: 'cash'
  },
  notes: {
    type: String,
    maxlength: [500, 'Notes cannot exceed 500 characters'],
    trim: true
  },
  clientNotes: {
    type: String,
    maxlength: [300, 'Client notes cannot exceed 300 characters'],
    trim: true
  },
  barberNotes: {
    type: String,
    maxlength: [300, 'Barber notes cannot exceed 300 characters'],
    trim: true
  },
  cancellationReason: {
    type: String,
    maxlength: [200, 'Cancellation reason cannot exceed 200 characters']
  },
  cancelledBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  cancelledAt: Date,
  confirmedAt: Date,
  completedAt: Date,
  reminderSent: {
    type: Boolean,
    default: false
  },
  isReviewed: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Indexes for better query performance
bookingSchema.index({ client: 1, appointmentDate: 1 });
bookingSchema.index({ barbershop: 1, appointmentDate: 1 });
bookingSchema.index({ barber: 1, appointmentDate: 1 });
bookingSchema.index({ status: 1 });
bookingSchema.index({ appointmentDate: 1, appointmentTime: 1 });

// Prevent double booking for the same barber at the same time
bookingSchema.index({ 
  barber: 1, 
  appointmentDate: 1, 
  appointmentTime: 1 
}, { 
  unique: true,
  partialFilterExpression: { 
    status: { $nin: ['cancelled', 'no-show'] } 
  }
});

// Virtual for full appointment datetime
bookingSchema.virtual('appointmentDateTime').get(function() {
  if (!this.appointmentDate || !this.appointmentTime) return null;
  
  const [hours, minutes] = this.appointmentTime.split(':');
  const appointmentDateTime = new Date(this.appointmentDate);
  appointmentDateTime.setHours(parseInt(hours), parseInt(minutes), 0, 0);
  
  return appointmentDateTime;
});

// Virtual for estimated end time
bookingSchema.virtual('estimatedEndTime').get(function() {
  if (!this.appointmentDateTime || !this.totalDuration) return null;
  
  const endTime = new Date(this.appointmentDateTime);
  endTime.setMinutes(endTime.getMinutes() + this.totalDuration);
  
  return endTime;
});

// Virtual to check if booking is upcoming
bookingSchema.virtual('isUpcoming').get(function() {
  return this.appointmentDateTime && this.appointmentDateTime > new Date();
});

// Virtual to check if booking is past due
bookingSchema.virtual('isPastDue').get(function() {
  return this.appointmentDateTime && this.appointmentDateTime < new Date() && 
         ['pending', 'confirmed'].includes(this.status);
});

// Pre-save middleware to calculate totals
bookingSchema.pre('save', function(next) {
  if (this.services && this.services.length > 0) {
    this.totalPrice = this.services.reduce((total, service) => total + service.price, 0);
    this.totalDuration = this.services.reduce((total, service) => total + service.duration, 0);
  }
  next();
});

// Pre-save middleware for status updates
bookingSchema.pre('save', function(next) {
  if (this.isModified('status')) {
    const now = new Date();
    
    switch (this.status) {
      case 'confirmed':
        if (!this.confirmedAt) this.confirmedAt = now;
        break;
      case 'completed':
        if (!this.completedAt) this.completedAt = now;
        break;
      case 'cancelled':
        if (!this.cancelledAt) this.cancelledAt = now;
        break;
    }
  }
  next();
});

// Instance methods
bookingSchema.methods.canBeCancelled = function() {
  return ['pending', 'confirmed'].includes(this.status) && this.appointmentDateTime > new Date();
};

bookingSchema.methods.canBeModified = function() {
  return this.status === 'pending' && this.appointmentDateTime > new Date();
};

bookingSchema.methods.isOwner = function(userId) {
  return this.client.toString() === userId.toString();
};

bookingSchema.methods.toPublicJSON = function() {
  const booking = this.toObject();
  delete booking.__v;
  return booking;
};

// Static methods
bookingSchema.statics.findUpcomingByClient = function(clientId) {
  return this.find({
    client: clientId,
    appointmentDate: { $gte: new Date() },
    status: { $in: ['pending', 'confirmed'] }
  }).populate('barbershop barber', 'name profilePic address');
};

bookingSchema.statics.findByDateRange = function(startDate, endDate, filters = {}) {
  return this.find({
    appointmentDate: {
      $gte: startDate,
      $lte: endDate
    },
    ...filters
  }).populate('client barbershop barber', 'name email phone profilePic address');
};

bookingSchema.statics.checkAvailability = function(barberId, appointmentDate, appointmentTime, excludeBookingId = null) {
  const query = {
    barber: barberId,
    appointmentDate: appointmentDate,
    appointmentTime: appointmentTime,
    status: { $nin: ['cancelled', 'no-show'] }
  };
  
  if (excludeBookingId) {
    query._id = { $ne: excludeBookingId };
  }
  
  return this.findOne(query);
};

const Booking = mongoose.model('Booking', bookingSchema);

export default Booking;