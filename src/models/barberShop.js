import mongoose from 'mongoose';

const barbershopSchema = new mongoose.Schema({
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  name: {
    type: String,
    required: true
  },
  profilePic: {
    type: String,
    required: true
  },
  description: {
    type: String,
    required: true
  },
  address: {
    type: String,
    required: true
  },
  services: [{
    type: String,
    required: true
  }],
  photos: [{
    type: String,
    }], // URLs
  location: {
      type: String,
      default: ''
  }
}, {
  timestamps: true
});

// barbershopSchema.index({ location: '2dsphere' }); // Enable geo queries

const Barbershop = mongoose.model('Barbershop', barbershopSchema);

export default Barbershop;

// This model defines the structure of a barbershop document in MongoDB.
// It includes fields for the owner, name, description, address, services offered, photos, and location.