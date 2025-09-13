import User from '../models/userModel.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

export const register = async (req, res) => {
  try {
    const { name, email, password, role, location } = req.body;

    if (!name || !email || !password || !location) {
      return res.status(400).json({
        status: 'error',
        message: 'Name, email, location and password are required',
        code: 'MISSING_REQUIRED_FIELDS'
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        status: 'error',
        message: 'Password must be at least 6 characters long',
        code: 'WEAK_PASSWORD'
      });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({
        status: 'error',
        message: 'Please provide a valid email address',
        code: 'INVALID_EMAIL_FORMAT'
      });
    }

    if (role && !['client', 'barber', 'admin'].includes(role)) {
      return res.status(400).json({
        status: 'error',
        message: 'Role must be either client, barber, or admin',
        code: 'INVALID_ROLE'
      });
    }

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      return res.status(409).json({
        status: 'error',
        message: 'User with this email already exists',
        code: 'USER_ALREADY_EXISTS'
      });
    }

    // REMOVED: Manual password hashing - let the schema handle it
    // const hashedPassword = await bcrypt.hash(password, 12);

    console.log('🔑 Creating user with raw password (will be hashed by schema)');

    const user = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password: password, // Pass the raw password - schema will hash it
      location: location.trim(),
      role: role || 'client'
    });

    console.log('✅ User created successfully');

    const token = jwt.sign(
      { 
        userId: user._id, 
        role: user.role,
        email: user.email 
      }, 
      process.env.JWT_SECRET, 
      { expiresIn: '7d' }
    );

    return res.status(201).json({
      status: 'success',
      message: 'User registered successfully',
      data: {
        token,
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          location: user.location,
          role: user.role,
          createdAt: user.createdAt
        }
      }
    });
  } catch (err) {
    console.error('Registration error:', err);
    
    if (err.name === 'ValidationError') {
      return res.status(400).json({
        status: 'error',
        message: 'Validation failed',
        code: 'VALIDATION_ERROR',
        details: Object.values(err.errors).map(e => e.message)
      });
    }

    if (err.code === 11000) {
      const field = Object.keys(err.keyPattern)[0];
      return res.status(409).json({
        status: 'error',
        message: `${field} already exists`,
        code: 'DUPLICATE_ENTRY'
      });
    }

    return res.status(500).json({
      status: 'error',
      message: 'Registration failed',
      code: 'INTERNAL_SERVER_ERROR',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  }
};

export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email) {
      return res.status(400).json({
        status: 'error',
        message: 'Email is required',
        code: 'MISSING_CREDENTIALS'
      });
    }
    
    if (!password) {
      return res.status(400).json({
        status: 'error',
        message: 'Password is required',
        code: 'MISSING_CREDENTIALS'
      });
    }
    
    // Important: Use .select('+password') to include the password field
    const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+password');
    
    if (!user) {
      return res.status(401).json({
        status: 'error',
        message: 'Invalid email or password',
        code: 'INVALID_CREDENTIALS'
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({
        status: 'error',
        message: 'Invalid email or password',
        code: 'INVALID_CREDENTIALS'
      });
    }

    if (user.isBlocked) {
      return res.status(403).json({
        status: 'error',
        message: 'Your account has been blocked. Please contact support',
        code: 'ACCOUNT_BLOCKED'
      });
    }

    const token = jwt.sign(
      { 
        userId: user._id, 
        role: user.role,
        email: user.email 
      }, 
      process.env.JWT_SECRET, 
      { expiresIn: '7d' }
    );

    user.lastLogin = new Date();
    await user.save();

    return res.status(200).json({
      status: 'success',
      message: 'Login successful',
      data: {
        token,
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          location: user.location,
          avatar: user.avatar,
          isVerified: user.isVerified,
          lastLogin: user.lastLogin
        }
      }
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({
      status: 'error',
      message: 'Login failed',
      code: 'INTERNAL_SERVER_ERROR',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  }
};

export const refreshToken = async (req, res) => {
  try {
    const { token } = req.body;

    if (!token) {
      return res.status(400).json({
        status: 'error',
        message: 'Refresh token is required',
        code: 'MISSING_TOKEN'
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.userId);

    if (!user) {
      return res.status(401).json({
        status: 'error',
        message: 'Invalid token',
        code: 'INVALID_TOKEN'
      });
    }

    const newToken = jwt.sign(
      { 
        userId: user._id, 
        role: user.role,
        email: user.email 
      }, 
      process.env.JWT_SECRET, 
      { expiresIn: '7d' }
    );

    return res.status(200).json({
      status: 'success',
      message: 'Token refreshed successfully',
      data: { token: newToken }
    });
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({
        status: 'error',
        message: 'Token has expired',
        code: 'TOKEN_EXPIRED'
      });
    }

    return res.status(401).json({
      status: 'error',
      message: 'Invalid token',
      code: 'INVALID_TOKEN'
    });
  }
};

export const logout = async (req, res) => {
  try {
    return res.status(200).json({
      status: 'success',
      message: 'Logout successful'
    });
  } catch (err) {
    return res.status(500).json({
      status: 'error',
      message: 'Logout failed',
      code: 'INTERNAL_SERVER_ERROR'
    });
  }
};

export const getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select('-password');
    
    if (!user) {
      return res.status(404).json({
        status: 'error',
        message: 'User not found',
        code: 'USER_NOT_FOUND'
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Profile retrieved successfully',
      data: user
    });
  } catch (err) {
    return res.status(500).json({
      status: 'error',
      message: 'Failed to retrieve profile',
      code: 'INTERNAL_SERVER_ERROR',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  }
};
