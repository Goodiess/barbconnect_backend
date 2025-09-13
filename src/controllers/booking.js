import Booking from '../models/booking.model.js';
import Barbershop from '../models/barberShop.js';
import User from '../models/userModel.js';
import mongoose from 'mongoose';

// Create a new booking
export const createBooking = async (req, res) => {
  try {
    const {
      barbershopId,
      barberId,
      services,
      appointmentDate,
      appointmentTime,
      clientNotes,
      paymentMethod = 'cash'
    } = req.body;

    const clientId = req.user._id;

    // Validate required fields
    if (!barbershopId || !barberId || !services || !appointmentDate || !appointmentTime) {
      return res.status(400).json({
        status: 'error',
        message: 'Missing required fields: barbershopId, barberId, services, appointmentDate, appointmentTime',
        code: 'MISSING_REQUIRED_FIELDS'
      });
    }

    // Validate services array
    if (!Array.isArray(services) || services.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Services must be a non-empty array',
        code: 'INVALID_SERVICES'
      });
    }

    // Validate service structure
    for (const service of services) {
      if (!service.name || !service.price || !service.duration) {
        return res.status(400).json({
          status: 'error',
          message: 'Each service must have name, price, and duration',
          code: 'INVALID_SERVICE_STRUCTURE'
        });
      }
    }

    // Check if barbershop exists
    const barbershop = await Barbershop.findById(barbershopId);
    if (!barbershop) {
      return res.status(404).json({
        status: 'error',
        message: 'Barbershop not found',
        code: 'BARBERSHOP_NOT_FOUND'
      });
    }

    // Check if barber exists and is a barber
    const barber = await User.findById(barberId);
    if (!barber || barber.role !== 'barber') {
      return res.status(404).json({
        status: 'error',
        message: 'Barber not found or invalid role',
        code: 'BARBER_NOT_FOUND'
      });
    }

    // Parse and validate appointment date/time
    const appointmentDateObj = new Date(appointmentDate);
    if (isNaN(appointmentDateObj.getTime())) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid appointment date format',
        code: 'INVALID_DATE'
      });
    }

    // Check if appointment is in the future
    const now = new Date();
    const appointmentDateTime = new Date(appointmentDateObj);
    const [hours, minutes] = appointmentTime.split(':');
    appointmentDateTime.setHours(parseInt(hours), parseInt(minutes), 0, 0);

    if (appointmentDateTime <= now) {
      return res.status(400).json({
        status: 'error',
        message: 'Appointment must be scheduled for a future date and time',
        code: 'INVALID_APPOINTMENT_TIME'
      });
    }

    // Check barber availability
    const existingBooking = await Booking.checkAvailability(
      barberId, 
      appointmentDateObj, 
      appointmentTime
    );

    if (existingBooking) {
      return res.status(409).json({
        status: 'error',
        message: 'Barber is not available at the selected time',
        code: 'TIME_SLOT_UNAVAILABLE'
      });
    }

    // Create the booking
    const booking = new Booking({
      client: clientId,
      barbershop: barbershopId,
      barber: barberId,
      services,
      appointmentDate: appointmentDateObj,
      appointmentTime,
      clientNotes,
      paymentMethod
    });

    await booking.save();

    // Populate the booking with related data
    const populatedBooking = await Booking.findById(booking._id)
      .populate('client', 'name email phone avatar')
      .populate('barbershop', 'name address profilePic')
      .populate('barber', 'name avatar');

    return res.status(201).json({
      status: 'success',
      message: 'Booking created successfully',
      data: {
        booking: populatedBooking.toPublicJSON()
      }
    });

  } catch (error) {
    console.error('Error creating booking:', error);
    
    if (error.code === 11000) {
      return res.status(409).json({
        status: 'error',
        message: 'Time slot is already booked',
        code: 'DUPLICATE_BOOKING'
      });
    }

    return res.status(500).json({
      status: 'error',
      message: 'Failed to create booking',
      code: 'INTERNAL_SERVER_ERROR',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// Get user's bookings
export const getUserBookings = async (req, res) => {
  try {
    const userId = req.user._id;
    const { status, page = 1, limit = 10, sort = '-createdAt' } = req.query;

    const query = { client: userId };
    if (status) {
      query.status = status;
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const bookings = await Booking.find(query)
      .populate('barbershop', 'name address profilePic photos')
      .populate('barber', 'name avatar')
      .sort(sort)
      .skip(skip)
      .limit(parseInt(limit));

    const totalBookings = await Booking.countDocuments(query);
    const totalPages = Math.ceil(totalBookings / parseInt(limit));

    return res.status(200).json({
      status: 'success',
      data: {
        bookings: bookings.map(booking => booking.toPublicJSON()),
        pagination: {
          currentPage: parseInt(page),
          totalPages,
          totalBookings,
          hasNextPage: parseInt(page) < totalPages,
          hasPrevPage: parseInt(page) > 1
        }
      }
    });

  } catch (error) {
    console.error('Error fetching user bookings:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Failed to fetch bookings',
      code: 'INTERNAL_SERVER_ERROR'
    });
  }
};

// Get booking by ID
export const getBookingById = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user._id;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid booking ID',
        code: 'INVALID_BOOKING_ID'
      });
    }

    const booking = await Booking.findById(id)
      .populate('client', 'name email phone avatar')
      .populate('barbershop', 'name address profilePic photos')
      .populate('barber', 'name avatar phone');

    if (!booking) {
      return res.status(404).json({
        status: 'error',
        message: 'Booking not found',
        code: 'BOOKING_NOT_FOUND'
      });
    }

    // Check if user has access to this booking
    const userRole = req.user.role;
    const isOwner = booking.client._id.toString() === userId.toString();
    const isBarber = booking.barber._id.toString() === userId.toString();
    const isBarbershopOwner = booking.barbershop.owner && 
                              booking.barbershop.owner.toString() === userId.toString();

    if (!isOwner && !isBarber && !isBarbershopOwner && userRole !== 'admin') {
      return res.status(403).json({
        status: 'error',
        message: 'Access denied',
        code: 'FORBIDDEN'
      });
    }

    return res.status(200).json({
      status: 'success',
      data: {
        booking: booking.toPublicJSON()
      }
    });

  } catch (error) {
    console.error('Error fetching booking:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Failed to fetch booking',
      code: 'INTERNAL_SERVER_ERROR'
    });
  }
};

// Update booking
export const updateBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user._id;
    const updates = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid booking ID',
        code: 'INVALID_BOOKING_ID'
      });
    }

    const booking = await Booking.findById(id);
    if (!booking) {
      return res.status(404).json({
        status: 'error',
        message: 'Booking not found',
        code: 'BOOKING_NOT_FOUND'
      });
    }

    // Check permissions
    if (!booking.isOwner(userId) && req.user.role !== 'admin') {
      return res.status(403).json({
        status: 'error',
        message: 'Access denied. You can only update your own bookings',
        code: 'FORBIDDEN'
      });
    }

    // Check if booking can be modified
    if (!booking.canBeModified()) {
      return res.status(400).json({
        status: 'error',
        message: 'Booking cannot be modified. It may be confirmed, past due, or cancelled',
        code: 'BOOKING_NOT_MODIFIABLE'
      });
    }

    // Validate updates
    const allowedUpdates = ['appointmentDate', 'appointmentTime', 'services', 'clientNotes'];
    const updateKeys = Object.keys(updates);
    const isValidUpdate = updateKeys.every(key => allowedUpdates.includes(key));

    if (!isValidUpdate) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid update fields',
        code: 'INVALID_UPDATE_FIELDS'
      });
    }

    // If updating date/time, check availability
    if (updates.appointmentDate || updates.appointmentTime) {
      const newDate = updates.appointmentDate ? new Date(updates.appointmentDate) : booking.appointmentDate;
      const newTime = updates.appointmentTime || booking.appointmentTime;

      // Check if new time is in the future
      const appointmentDateTime = new Date(newDate);
      const [hours, minutes] = newTime.split(':');
      appointmentDateTime.setHours(parseInt(hours), parseInt(minutes), 0, 0);

      if (appointmentDateTime <= new Date()) {
        return res.status(400).json({
          status: 'error',
          message: 'Appointment must be scheduled for a future date and time',
          code: 'INVALID_APPOINTMENT_TIME'
        });
      }

      // Check barber availability (excluding current booking)
      const existingBooking = await Booking.checkAvailability(
        booking.barber,
        newDate,
        newTime,
        booking._id
      );

      if (existingBooking) {
        return res.status(409).json({
          status: 'error',
          message: 'Barber is not available at the selected time',
          code: 'TIME_SLOT_UNAVAILABLE'
        });
      }
    }

    // Apply updates
    Object.keys(updates).forEach(key => {
      booking[key] = updates[key];
    });

    await booking.save();

    const updatedBooking = await Booking.findById(booking._id)
      .populate('client', 'name email phone avatar')
      .populate('barbershop', 'name address profilePic')
      .populate('barber', 'name avatar');

    return res.status(200).json({
      status: 'success',
      message: 'Booking updated successfully',
      data: {
        booking: updatedBooking.toPublicJSON()
      }
    });

  } catch (error) {
    console.error('Error updating booking:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Failed to update booking',
      code: 'INTERNAL_SERVER_ERROR'
    });
  }
};

// Cancel booking
export const cancelBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { cancellationReason } = req.body;
    const userId = req.user._id;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid booking ID',
        code: 'INVALID_BOOKING_ID'
      });
    }

    const booking = await Booking.findById(id);
    if (!booking) {
      return res.status(404).json({
        status: 'error',
        message: 'Booking not found',
        code: 'BOOKING_NOT_FOUND'
      });
    }

    // Check permissions
    if (!booking.isOwner(userId) && req.user.role !== 'admin') {
      return res.status(403).json({
        status: 'error',
        message: 'Access denied',
        code: 'FORBIDDEN'
      });
    }

    // Check if booking can be cancelled
    if (!booking.canBeCancelled()) {
      return res.status(400).json({
        status: 'error',
        message: 'Booking cannot be cancelled',
        code: 'BOOKING_NOT_CANCELLABLE'
      });
    }

    // Cancel the booking
    booking.status = 'cancelled';
    booking.cancellationReason = cancellationReason;
    booking.cancelledBy = userId;
    booking.cancelledAt = new Date();

    await booking.save();

    return res.status(200).json({
      status: 'success',
      message: 'Booking cancelled successfully',
      data: {
        booking: booking.toPublicJSON()
      }
    });

  } catch (error) {
    console.error('Error cancelling booking:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Failed to cancel booking',
      code: 'INTERNAL_SERVER_ERROR'
    });
  }
};

// Get barbershop bookings (for barbershop owners and barbers)
export const getBarbershopBookings = async (req, res) => {
  try {
    const { barbershopId } = req.params;
    const { status, date, page = 1, limit = 20, sort = 'appointmentDate appointmentTime' } = req.query;
    const userId = req.user._id;

    // Check if barbershop exists
    const barbershop = await Barbershop.findById(barbershopId);
    if (!barbershop) {
      return res.status(404).json({
        status: 'error',
        message: 'Barbershop not found',
        code: 'BARBERSHOP_NOT_FOUND'
      });
    }

    // Check permissions
    const isOwner = barbershop.owner.toString() === userId.toString();
    if (!isOwner && req.user.role !== 'admin') {
      return res.status(403).json({
        status: 'error',
        message: 'Access denied',
        code: 'FORBIDDEN'
      });
    }

    const query = { barbershop: barbershopId };
    
    if (status) {
      query.status = status;
    }
    
    if (date) {
      const queryDate = new Date(date);
      const nextDay = new Date(queryDate);
      nextDay.setDate(nextDay.getDate() + 1);
      
      query.appointmentDate = {
        $gte: queryDate,
        $lt: nextDay
      };
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const bookings = await Booking.find(query)
      .populate('client', 'name email phone avatar')
      .populate('barber', 'name avatar')
      .sort(sort)
      .skip(skip)
      .limit(parseInt(limit));

    const totalBookings = await Booking.countDocuments(query);
    const totalPages = Math.ceil(totalBookings / parseInt(limit));

    return res.status(200).json({
      status: 'success',
      data: {
        bookings: bookings.map(booking => booking.toPublicJSON()),
        pagination: {
          currentPage: parseInt(page),
          totalPages,
          totalBookings,
          hasNextPage: parseInt(page) < totalPages,
          hasPrevPage: parseInt(page) > 1
        }
      }
    });

  } catch (error) {
    console.error('Error fetching barbershop bookings:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Failed to fetch bookings',
      code: 'INTERNAL_SERVER_ERROR'
    });
  }
};

// Get available time slots for a barber on a specific date
export const getAvailableTimeSlots = async (req, res) => {
  try {
    const { barberId, date } = req.query;

    if (!barberId || !date) {
      return res.status(400).json({
        status: 'error',
        message: 'barberId and date are required',
        code: 'MISSING_REQUIRED_FIELDS'
      });
    }

    // Validate barber exists
    const barber = await User.findById(barberId);
    if (!barber || barber.role !== 'barber') {
      return res.status(404).json({
        status: 'error',
        message: 'Barber not found',
        code: 'BARBER_NOT_FOUND'
      });
    }

    const queryDate = new Date(date);
    const nextDay = new Date(queryDate);
    nextDay.setDate(nextDay.getDate() + 1);

    // Get all bookings for the barber on the specified date
    const existingBookings = await Booking.find({
      barber: barberId,
      appointmentDate: {
        $gte: queryDate,
        $lt: nextDay
      },
      status: { $nin: ['cancelled', 'no-show'] }
    }).select('appointmentTime totalDuration');

    // Generate time slots (9 AM to 6 PM, 30-minute intervals)
    const timeSlots = [];
    for (let hour = 9; hour < 18; hour++) {
      for (let minute = 0; minute < 60; minute += 30) {
        const timeStr = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;
        timeSlots.push(timeStr);
      }
    }

    // Filter out unavailable slots
    const availableSlots = timeSlots.filter(slot => {
      return !existingBookings.some(booking => {
        const bookingStart = booking.appointmentTime;
        const [bookingHours, bookingMinutes] = bookingStart.split(':').map(Number);
        const bookingEndMinutes = bookingHours * 60 + bookingMinutes + booking.totalDuration;
        
        const [slotHours, slotMinutes] = slot.split(':').map(Number);
        const slotTotalMinutes = slotHours * 60 + slotMinutes;
        
        return slotTotalMinutes >= (bookingHours * 60 + bookingMinutes) && 
               slotTotalMinutes < bookingEndMinutes;
      });
    });

    return res.status(200).json({
      status: 'success',
      data: {
        date: queryDate.toISOString().split('T')[0],
        barber: {
          id: barber._id,
          name: barber.name
        },
        availableSlots
      }
    });

  } catch (error) {
    console.error('Error fetching available time slots:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Failed to fetch available time slots',
      code: 'INTERNAL_SERVER_ERROR'
    });
  }
};

export const rescheduleBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { newAppointmentDate, newAppointmentTime, rescheduleReason } = req.body;
    const barberId = req.user._id;

    if (!newAppointmentDate || !newAppointmentTime) {
      return res.status(400).json({
        status: 'error',
        message: 'New appointment date and time are required',
        code: 'MISSING_REQUIRED_FIELDS'
      });
    }

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid booking ID',
        code: 'INVALID_BOOKING_ID'
      });
    }

    const booking = await Booking.findById(id);
    if (!booking) {
      return res.status(404).json({
        status: 'error',
        message: 'Booking not found',
        code: 'BOOKING_NOT_FOUND'
      });
    }

    if (booking.barber.toString() !== barberId.toString() && req.user.role !== 'admin') {
      return res.status(403).json({
        status: 'error',
        message: 'Access denied. Only the assigned barber can reschedule this booking',
        code: 'FORBIDDEN'
      });
    }

    if (booking.status === 'cancelled' || booking.status === 'completed' || booking.status === 'no-show') {
      return res.status(400).json({
        status: 'error',
        message: 'Booking cannot be rescheduled. Status must be pending or confirmed',
        code: 'BOOKING_NOT_RESCHEDULABLE'
      });
    }

    const newAppointmentDateObj = new Date(newAppointmentDate);
    if (isNaN(newAppointmentDateObj.getTime())) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid new appointment date format',
        code: 'INVALID_DATE'
      });
    }

    const now = new Date();
    const newAppointmentDateTime = new Date(newAppointmentDateObj);
    const [hours, minutes] = newAppointmentTime.split(':');
    newAppointmentDateTime.setHours(parseInt(hours), parseInt(minutes), 0, 0);

    if (newAppointmentDateTime <= now) {
      return res.status(400).json({
        status: 'error',
        message: 'New appointment must be scheduled for a future date and time',
        code: 'INVALID_APPOINTMENT_TIME'
      });
    }

    const existingBooking = await Booking.checkAvailability(
      barberId,
      newAppointmentDateObj,
      newAppointmentTime,
      booking._id
    );

    if (existingBooking) {
      return res.status(409).json({
        status: 'error',
        message: 'You are not available at the selected time',
        code: 'TIME_SLOT_UNAVAILABLE'
      });
    }

    const originalAppointmentDate = booking.appointmentDate;
    const originalAppointmentTime = booking.appointmentTime;

    booking.appointmentDate = newAppointmentDateObj;
    booking.appointmentTime = newAppointmentTime;
    booking.status = 'rescheduled'; 
    booking.rescheduledBy = barberId;
    booking.rescheduledAt = new Date();
    booking.rescheduleReason = rescheduleReason;
    
    if (!booking.rescheduleHistory) {
      booking.rescheduleHistory = [];
    }
    
    booking.rescheduleHistory.push({
      originalDate: originalAppointmentDate,
      originalTime: originalAppointmentTime,
      newDate: newAppointmentDateObj,
      newTime: newAppointmentTime,
      rescheduledBy: barberId,
      rescheduledAt: new Date(),
      reason: rescheduleReason
    });

    await booking.save();

    const updatedBooking = await Booking.findById(booking._id)
      .populate('client', 'name email phone avatar')
      .populate('barbershop', 'name address profilePic')
      .populate('barber', 'name avatar');


    return res.status(200).json({
      status: 'success',
      message: 'Booking rescheduled successfully',
      data: {
        booking: updatedBooking.toPublicJSON(),
        rescheduleDetails: {
          originalDate: originalAppointmentDate.toISOString().split('T')[0],
          originalTime: originalAppointmentTime,
          newDate: newAppointmentDate,
          newTime: newAppointmentTime,
          reason: rescheduleReason,
          rescheduledBy: 'barber'
        }
      }
    });

  } catch (error) {
    console.error('Error rescheduling booking:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Failed to reschedule booking',
      code: 'INTERNAL_SERVER_ERROR'
    });
  }
};

export const approveBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { approvalNotes } = req.body;
    const barberId = req.user._id;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid booking ID',
        code: 'INVALID_BOOKING_ID'
      });
    }

    const booking = await Booking.findById(id);
    if (!booking) {
      return res.status(404).json({
        status: 'error',
        message: 'Booking not found',
        code: 'BOOKING_NOT_FOUND'
      });
    }

    if (booking.barber.toString() !== barberId.toString() && req.user.role !== 'admin') {
      return res.status(403).json({
        status: 'error',
        message: 'Access denied. Only the assigned barber can approve this booking',
        code: 'FORBIDDEN'
      });
    }

    // Check if booking can be approved
    if (booking.status !== 'pending') {
      return res.status(400).json({
        status: 'error',
        message: `Booking cannot be approved. Current status: ${booking.status}`,
        code: 'BOOKING_NOT_APPROVABLE'
      });
    }

    const now = new Date();
    const appointmentDateTime = new Date(booking.appointmentDate);
    const [hours, minutes] = booking.appointmentTime.split(':');
    appointmentDateTime.setHours(parseInt(hours), parseInt(minutes), 0, 0);

    if (appointmentDateTime <= now) {
      return res.status(400).json({
        status: 'error',
        message: 'Cannot approve booking for past appointment time',
        code: 'APPOINTMENT_IN_PAST'
      });
    }

    booking.status = 'confirmed';
    booking.approvedBy = barberId;
    booking.approvedAt = new Date();
    if (approvalNotes) {
      booking.approvalNotes = approvalNotes;
    }

    await booking.save();

    const approvedBooking = await Booking.findById(booking._id)
      .populate('client', 'name email phone avatar')
      .populate('barbershop', 'name address profilePic')
      .populate('barber', 'name avatar');

    return res.status(200).json({
      status: 'success',
      message: 'Booking approved successfully',
      data: {
        booking: approvedBooking.toPublicJSON()
      }
    });

  } catch (error) {
    console.error('Error approving booking:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Failed to approve booking',
      code: 'INTERNAL_SERVER_ERROR'
    });
  }
};

// Reject booking (barber only)
export const rejectBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { rejectionReason } = req.body;
    const barberId = req.user._id;

    if (!rejectionReason) {
      return res.status(400).json({
        status: 'error',
        message: 'Rejection reason is required',
        code: 'MISSING_REJECTION_REASON'
      });
    }

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid booking ID',
        code: 'INVALID_BOOKING_ID'
      });
    }

    const booking = await Booking.findById(id);
    if (!booking) {
      return res.status(404).json({
        status: 'error',
        message: 'Booking not found',
        code: 'BOOKING_NOT_FOUND'
      });
    }

    if (booking.barber.toString() !== barberId.toString() && req.user.role !== 'admin') {
      return res.status(403).json({
        status: 'error',
        message: 'Access denied. Only the assigned barber can reject this booking',
        code: 'FORBIDDEN'
      });
    }

    if (booking.status !== 'pending') {
      return res.status(400).json({
        status: 'error',
        message: `Booking cannot be rejected. Current status: ${booking.status}`,
        code: 'BOOKING_NOT_REJECTABLE'
      });
    }

    booking.status = 'rejected';
    booking.rejectedBy = barberId;
    booking.rejectedAt = new Date();
    booking.rejectionReason = rejectionReason;

    await booking.save();

    const rejectedBooking = await Booking.findById(booking._id)
      .populate('client', 'name email phone avatar')
      .populate('barbershop', 'name address profilePic')
      .populate('barber', 'name avatar');

    return res.status(200).json({
      status: 'success',
      message: 'Booking rejected successfully',
      data: {
        booking: rejectedBooking.toPublicJSON()
      }
    });

  } catch (error) {
    console.error('Error rejecting booking:', error);
    return res.status(500).json({
      status: 'error',
      message: 'Failed to reject booking',
      code: 'INTERNAL_SERVER_ERROR'
    });
  }
};