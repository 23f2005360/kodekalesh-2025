const Symptom = require('../models/Symptom');
const Location = require('../models/Location');
const Alert = require('../models/Alert');
const { io } = require('../server');

// Thresholds for alert generation
const ALERT_THRESHOLDS = {
  LOW: { reportsPerDay: 10, percentageIncrease: 50 },
  MEDIUM: { reportsPerDay: 25, percentageIncrease: 100 },
  HIGH: { reportsPerDay: 50, percentageIncrease: 200 },
  CRITICAL: { reportsPerDay: 100, percentageIncrease: 300 }
};

// Symptom clusters that might indicate outbreaks
const HIGH_RISK_SYMPTOM_CLUSTERS = [
  ['fever', 'cough'],
  ['fever', 'cough', 'shortness_of_breath'],
  ['fever', 'rash'],
  ['nausea', 'vomiting', 'diarrhea'],
  ['fever', 'headache', 'muscle_pain']
];

// Run periodic aggregation for all locations
async function runPeriodicAggregation() {
  try {
    console.log('Starting periodic symptom aggregation...');

    // Get all active locations
    const locations = await Location.find({ isActive: true });

    for (const location of locations) {
      await processLocationAggregation(location);
    }

    console.log(`Completed aggregation for ${locations.length} locations`);

    // Check for new alerts
    await checkForNewAlerts();

  } catch (error) {
    console.error('Error in periodic aggregation:', error);
  }
}

// Process aggregation for a specific location
async function processLocationAggregation(location) {
  try {
    const now = new Date();
    const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    // Aggregate symptom data
    const aggregation = await Symptom.aggregate([
      {
        $match: {
          'location.region.city': location.name,
          isActive: true,
          reportedAt: { $gte: thirtyDaysAgo }
        }
      },
      {
        $group: {
          _id: null,
          totalReports: { $sum: 1 },
          last24h: {
            $sum: {
              $cond: [{ $gte: ['$reportedAt', oneDayAgo] }, 1, 0]
            }
          },
          last7d: {
            $sum: {
              $cond: [{ $gte: ['$reportedAt', sevenDaysAgo] }, 1, 0]
            }
          },
          last30d: {
            $sum: {
              $cond: [{ $gte: ['$reportedAt', thirtyDaysAgo] }, 1, 0]
            }
          },
          symptoms: { $push: '$symptoms' }
        }
      }
    ]);

    const data = aggregation[0] || {
      totalReports: 0,
      last24h: 0,
      last7d: 0,
      last30d: 0,
      symptoms: []
    };

    // Flatten symptoms array
    const allSymptoms = data.symptoms.flat();

    // Calculate symptom frequencies
    const symptomCounts = {};
    allSymptoms.forEach(symptom => {
      if (symptomCounts[symptom.name]) {
        symptomCounts[symptom.name]++;
      } else {
        symptomCounts[symptom.name] = 1;
      }
    });

    // Create common symptoms array
    const totalSymptoms = allSymptoms.length;
    const commonSymptoms = Object.entries(symptomCounts)
      .map(([symptom, count]) => ({
        symptom,
        count,
        percentage: totalSymptoms > 0 ? (count / totalSymptoms) * 100 : 0
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    // Calculate risk level
    const reportsPerDay = data.last7d / 7;
    let riskLevel = 'low';

    if (reportsPerDay >= ALERT_THRESHOLDS.CRITICAL.reportsPerDay) {
      riskLevel = 'critical';
    } else if (reportsPerDay >= ALERT_THRESHOLDS.HIGH.reportsPerDay) {
      riskLevel = 'high';
    } else if (reportsPerDay >= ALERT_THRESHOLDS.MEDIUM.reportsPerDay) {
      riskLevel = 'medium';
    }

    // Check for unusual increases
    const recentIncrease = await checkForUnusualIncrease(location.name);

    // Update location risk metrics
    location.riskMetrics = {
      currentRiskLevel: riskLevel,
      symptomReports: {
        total: data.totalReports,
        last24h: data.last24h,
        last7d: data.last7d,
        last30d: data.last30d
      },
      commonSymptoms,
      lastCalculated: new Date(),
      unusualIncrease: recentIncrease
    };

    await location.save();

    // Emit real-time update
    io.to(location.name).emit('risk-update', {
      location: location.name,
      riskLevel,
      symptomReports: data.last24h,
      timestamp: new Date()
    });

  } catch (error) {
    console.error(`Error aggregating data for ${location.name}:`, error);
  }
}

// Check for unusual increases in symptom reports
async function checkForUnusualIncrease(locationName) {
  try {
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    // Get reports for last 7 days
    const recentReports = await Symptom.countDocuments({
      'location.region.city': locationName,
      reportedAt: { $gte: sevenDaysAgo },
      isActive: true
    });

    // Get reports for previous 7 days
    const previousReports = await Symptom.countDocuments({
      'location.region.city': locationName,
      reportedAt: { $gte: fourteenDaysAgo, $lt: sevenDaysAgo },
      isActive: true
    });

    if (previousReports === 0) {
      return recentReports > 5; // If no previous reports, any recent activity is unusual
    }

    const percentageIncrease = ((recentReports - previousReports) / previousReports) * 100;
    return percentageIncrease >= 50; // 50% increase is considered unusual

  } catch (error) {
    console.error('Error checking for unusual increase:', error);
    return false;
  }
}

// Check for symptom clusters that might indicate outbreaks
async function detectSymptomClusters(locationName) {
  try {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    // Get recent symptoms
    const recentSymptoms = await Symptom.find({
      'location.region.city': locationName,
      reportedAt: { $gte: sevenDaysAgo },
      isActive: true
    }).select('symptoms');

    if (recentSymptoms.length < 10) {
      return []; // Not enough data for cluster detection
    }

    const symptomSets = recentSymptoms.map(report =>
      new Set(report.symptoms.map(s => s.name))
    );

    const clusters = [];

    // Check each high-risk symptom combination
    HIGH_RISK_SYMPTOM_CLUSTERS.forEach(clusterSymptoms => {
      const clusterSet = new Set(clusterSymptoms);
      let count = 0;

      symptomSets.forEach(symptomSet => {
        // Check if report contains all symptoms in the cluster
        const hasAllSymptoms = clusterSymptoms.every(symptom =>
          symptomSet.has(symptom)
        );

        if (hasAllSymptoms) {
          count++;
        }
      });

      if (count >= 3) { // At least 3 reports with this cluster
        clusters.push({
          symptoms: clusterSymptoms,
          count,
          percentage: (count / recentSymptoms.length) * 100
        });
      }
    });

    return clusters.sort((a, b) => b.count - a.count);

  } catch (error) {
    console.error('Error detecting symptom clusters:', error);
    return [];
  }
}

// Check for new alerts and create them
async function checkForNewAlerts() {
  try {
    const locations = await Location.find({
      isActive: true,
      'riskMetrics.currentRiskLevel': { $in: ['high', 'critical'] }
    });

    for (const location of locations) {
      await evaluateAlertConditions(location);
    }

  } catch (error) {
    console.error('Error checking for new alerts:', error);
  }
}

// Evaluate if an alert should be created for a location
async function evaluateAlertConditions(location) {
  try {
    const existingAlert = await Alert.findOne({
      'location.region.city': location.name,
      status: 'active',
      validUntil: { $gt: new Date() }
    });

    if (existingAlert) {
      return; // Alert already exists
    }

    const riskLevel = location.riskMetrics.currentRiskLevel;
    const reportsLast24h = location.riskMetrics.symptomReports.last24h;
    const unusualIncrease = location.riskMetrics.unusualIncrease;

    let shouldCreateAlert = false;
    let alertType = 'symptom_cluster';
    let severity = 'medium';
    let title = '';
    let message = '';

    // Check conditions for creating alert
    if (riskLevel === 'critical' || (riskLevel === 'high' && unusualIncrease)) {
      shouldCreateAlert = true;
      severity = riskLevel === 'critical' ? 'critical' : 'high';

      if (unusualIncrease) {
        title = `Unusual Increase in Symptom Reports - ${location.name}`;
        message = `There has been an unusual increase in symptom reports in ${location.name}. Please stay vigilant and follow local health guidelines.`;
      } else {
        title = `Elevated Symptom Reports - ${location.name}`;
        message = `Symptom reports in ${location.name} are currently elevated. Monitor your health and seek medical attention if you experience symptoms.`;
      }
    }

    // Check for specific symptom clusters
    const clusters = await detectSymptomClusters(location.name);
    if (clusters.length > 0) {
      const topCluster = clusters[0];
      if (topCluster.count >= 5) {
        shouldCreateAlert = true;
        alertType = 'outbreak_warning';
        severity = 'high';
        title = `Potential Health Concern - ${location.name}`;
        message = `Multiple reports of ${topCluster.symptoms.join(', ')} in ${location.name}. This may indicate a health concern in the area.`;
      }
    }

    if (shouldCreateAlert) {
      const alert = new Alert({
        type: alertType,
        title,
        message,
        severity,
        location: {
          type: 'Point',
          coordinates: location.center.coordinates,
          region: {
            city: location.name,
            state: location.metadata?.state,
            country: location.metadata?.country
          }
        },
        validUntil: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
        triggerData: {
          symptomCount: reportsLast24h,
          timeWindow: 24,
          threshold: ALERT_THRESHOLDS[riskLevel.toUpperCase()].reportsPerDay,
          commonSymptoms: location.riskMetrics.commonSymptoms.slice(0, 3).map(s => s.symptom)
        },
        targetRegions: [{
          city: location.name,
          state: location.metadata?.state,
          country: location.metadata?.country
        }],
        createdBy: 'system'
      });

      await alert.save();

      // Emit real-time alert
      io.to(location.name).emit('new-alert', {
        alertId: alert._id,
        type: alert.type,
        title: alert.title,
        severity: alert.severity,
        region: location.name
      });

      console.log(`Created ${severity} alert for ${location.name}: ${title}`);
    }

  } catch (error) {
    console.error(`Error evaluating alert conditions for ${location.name}:`, error);
  }
}

// Get real-time statistics for dashboard
async function getRealtimeStats() {
  try {
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const [totalReports, lastHourReports, activeAlerts] = await Promise.all([
      Symptom.countDocuments({ isActive: true }),
      Symptom.countDocuments({
        reportedAt: { $gte: oneHourAgo },
        isActive: true
      }),
      Alert.countDocuments({
        status: 'active',
        validUntil: { $gt: now }
      })
    ]);

    // Get top locations by recent activity
    const topLocations = await Symptom.aggregate([
      {
        $match: {
          reportedAt: { $gte: oneDayAgo },
          isActive: true
        }
      },
      {
        $group: {
          _id: '$location.region.city',
          count: { $sum: 1 }
        }
      },
      { $sort: { count: -1 } },
      { $limit: 10 }
    ]);

    return {
      totalReports,
      lastHourReports,
      activeAlerts,
      topLocations: topLocations.map(loc => ({
        location: loc._id,
        reports: loc.count
      }))
    };

  } catch (error) {
    console.error('Error getting realtime stats:', error);
    return {
      totalReports: 0,
      lastHourReports: 0,
      activeAlerts: 0,
      topLocations: []
    };
  }
}

// Initialize periodic aggregation (call this when server starts)
function initializePeriodicAggregation() {
  // Run aggregation every 30 minutes
  setInterval(runPeriodicAggregation, 30 * 60 * 1000);

  // Run initial aggregation
  setTimeout(runPeriodicAggregation, 5000);
}

module.exports = {
  runPeriodicAggregation,
  processLocationAggregation,
  checkForNewAlerts,
  detectSymptomClusters,
  getRealtimeStats,
  initializePeriodicAggregation,
  ALERT_THRESHOLDS,
  HIGH_RISK_SYMPTOM_CLUSTERS
};
