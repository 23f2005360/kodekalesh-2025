const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  // Anonymous ID for tracking without personal info
  anonymousId: {
    type: String,
    required: true,
    unique: true,
    default: () => require('uuid').v4()
  },
  // Optional device ID for preventing duplicate reports
  deviceId: {
    type: String,
    sparse: true
  },
  // Bluetooth device ID for Shield Mode proximity detection
  bluetoothId: {
    type: String,
    sparse: true,
    index: true
  },
  // Shield Mode settings
  shieldMode: {
    enabled: {
      type: Boolean,
      default: false
    },
    lastActive: {
      type: Date
    },
    // Whether user is currently broadcasting as having symptoms
    hasSymptomsFlag: {
      type: Boolean,
      default: false
    }
  },
  // Location preferences (for region-based alerts)
  preferredRegions: [{
    type: String,
    enum: ['local', 'city', 'state', 'country']
  }],
  // Notification preferences
  notificationsEnabled: {
    type: Boolean,
    default: true
  },
  // Last activity timestamp
  lastActivity: {
    type: Date,
    default: Date.now
  },
  // Account creation timestamp
  createdAt: {
    type: Date,
    default: Date.now
  }
});

// Index for efficient queries
userSchema.index({ anonymousId: 1 });
userSchema.index({ lastActivity: -1 });

module.exports = mongoose.model('User', userSchema);
