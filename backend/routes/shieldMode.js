const express = require('express');
const mongoose = require('mongoose');
const { body, validationResult } = require('express-validator');
const User = require('../models/User');
const Symptom = require('../models/Symptom');

const router = express.Router();

// Validation middleware
const validateShieldModeStatus = [
  body('anonymousId').isString().notEmpty().withMessage('Anonymous ID is required'),
  body('bluetoothId').isString().notEmpty().withMessage('Bluetooth ID is required'),
  body('enabled').isBoolean().withMessage('Enabled must be a boolean')
];

const validateShieldModeCheck = [
  body('bluetoothIds').isArray({ min: 1 }).withMessage('Bluetooth IDs array is required'),
  body('bluetoothIds.*').isString().notEmpty().withMessage('Invalid Bluetooth ID')
];

// POST /api/shield-mode/status - Update user's Shield Mode status
router.post('/status', validateShieldModeStatus, async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { anonymousId, bluetoothId, enabled } = req.body;

    // Find or create user
    let user = await User.findOne({ anonymousId });
    if (!user) {
      user = new User({
        anonymousId,
        bluetoothId,
        preferredRegions: ['local', 'city']
      });
    } else {
      user.bluetoothId = bluetoothId;
    }

    // Update Shield Mode status
    user.shieldMode = user.shieldMode || {};
    user.shieldMode.enabled = enabled;
    user.shieldMode.lastActive = new Date();

    // Check if user has active symptoms
    const hasActiveSymptoms = await Symptom.exists({
      userId: user._id,
      isActive: true,
      reportedAt: {
        $gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000) // Last 14 days
      }
    });

    user.shieldMode.hasSymptomsFlag = !!hasActiveSymptoms;
    user.lastActivity = new Date();

    await user.save();

    res.json({
      message: 'Shield Mode status updated',
      shieldMode: {
        enabled: user.shieldMode.enabled,
        hasSymptomsFlag: user.shieldMode.hasSymptomsFlag
      }
    });

  } catch (error) {
    console.error('Error updating Shield Mode status:', error);
    res.status(500).json({ error: 'Failed to update Shield Mode status' });
  }
});

// POST /api/shield-mode/check - Check symptom status of nearby devices
router.post('/check', validateShieldModeCheck, async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { bluetoothIds } = req.body;

    // Find users with these Bluetooth IDs who have Shield Mode enabled
    const users = await User.find({
      bluetoothId: { $in: bluetoothIds },
      'shieldMode.enabled': true
    }).select('bluetoothId shieldMode');

    // Check for users with active symptoms
    const usersWithSymptoms = users.filter(user => user.shieldMode?.hasSymptomsFlag);

    // Get detailed symptom information for users with symptoms
    const symptomsData = await Promise.all(
      usersWithSymptoms.map(async (user) => {
        const recentSymptoms = await Symptom.findOne({
          userId: user._id,
          isActive: true,
          reportedAt: {
            $gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
          }
        })
        .select('symptoms reportedAt')
        .sort({ reportedAt: -1 });

        return {
          bluetoothId: user.bluetoothId,
          hasSymptoms: true,
          symptomCount: recentSymptoms?.symptoms?.length || 0,
          lastReportedAt: recentSymptoms?.reportedAt,
          // Extract only symptom names for privacy
          commonSymptoms: recentSymptoms?.symptoms
            ?.slice(0, 3)
            .map(s => s.name) || []
        };
      })
    );

    res.json({
      totalScanned: bluetoothIds.length,
      devicesWithSymptoms: symptomsData.length,
      devices: symptomsData
    });

  } catch (error) {
    console.error('Error checking Shield Mode devices:', error);
    res.status(500).json({ error: 'Failed to check device status' });
  }
});

// POST /api/shield-mode/update-symptoms - Update user's symptom flag
// This should be called whenever a user reports or updates symptoms
router.post('/update-symptoms', async (req, res) => {
  try {
    const { anonymousId } = req.body;

    if (!anonymousId) {
      return res.status(400).json({ error: 'Anonymous ID is required' });
    }

    const user = await User.findOne({ anonymousId });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Check if user has active symptoms
    const hasActiveSymptoms = await Symptom.exists({
      userId: user._id,
      isActive: true,
      reportedAt: {
        $gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
      }
    });

    if (user.shieldMode) {
      user.shieldMode.hasSymptomsFlag = !!hasActiveSymptoms;
      await user.save();
    }

    res.json({
      message: 'Symptom flag updated',
      hasSymptomsFlag: !!hasActiveSymptoms
    });

  } catch (error) {
    console.error('Error updating symptom flag:', error);
    res.status(500).json({ error: 'Failed to update symptom flag' });
  }
});

// GET /api/shield-mode/my-status - Get current user's Shield Mode status
router.get('/my-status', async (req, res) => {
  try {
    const { anonymousId } = req.query;

    if (!anonymousId) {
      return res.status(400).json({ error: 'Anonymous ID is required' });
    }

    const user = await User.findOne({ anonymousId });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({
      shieldMode: user.shieldMode || {
        enabled: false,
        hasSymptomsFlag: false
      },
      bluetoothId: user.bluetoothId
    });

  } catch (error) {
    console.error('Error getting Shield Mode status:', error);
    res.status(500).json({ error: 'Failed to get Shield Mode status' });
  }
});

module.exports = router;

