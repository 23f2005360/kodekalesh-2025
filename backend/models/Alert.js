const mongoose = require('mongoose');

const alertSchema = new mongoose.Schema({
  // Alert type
  type: {
    type: String,
    enum: ['symptom_cluster', 'outbreak_warning', 'health_advisory', 'government_update'],
    required: true
  },
  // Geographic scope
  location: {
    type: {
      type: String,
      enum: ['Point'],
      default: 'Point'
    },
    coordinates: {
      type: [Number], // [longitude, latitude]
      required: true,
      index: '2dsphere'
    },
    region: {
      city: String,
      state: String,
      country: String,
      radius: Number // in meters
    }
  },
  // Alert details
  title: {
    type: String,
    required: true,
    maxlength: 200
  },
  message: {
    type: String,
    required: true,
    maxlength: 1000
  },
  severity: {
    type: String,
    enum: ['low', 'medium', 'high', 'critical'],
    default: 'medium'
  },
  // Trigger conditions (for symptom cluster alerts)
  triggerData: {
    symptomCount: Number,
    timeWindow: Number, // hours
    threshold: Number, // minimum reports to trigger
    commonSymptoms: [String]
  },
  // Target audience
  targetRegions: [{
    city: String,
    state: String,
    country: String
  }],
  // Validity period
  validFrom: {
    type: Date,
    default: Date.now
  },
  validUntil: {
    type: Date,
    required: true
  },
  // Status
  status: {
    type: String,
    enum: ['active', 'expired', 'cancelled'],
    default: 'active'
  },
  // Recipients tracking
  recipients: [{
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    deliveredAt: Date,
    readAt: Date
  }],
  // Metadata
  createdBy: {
    type: String,
    enum: ['system', 'admin', 'moderator'],
    default: 'system'
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// Indexes
alertSchema.index({ 'location.coordinates': '2dsphere' });
alertSchema.index({ validUntil: 1 });
alertSchema.index({ status: 1, validFrom: -1 });
alertSchema.index({ type: 1, status: 1 });

// Pre-save middleware
alertSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

// Method to check if alert is still valid
alertSchema.methods.isValid = function() {
  const now = new Date();
  return this.status === 'active' &&
         now >= this.validFrom &&
         now <= this.validUntil;
};

// Static method to find active alerts for a location
alertSchema.statics.findActiveAlertsForLocation = function(longitude, latitude, radius = 50000) {
  return this.find({
    status: 'active',
    validFrom: { $lte: new Date() },
    validUntil: { $gte: new Date() },
    'location.coordinates': {
      $near: {
        $geometry: {
          type: 'Point',
          coordinates: [longitude, latitude]
        },
        $maxDistance: radius
      }
    }
  });
};

module.exports = mongoose.model('Alert', alertSchema);
