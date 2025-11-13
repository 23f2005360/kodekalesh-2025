const mongoose = require('mongoose');

const locationSchema = new mongoose.Schema({
  // Location type
  type: {
    type: String,
    enum: ['country', 'state', 'city', 'district', 'neighborhood'],
    required: true
  },
  // Geographic identifiers
  name: {
    type: String,
    required: true
  },
  code: {
    type: String, // ISO codes, postal codes, etc.
    sparse: true
  },
  parentLocation: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Location'
  },
  // Geographic boundaries
  boundary: {
    type: {
      type: String,
      enum: ['Polygon', 'MultiPolygon'],
      default: 'Polygon'
    },
    coordinates: [[[Number]]] // GeoJSON polygon coordinates
  },
  // Center point for quick distance calculations
  center: {
    type: {
      type: String,
      enum: ['Point'],
      default: 'Point'
    },
    coordinates: {
      type: [Number], // [longitude, latitude]
      index: '2dsphere'
    }
  },
  // Population data (for risk assessment)
  population: {
    total: Number,
    density: Number, // per square km
    lastUpdated: Date
  },
  // Health infrastructure
  healthFacilities: {
    hospitals: Number,
    clinics: Number,
    testingCenters: Number
  },
  // Risk metrics (calculated periodically)
  riskMetrics: {
    currentRiskLevel: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      default: 'low'
    },
    symptomReports: {
      total: { type: Number, default: 0 },
      last24h: { type: Number, default: 0 },
      last7d: { type: Number, default: 0 },
      last30d: { type: Number, default: 0 }
    },
    commonSymptoms: [{
      symptom: String,
      count: Number,
      percentage: Number
    }],
    lastCalculated: {
      type: Date,
      default: Date.now
    }
  },
  // Administrative data
  metadata: {
    isoCode: String,
    timezone: String,
    currency: String,
    languages: [String]
  },
  // Status
  isActive: {
    type: Boolean,
    default: true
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
locationSchema.index({ 'center.coordinates': '2dsphere' });
locationSchema.index({ boundary: '2dsphere' });
locationSchema.index({ type: 1, 'riskMetrics.currentRiskLevel': 1 });
locationSchema.index({ parentLocation: 1 });

// Pre-save middleware
locationSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

// Methods for risk calculation
locationSchema.methods.updateRiskMetrics = async function() {
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

  try {
    const Symptom = mongoose.model('Symptom');

    // Count symptoms in different time windows
    const [total, last30d, last7d, last24h] = await Promise.all([
      Symptom.countDocuments({
        'location.region.city': this.name,
        isActive: true
      }),
      Symptom.countDocuments({
        'location.region.city': this.name,
        reportedAt: { $gte: thirtyDaysAgo },
        isActive: true
      }),
      Symptom.countDocuments({
        'location.region.city': this.name,
        reportedAt: { $gte: sevenDaysAgo },
        isActive: true
      }),
      Symptom.countDocuments({
        'location.region.city': this.name,
        reportedAt: { $gte: oneDayAgo },
        isActive: true
      })
    ]);

    // Get common symptoms
    const commonSymptomsAgg = await Symptom.aggregate([
      {
        $match: {
          'location.region.city': this.name,
          reportedAt: { $gte: sevenDaysAgo },
          isActive: true
        }
      },
      { $unwind: '$symptoms' },
      {
        $group: {
          _id: '$symptoms.name',
          count: { $sum: 1 }
        }
      },
      { $sort: { count: -1 } },
      { $limit: 10 }
    ]);

    const totalSymptoms = commonSymptomsAgg.reduce((sum, item) => sum + item.count, 0);
    const commonSymptoms = commonSymptomsAgg.map(item => ({
      symptom: item._id,
      count: item.count,
      percentage: totalSymptoms > 0 ? (item.count / totalSymptoms) * 100 : 0
    }));

    // Calculate risk level based on reports per capita
    let riskLevel = 'low';
    if (this.population && this.population.total) {
      const reportsPerThousand = (last7d / this.population.total) * 1000;
      if (reportsPerThousand > 50) riskLevel = 'critical';
      else if (reportsPerThousand > 20) riskLevel = 'high';
      else if (reportsPerThousand > 5) riskLevel = 'medium';
    }

    this.riskMetrics = {
      currentRiskLevel: riskLevel,
      symptomReports: {
        total,
        last24h,
        last7d,
        last30d
      },
      commonSymptoms,
      lastCalculated: new Date()
    };

    await this.save();
  } catch (error) {
    console.error('Error updating risk metrics:', error);
  }
};

// Static method to find locations containing a point
locationSchema.statics.findLocationsContainingPoint = function(longitude, latitude) {
  return this.find({
    boundary: {
      $geoIntersects: {
        $geometry: {
          type: 'Point',
          coordinates: [longitude, latitude]
        }
      }
    },
    isActive: true
  });
};

module.exports = mongoose.model('Location', locationSchema);
