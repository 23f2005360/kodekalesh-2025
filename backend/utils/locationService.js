const axios = require('axios');

// Reverse geocoding using OpenStreetMap Nominatim (free alternative)
async function reverseGeocode(latitude, longitude) {
  try {
    const response = await axios.get('https://nominatim.openstreetmap.org/reverse', {
      params: {
        lat: latitude,
        lon: longitude,
        format: 'json',
        addressdetails: 1,
        zoom: 14
      },
      headers: {
        'User-Agent': 'DiseaseTrack-App/1.0'
      }
    });

    if (response.data && response.data.address) {
      const address = response.data.address;
      return {
        city: address.city || address.town || address.village || address.hamlet,
        state: address.state || address.region,
        country: address.country,
        postalCode: address.postcode,
        county: address.county,
        suburb: address.suburb || address.neighbourhood,
        displayName: response.data.display_name
      };
    }

    return null;
  } catch (error) {
    console.error('Reverse geocoding error:', error.message);
    return null;
  }
}

// Batch reverse geocoding for multiple points
async function batchReverseGeocode(locations) {
  const results = [];

  // Process in batches to avoid rate limiting
  for (let i = 0; i < locations.length; i += 5) {
    const batch = locations.slice(i, i + 5);

    const batchPromises = batch.map(async (location) => {
      const result = await reverseGeocode(location.latitude, location.longitude);
      return {
        ...location,
        geocoded: result
      };
    });

    const batchResults = await Promise.all(batchPromises);
    results.push(...batchResults);

    // Small delay between batches
    if (i + 5 < locations.length) {
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }

  return results;
}

// Calculate distance between two points (in meters)
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371e3; // Earth's radius in meters
  const φ1 = lat1 * Math.PI / 180;
  const φ2 = lat2 * Math.PI / 180;
  const Δφ = (lat2 - lat1) * Math.PI / 180;
  const Δλ = (lon2 - lon1) * Math.PI / 180;

  const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ/2) * Math.sin(Δλ/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));

  return R * c;
}

// Check if a point is within a radius of another point
function isWithinRadius(centerLat, centerLon, pointLat, pointLon, radiusMeters) {
  const distance = calculateDistance(centerLat, centerLon, pointLat, pointLon);
  return distance <= radiusMeters;
}

// Get bounding box for a point and radius
function getBoundingBox(latitude, longitude, radiusMeters) {
  const R = 6371e3; // Earth's radius in meters
  const latRad = latitude * Math.PI / 180;
  const lonRad = longitude * Math.PI / 180;

  const angularRadius = radiusMeters / R;

  const minLat = latRad - angularRadius;
  const maxLat = latRad + angularRadius;

  const deltaLon = Math.asin(Math.sin(angularRadius) / Math.cos(latRad));
  const minLon = lonRad - deltaLon;
  const maxLon = lonRad + deltaLon;

  return {
    minLat: minLat * 180 / Math.PI,
    maxLat: maxLat * 180 / Math.PI,
    minLon: minLon * 180 / Math.PI,
    maxLon: maxLon * 180 / Math.PI
  };
}

// Validate location coordinates
function validateCoordinates(latitude, longitude) {
  const lat = parseFloat(latitude);
  const lon = parseFloat(longitude);

  if (isNaN(lat) || isNaN(lon)) {
    return { valid: false, error: 'Coordinates must be numbers' };
  }

  if (lat < -90 || lat > 90) {
    return { valid: false, error: 'Latitude must be between -90 and 90' };
  }

  if (lon < -180 || lon > 180) {
    return { valid: false, error: 'Longitude must be between -180 and 180' };
  }

  return { valid: true, coordinates: [lon, lat] };
}

// Anonymize location coordinates for privacy
function anonymizeLocation(latitude, longitude, accuracy = 'medium') {
  let precision;

  switch (accuracy) {
    case 'high':
      precision = 5; // ~1 meter precision
      break;
    case 'medium':
      precision = 4; // ~10 meter precision
      break;
    case 'low':
      precision = 3; // ~100 meter precision
      break;
    case 'very_low':
      precision = 2; // ~1km precision
      break;
    default:
      precision = 4;
  }

  return {
    latitude: parseFloat(latitude.toFixed(precision)),
    longitude: parseFloat(longitude.toFixed(precision))
  };
}

// Get location-based recommendations for privacy settings
function getPrivacyRecommendations(locationData) {
  const recommendations = {
    accuracy: 'medium',
    suggestions: []
  };

  // Analyze location data to provide privacy recommendations
  if (locationData.speed > 30) { // Moving fast (car)
    recommendations.accuracy = 'low';
    recommendations.suggestions.push('Consider using lower accuracy when moving quickly');
  }

  if (locationData.accuracy > 100) { // Poor GPS accuracy
    recommendations.suggestions.push('GPS accuracy is low - consider waiting for better signal');
  }

  return recommendations;
}

// Cluster nearby locations for aggregation
function clusterLocations(locations, maxDistance = 1000) {
  const clusters = [];
  const used = new Set();

  for (let i = 0; i < locations.length; i++) {
    if (used.has(i)) continue;

    const cluster = [locations[i]];
    used.add(i);

    for (let j = i + 1; j < locations.length; j++) {
      if (used.has(j)) continue;

      const distance = calculateDistance(
        locations[i].latitude, locations[i].longitude,
        locations[j].latitude, locations[j].longitude
      );

      if (distance <= maxDistance) {
        cluster.push(locations[j]);
        used.add(j);
      }
    }

    if (cluster.length > 1) {
      // Calculate cluster center
      const centerLat = cluster.reduce((sum, loc) => sum + loc.latitude, 0) / cluster.length;
      const centerLon = cluster.reduce((sum, loc) => sum + loc.longitude, 0) / cluster.length;

      clusters.push({
        center: { latitude: centerLat, longitude: centerLon },
        locations: cluster,
        count: cluster.length
      });
    }
  }

  return clusters;
}

// Format location for display (hide sensitive information)
function formatLocationForDisplay(locationData, privacyLevel = 'medium') {
  const formatted = { ...locationData };

  switch (privacyLevel) {
    case 'high':
      // Remove detailed location info
      delete formatted.exactAddress;
      delete formatted.postalCode;
      if (formatted.city) {
        formatted.location = formatted.city;
      }
      break;

    case 'medium':
      // Show city and state, hide exact coordinates
      formatted.location = [formatted.city, formatted.state].filter(Boolean).join(', ');
      delete formatted.coordinates;
      break;

    case 'low':
      // Only show general area
      formatted.location = formatted.state || formatted.country || 'Unknown Area';
      delete formatted.city;
      delete formatted.coordinates;
      break;
  }

  return formatted;
}

module.exports = {
  reverseGeocode,
  batchReverseGeocode,
  calculateDistance,
  isWithinRadius,
  getBoundingBox,
  validateCoordinates,
  anonymizeLocation,
  getPrivacyRecommendations,
  clusterLocations,
  formatLocationForDisplay
};
