const mongoose = require('mongoose');

const symptomSchema = new mongoose.Schema({
  // Reference to anonymous user
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  // Network metadata
  ipAddress: {
    type: String,
    trim: true,
    index: true
  },
  // Location data (anonymized)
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
    // Region identifiers for aggregation
    region: {
      city: String,
      state: String,
      country: String,
      postalCode: String
    },
    // Accuracy level (for privacy)
    accuracy: {
      type: String,
      enum: ['high', 'medium', 'low'],
      default: 'medium'
    }
  },
  // Symptom data
  symptoms: [{
    name: {
      type: String,
      required: true,
      enum: [
        'fever', 'cough', 'rash', 'headache', 'fatigue', 'nausea',
        'vomiting', 'diarrhea', 'sore_throat', 'muscle_pain',
        'shortness_of_breath', 'loss_of_taste', 'loss_of_smell',
        'chest_pain', 'dizziness', 'chills', 'sweating', 'runny_nose',
        'congestion', 'sneezing', 'itchy_eyes', 'joint_pain', 'other'
      ]
    },
    severity: {
      type: String,
      enum: ['mild', 'moderate', 'severe'],
      required: true
    },
    duration: {
      type: Number, // hours
      min: 1
    },
    notes: String
  }],
  // Additional health data
  temperature: {
    type: Number, // in Celsius
    min: 25,  // Allow hypothermia readings
    max: 45   // Allow high fever readings
  },
  // Timestamp
  reportedAt: {
    type: Date,
    default: Date.now,
    index: true
  },
  updatedAt: {
    type: Date,
    default: Date.now
  },
  // Optional: when symptoms started
  symptomStartDate: {
    type: Date
  },
  // Moderation status (using Groq)
  moderationStatus: {
    type: String,
    enum: ['pending', 'approved', 'flagged', 'rejected'],
    default: 'approved'
  },
  moderationReason: String,
  // For aggregation purposes
  isActive: {
    type: Boolean,
    default: true
  }
});

// Indexes for efficient queries
symptomSchema.index({ 'location.coordinates': '2dsphere' });
symptomSchema.index({ reportedAt: -1 });
symptomSchema.index({ userId: 1, reportedAt: -1 });
symptomSchema.index({ 'location.region.city': 1, reportedAt: -1 });
symptomSchema.index({ 'location.region.state': 1, reportedAt: -1 });

// Pre-save middleware to update user's last activity
symptomSchema.pre('save', async function(next) {
  try {
    this.updatedAt = new Date();
    await mongoose.model('User').findByIdAndUpdate(
      this.userId,
      { lastActivity: new Date() }
    );
    next();
  } catch (error) {
    next(error);
  }
});

module.exports = mongoose.model('Symptom', symptomSchema);
