const express = require('express');
const Location = require('../models/Location');
const { getRealtimeStats } = require('../utils/aggregationService');

const router = express.Router();

// GET /api/locations/nearby - Find locations containing a point
router.get('/nearby', async (req, res) => {
  try {
    const { lng, lat } = req.query;

    if (!lng || !lat) {
      return res.status(400).json({ error: 'Longitude and latitude are required' });
    }

    const locations = await Location.findLocationsContainingPoint(
      parseFloat(lng),
      parseFloat(lat)
    )
    .select('name type code center boundary population riskMetrics')
    .sort({ type: 1 }); // Cities first, then states, etc.

    res.json({
      count: locations.length,
      locations: locations.map(loc => ({
        id: loc._id,
        name: loc.name,
        type: loc.type,
        code: loc.code,
        center: loc.center,
        population: loc.population,
        riskMetrics: loc.riskMetrics
      }))
    });

  } catch (error) {
    console.error('Error finding nearby locations:', error);
    res.status(500).json({ error: 'Failed to find nearby locations' });
  }
});

// GET /api/locations/:id - Get location details
router.get('/:id', async (req, res) => {
  try {
    const location = await Location.findById(req.params.id)
      .select('name type code center boundary population riskMetrics metadata');

    if (!location) {
      return res.status(404).json({ error: 'Location not found' });
    }

    res.json({
      id: location._id,
      name: location.name,
      type: location.type,
      code: location.code,
      center: location.center,
      boundary: location.boundary,
      population: location.population,
      riskMetrics: location.riskMetrics,
      metadata: location.metadata
    });

  } catch (error) {
    console.error('Error fetching location:', error);
    res.status(500).json({ error: 'Failed to fetch location' });
  }
});

// GET /api/locations/search - Search locations by name
router.get('/search/:query', async (req, res) => {
  try {
    const { query } = req.params;
    const { type, limit = 10 } = req.query;

    const searchQuery = {
      name: { $regex: query, $options: 'i' },
      isActive: true
    };

    if (type) {
      searchQuery.type = type;
    }

    const locations = await Location.find(searchQuery)
      .select('name type code center population riskMetrics')
      .sort({ population: -1 }) // Sort by population descending
      .limit(parseInt(limit));

    res.json({
      count: locations.length,
      query,
      locations: locations.map(loc => ({
        id: loc._id,
        name: loc.name,
        type: loc.type,
        code: loc.code,
        center: loc.center,
        population: loc.population?.total,
        riskLevel: loc.riskMetrics?.currentRiskLevel
      }))
    });

  } catch (error) {
    console.error('Error searching locations:', error);
    res.status(500).json({ error: 'Failed to search locations' });
  }
});

// GET /api/locations/risk/:type - Get locations by risk level
router.get('/risk/:level/:type', async (req, res) => {
  try {
    const { level, type } = req.params;
    const { limit = 50 } = req.query;

    const locations = await Location.find({
      type,
      'riskMetrics.currentRiskLevel': level,
      isActive: true
    })
    .select('name type code center population riskMetrics')
    .sort({ 'population.total': -1 })
    .limit(parseInt(limit));

    res.json({
      count: locations.length,
      riskLevel: level,
      type,
      locations: locations.map(loc => ({
        id: loc._id,
        name: loc.name,
        type: loc.type,
        code: loc.code,
        center: loc.center,
        population: loc.population?.total,
        symptomReports: loc.riskMetrics?.symptomReports
      }))
    });

  } catch (error) {
    console.error('Error fetching locations by risk:', error);
    res.status(500).json({ error: 'Failed to fetch locations by risk level' });
  }
});

// POST /api/locations/update-risk - Update risk metrics for locations (admin/system)
router.post('/update-risk', async (req, res) => {
  try {
    const { locationIds } = req.body;

    let locations;
    if (locationIds && locationIds.length > 0) {
      locations = await Location.find({ _id: { $in: locationIds } });
    } else {
      // Update all locations (be careful with this in production)
      locations = await Location.find({ isActive: true });
    }

    const updatePromises = locations.map(location => location.updateRiskMetrics());
    await Promise.all(updatePromises);

    res.json({
      message: `Updated risk metrics for ${locations.length} locations`,
      updatedCount: locations.length
    });

  } catch (error) {
    console.error('Error updating risk metrics:', error);
    res.status(500).json({ error: 'Failed to update risk metrics' });
  }
});

// POST /api/locations/create - Create a new location (admin only)
router.post('/create', async (req, res) => {
  try {
    const {
      name,
      type,
      code,
      center,
      boundary,
      population,
      metadata
    } = req.body;

    // Validate required fields
    if (!name || !type || !center || !center.coordinates) {
      return res.status(400).json({ error: 'Name, type, and center coordinates are required' });
    }

    const location = new Location({
      name,
      type,
      code,
      center: {
        type: 'Point',
        coordinates: center.coordinates
      },
      boundary: boundary ? {
        type: boundary.type || 'Polygon',
        coordinates: boundary.coordinates
      } : undefined,
      population,
      metadata
    });

    await location.save();

    res.status(201).json({
      message: 'Location created successfully',
      location: {
        id: location._id,
        name: location.name,
        type: location.type,
        center: location.center
      }
    });

  } catch (error) {
    console.error('Error creating location:', error);

    if (error.code === 11000) {
      return res.status(409).json({ error: 'Location with this name already exists' });
    }

    res.status(500).json({ error: 'Failed to create location' });
  }
});

// PUT /api/locations/:id - Update location
router.put('/:id', async (req, res) => {
  try {
    const updates = req.body;

    // Don't allow updating critical fields through this endpoint
    delete updates._id;
    delete updates.createdAt;

    const location = await Location.findByIdAndUpdate(
      req.params.id,
      updates,
      { new: true, runValidators: true }
    );

    if (!location) {
      return res.status(404).json({ error: 'Location not found' });
    }

    res.json({
      message: 'Location updated successfully',
      location: {
        id: location._id,
        name: location.name,
        type: location.type,
        updatedAt: location.updatedAt
      }
    });

  } catch (error) {
    console.error('Error updating location:', error);
    res.status(500).json({ error: 'Failed to update location' });
  }
});

// GET /api/locations/stats/realtime - Get real-time system statistics
router.get('/stats/realtime', async (req, res) => {
  try {
    const stats = await getRealtimeStats();
    res.json(stats);
  } catch (error) {
    console.error('Error fetching realtime stats:', error);
    res.status(500).json({ error: 'Failed to fetch realtime statistics' });
  }
});

module.exports = router;
