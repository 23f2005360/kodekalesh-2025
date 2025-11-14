const express = require('express');
const mongoose = require('mongoose');
const { body, validationResult } = require('express-validator');
const Symptom = require('../models/Symptom');
const User = require('../models/User');
const Location = require('../models/Location');
const { moderateContent } = require('../utils/groqService');
const { io } = require('../server');

const router = express.Router();

const TRUST_PROXY_ENABLED = Boolean(process.env.TRUST_PROXY?.trim());

const normalizeIp = (ip) => ip ? ip.replace(/^::ffff:/, '') : ip;

const getClientIp = (req) => {
  const expressIp = normalizeIp(req.ip);
  if (expressIp) {
    return expressIp;
  }

  if (TRUST_PROXY_ENABLED) {
    const forwarded = req.headers['x-forwarded-for'];
    if (forwarded) {
      return normalizeIp(forwarded.split(',')[0].trim());
    }
  }

  if (req.socket?.remoteAddress) {
    return normalizeIp(req.socket.remoteAddress);
  }

  return null;
};

async function moderateSymptomNotes(symptoms) {
  const symptomsWithNotes = symptoms.filter(s => s.notes);
  if (symptomsWithNotes.length === 0) {
    return { moderationStatus: 'approved', moderationReason: '' };
  }

  try {
    const moderationResult = await moderateContent(
      symptomsWithNotes.map(s => s.notes).join(' ')
    );
    return {
      moderationStatus: moderationResult.isSafe ? 'approved' : 'flagged',
      moderationReason: moderationResult.reason
    };
  } catch (error) {
    console.error('Content moderation error:', error);
    return { moderationStatus: 'approved', moderationReason: '' };
  }
}

const sanitizeSymptomReport = (report) => ({
  id: report._id,
  symptoms: report.symptoms,
  location: report.location,
  temperature: report.temperature,
  symptomStartDate: report.symptomStartDate,
  reportedAt: report.reportedAt,
  updatedAt: report.updatedAt
});

// Validation middleware
const validateSymptomReport = [
  body('anonymousId').isString().notEmpty().withMessage('Anonymous ID is required'),
  body('symptoms').isArray({ min: 1 }).withMessage('At least one symptom is required'),
  body('symptoms.*.name').isIn([
    'fever', 'cough', 'rash', 'headache', 'fatigue', 'nausea',
    'vomiting', 'diarrhea', 'sore_throat', 'muscle_pain',
    'shortness_of_breath', 'loss_of_taste', 'loss_of_smell',
    'chest_pain', 'dizziness', 'chills', 'sweating', 'runny_nose',
    'congestion', 'sneezing', 'itchy_eyes', 'joint_pain', 'other'
  ]).withMessage('Invalid symptom name'),
  body('symptoms.*.severity').isIn(['mild', 'moderate', 'severe']).withMessage('Invalid severity level'),
  body('location.coordinates').isArray({ len: 2 }).withMessage('Location coordinates are required'),
  body('location.coordinates.0').isFloat({ min: -180, max: 180 }).withMessage('Invalid longitude'),
  body('location.coordinates.1').isFloat({ min: -90, max: 90 }).withMessage('Invalid latitude')
];

const validateReportOwnership = [
  body('anonymousId').isString().notEmpty().withMessage('Anonymous ID is required')
];

// POST /api/symptoms - Report symptoms
router.post('/', validateSymptomReport, async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { symptoms, location, temperature, symptomStartDate, anonymousId, deviceId } = req.body;
    const clientIp = getClientIp(req);

    if (!clientIp) {
      return res.status(400).json({ error: 'Unable to determine client IP address' });
    }

    const existingReport = await Symptom.findOne({ ipAddress: clientIp, isActive: true });
    if (existingReport) {
      return res.status(409).json({
        error: 'A report has already been submitted from this IP address. Please edit the existing report instead.',
        reportId: existingReport._id,
        report: sanitizeSymptomReport(existingReport)
      });
    }

    // Get or create anonymous user
    let user = await User.findOne({ anonymousId });
    if (!user) {
      user = new User({
        anonymousId,
        deviceId,
        preferredRegions: ['local', 'city']
      });
      await user.save();
    }

    // Moderate content if notes are provided
    const { moderationStatus, moderationReason } = await moderateSymptomNotes(symptoms);

    // Create symptom report
    const symptomReport = new Symptom({
      userId: user._id,
      ipAddress: clientIp,
      location: {
        type: 'Point',
        coordinates: location.coordinates,
        region: location.region || {},
        accuracy: location.accuracy || 'medium'
      },
      symptoms,
      temperature,
      symptomStartDate: symptomStartDate ? new Date(symptomStartDate) : undefined,
      moderationStatus,
      moderationReason
    });

    await symptomReport.save();

    // Update location risk metrics if we have region info
    if (location.region && location.region.city) {
      const locationDoc = await Location.findOne({
        name: location.region.city,
        type: 'city'
      });

      if (locationDoc) {
        await locationDoc.updateRiskMetrics();
      }
    }

    // Emit real-time update for region
    if (location.region && location.region.city) {
      io.to(location.region.city).emit('symptom-reported', {
        region: location.region.city,
        symptomCount: symptoms.length,
        timestamp: new Date()
      });
    }

    res.status(201).json({
      message: 'Symptom report submitted successfully',
      reportId: symptomReport._id,
      moderationStatus,
      report: sanitizeSymptomReport(symptomReport)
    });

  } catch (error) {
    console.error('Error reporting symptoms:', error);
    res.status(500).json({ error: 'Failed to submit symptom report' });
  }
});

// PUT /api/symptoms/:reportId - Update existing report
router.put('/:reportId', validateSymptomReport, async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { reportId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(reportId)) {
      return res.status(400).json({ error: 'Invalid report ID' });
    }

    const { symptoms, location, temperature, symptomStartDate, anonymousId } = req.body;
    const clientIp = getClientIp(req);

    const user = await User.findOne({ anonymousId });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const symptomReport = await Symptom.findById(reportId);
    if (!symptomReport || !symptomReport.isActive) {
      return res.status(404).json({ error: 'Report not found' });
    }

    const ownsReport =
      symptomReport.userId.equals(user._id) ||
      (clientIp && symptomReport.ipAddress === clientIp);

    if (!ownsReport) {
      return res.status(403).json({ error: 'You are not allowed to edit this report' });
    }

    const { moderationStatus, moderationReason } = await moderateSymptomNotes(symptoms);

    symptomReport.symptoms = symptoms;
    symptomReport.location = {
      type: 'Point',
      coordinates: location.coordinates,
      region: location.region || {},
      accuracy: location.accuracy || 'medium'
    };
    symptomReport.temperature = temperature;
    if (symptomStartDate) {
      symptomReport.symptomStartDate = new Date(symptomStartDate);
    }
    symptomReport.moderationStatus = moderationStatus;
    symptomReport.moderationReason = moderationReason;
    if (!symptomReport.ipAddress && clientIp) {
      symptomReport.ipAddress = clientIp;
    }

    await symptomReport.save();

    if (location.region && location.region.city) {
      const locationDoc = await Location.findOne({
        name: location.region.city,
        type: 'city'
      });

      if (locationDoc) {
        await locationDoc.updateRiskMetrics();
      }
    }

    if (location.region && location.region.city) {
      io.to(location.region.city).emit('symptom-updated', {
        region: location.region.city,
        symptomCount: symptoms.length,
        timestamp: new Date(),
        reportId: symptomReport._id
      });
    }

    res.json({
      message: 'Symptom report updated successfully',
      reportId: symptomReport._id,
      moderationStatus,
      report: sanitizeSymptomReport(symptomReport)
    });
  } catch (error) {
    console.error('Error updating symptom report:', error);
    res.status(500).json({ error: 'Failed to update symptom report' });
  }
});

// DELETE /api/symptoms/:reportId - Remove existing report
router.delete('/:reportId', validateReportOwnership, async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { reportId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(reportId)) {
      return res.status(400).json({ error: 'Invalid report ID' });
    }

    const { anonymousId } = req.body;
    const clientIp = getClientIp(req);

    const user = await User.findOne({ anonymousId });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const symptomReport = await Symptom.findById(reportId);
    if (!symptomReport || !symptomReport.isActive) {
      return res.status(404).json({ error: 'Report not found' });
    }

    const ownsReport =
      symptomReport.userId.equals(user._id) ||
      (clientIp && symptomReport.ipAddress === clientIp);

    if (!ownsReport) {
      return res.status(403).json({ error: 'You are not allowed to delete this report' });
    }

    symptomReport.isActive = false;
    await symptomReport.save();

    const reportCity = symptomReport.location?.region?.city;
    if (reportCity) {
      const locationDoc = await Location.findOne({
        name: reportCity,
        type: 'city'
      });

      if (locationDoc) {
        await locationDoc.updateRiskMetrics();
      }

      io.to(reportCity).emit('symptom-deleted', {
        region: reportCity,
        timestamp: new Date(),
        reportId: symptomReport._id
      });
    }

    res.json({
      message: 'Symptom report deleted successfully',
      reportId: symptomReport._id
    });
  } catch (error) {
    console.error('Error deleting symptom report:', error);
    res.status(500).json({ error: 'Failed to delete symptom report' });
  }
});

// GET /api/symptoms/stats/:region - Get symptom statistics for a region
router.get('/stats/:region', async (req, res) => {
  try {
    const { region } = req.params;
    const { timeframe = '7d' } = req.query;

    // Calculate date range
    const now = new Date();
    let startDate;
    switch (timeframe) {
      case '24h':
        startDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        break;
      case '7d':
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      case '30d':
        startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        break;
      default:
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    }

    // Aggregate symptom statistics
    const stats = await Symptom.aggregate([
      {
        $match: {
          'location.region.city': region,
          reportedAt: { $gte: startDate },
          isActive: true
        }
      },
      {
        $group: {
          _id: null,
          totalReports: { $sum: 1 },
          uniqueUsers: { $addToSet: '$userId' },
          symptoms: { $push: '$symptoms' }
        }
      },
      {
        $project: {
          totalReports: 1,
          uniqueUsers: { $size: '$uniqueUsers' },
          symptomBreakdown: {
            $reduce: {
              input: '$symptoms',
              initialValue: [],
              in: { $concatArrays: ['$$value', '$$this'] }
            }
          }
        }
      }
    ]);

    if (stats.length === 0) {
      return res.json({
        region,
        timeframe,
        totalReports: 0,
        uniqueUsers: 0,
        commonSymptoms: []
      });
    }

    // Process symptom breakdown
    const symptomCount = {};
    stats[0].symptomBreakdown.forEach(symptom => {
      if (symptomCount[symptom.name]) {
        symptomCount[symptom.name]++;
      } else {
        symptomCount[symptom.name] = 1;
      }
    });

    const commonSymptoms = Object.entries(symptomCount)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    res.json({
      region,
      timeframe,
      totalReports: stats[0].totalReports,
      uniqueUsers: stats[0].uniqueUsers,
      commonSymptoms
    });

  } catch (error) {
    console.error('Error fetching symptom stats:', error);
    res.status(500).json({ error: 'Failed to fetch symptom statistics' });
  }
});

// GET /api/symptoms/nearby - Get symptoms near a location
router.get('/nearby', async (req, res) => {
  try {
    const { lng, lat, radius = 50000 } = req.query; // radius in meters

    if (!lng || !lat) {
      return res.status(400).json({ error: 'Longitude and latitude are required' });
    }

    const symptoms = await Symptom.find({
      'location.coordinates': {
        $near: {
          $geometry: {
            type: 'Point',
            coordinates: [parseFloat(lng), parseFloat(lat)]
          },
          $maxDistance: parseInt(radius)
        }
      },
      isActive: true,
      reportedAt: {
        $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) // Last 7 days
      }
    })
    .select('symptoms location.coordinates reportedAt')
    .limit(100); // Limit results for performance

    // Anonymize the results
    const anonymizedSymptoms = symptoms.map(symptom => ({
      symptoms: symptom.symptoms.map(s => ({ name: s.name, severity: s.severity })),
      // Round coordinates to reduce precision for privacy
      location: {
        coordinates: [
          Math.round(symptom.location.coordinates[0] * 100) / 100,
          Math.round(symptom.location.coordinates[1] * 100) / 100
        ]
      },
      reportedAt: symptom.reportedAt
    }));

    res.json({
      count: anonymizedSymptoms.length,
      radius: parseInt(radius),
      symptoms: anonymizedSymptoms
    });

  } catch (error) {
    console.error('Error fetching nearby symptoms:', error);
    res.status(500).json({ error: 'Failed to fetch nearby symptoms' });
  }
});

module.exports = router;
