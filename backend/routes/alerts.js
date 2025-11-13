const express = require('express');
const Alert = require('../models/Alert');
const User = require('../models/User');
const { io } = require('../server');

const router = express.Router();

// GET /api/alerts/active - Get active alerts for a location
router.get('/active', async (req, res) => {
  try {
    const { lng, lat, radius = 50000 } = req.query;

    let query;
    if (lng && lat) {
      // Location-specific alerts
      query = Alert.findActiveAlertsForLocation(
        parseFloat(lng),
        parseFloat(lat),
        parseInt(radius)
      );
    } else {
      // General alerts (no location filter)
      query = Alert.find({
        status: 'active',
        validFrom: { $lte: new Date() },
        validUntil: { $gte: new Date() }
      });
    }

    const alerts = await query
      .populate('recipients.userId', 'anonymousId')
      .sort({ createdAt: -1 })
      .limit(20);

    res.json({
      count: alerts.length,
      alerts: alerts.map(alert => ({
        id: alert._id,
        type: alert.type,
        title: alert.title,
        message: alert.message,
        severity: alert.severity,
        location: alert.location,
        validUntil: alert.validUntil,
        createdAt: alert.createdAt
      }))
    });

  } catch (error) {
    console.error('Error fetching active alerts:', error);
    res.status(500).json({ error: 'Failed to fetch active alerts' });
  }
});

// GET /api/alerts/:id - Get specific alert details
router.get('/:id', async (req, res) => {
  try {
    const alert = await Alert.findById(req.params.id);

    if (!alert) {
      return res.status(404).json({ error: 'Alert not found' });
    }

    res.json({
      id: alert._id,
      type: alert.type,
      title: alert.title,
      message: alert.message,
      severity: alert.severity,
      location: alert.location,
      triggerData: alert.triggerData,
      validFrom: alert.validFrom,
      validUntil: alert.validUntil,
      status: alert.status,
      createdAt: alert.createdAt
    });

  } catch (error) {
    console.error('Error fetching alert:', error);
    res.status(500).json({ error: 'Failed to fetch alert' });
  }
});

// POST /api/alerts/:id/read - Mark alert as read for a user
router.post('/:id/read', async (req, res) => {
  try {
    const { anonymousId } = req.body;

    if (!anonymousId) {
      return res.status(400).json({ error: 'Anonymous ID is required' });
    }

    const user = await User.findOne({ anonymousId });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const alert = await Alert.findById(req.params.id);
    if (!alert) {
      return res.status(404).json({ error: 'Alert not found' });
    }

    // Check if user already marked as read
    const existingRecipient = alert.recipients.find(
      recipient => recipient.userId.toString() === user._id.toString()
    );

    if (existingRecipient) {
      existingRecipient.readAt = new Date();
    } else {
      alert.recipients.push({
        userId: user._id,
        deliveredAt: new Date(),
        readAt: new Date()
      });
    }

    await alert.save();

    res.json({ message: 'Alert marked as read' });

  } catch (error) {
    console.error('Error marking alert as read:', error);
    res.status(500).json({ error: 'Failed to mark alert as read' });
  }
});

// POST /api/alerts/create - Create a new alert (admin/system only)
router.post('/create', async (req, res) => {
  try {
    const {
      type,
      title,
      message,
      severity,
      location,
      validUntil,
      targetRegions,
      triggerData
    } = req.body;

    // Validate required fields
    if (!type || !title || !message || !location || !validUntil) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const alert = new Alert({
      type,
      title,
      message,
      severity: severity || 'medium',
      location,
      validUntil: new Date(validUntil),
      targetRegions: targetRegions || [],
      triggerData,
      createdBy: 'system'
    });

    await alert.save();

    // Emit real-time alert to affected regions
    if (targetRegions && targetRegions.length > 0) {
      targetRegions.forEach(region => {
        if (region.city) {
          io.to(region.city).emit('new-alert', {
            alertId: alert._id,
            type: alert.type,
            title: alert.title,
            severity: alert.severity,
            region: region.city
          });
        }
      });
    }

    res.status(201).json({
      message: 'Alert created successfully',
      alertId: alert._id
    });

  } catch (error) {
    console.error('Error creating alert:', error);
    res.status(500).json({ error: 'Failed to create alert' });
  }
});

// PUT /api/alerts/:id - Update alert status
router.put('/:id', async (req, res) => {
  try {
    const { status, validUntil } = req.body;

    const updateData = {};
    if (status) updateData.status = status;
    if (validUntil) updateData.validUntil = new Date(validUntil);

    const alert = await Alert.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true }
    );

    if (!alert) {
      return res.status(404).json({ error: 'Alert not found' });
    }

    // Emit status update if alert was cancelled or expired
    if (status === 'cancelled' || status === 'expired') {
      io.emit('alert-updated', {
        alertId: alert._id,
        status: alert.status
      });
    }

    res.json({
      message: 'Alert updated successfully',
      alert: {
        id: alert._id,
        status: alert.status,
        validUntil: alert.validUntil
      }
    });

  } catch (error) {
    console.error('Error updating alert:', error);
    res.status(500).json({ error: 'Failed to update alert' });
  }
});

// GET /api/alerts/history - Get alert history for a user
router.get('/history/:anonymousId', async (req, res) => {
  try {
    const { anonymousId } = req.params;
    const { limit = 50 } = req.query;

    const user = await User.findOne({ anonymousId });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const alerts = await Alert.find({
      'recipients.userId': user._id
    })
    .select('type title message severity location validFrom validUntil recipients createdAt')
    .sort({ createdAt: -1 })
    .limit(parseInt(limit));

    const userAlerts = alerts.map(alert => {
      const recipient = alert.recipients.find(
        r => r.userId.toString() === user._id.toString()
      );

      return {
        id: alert._id,
        type: alert.type,
        title: alert.title,
        message: alert.message,
        severity: alert.severity,
        location: alert.location,
        validFrom: alert.validFrom,
        validUntil: alert.validUntil,
        deliveredAt: recipient?.deliveredAt,
        readAt: recipient?.readAt,
        createdAt: alert.createdAt
      };
    });

    res.json({
      count: userAlerts.length,
      alerts: userAlerts
    });

  } catch (error) {
    console.error('Error fetching alert history:', error);
    res.status(500).json({ error: 'Failed to fetch alert history' });
  }
});

module.exports = router;
