import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface LocationData {
  latitude: number;
  longitude: number;
  accuracy?: number;
  altitude?: number;
  timestamp?: number;
}

export interface GeocodedLocation {
  city?: string;
  state?: string;
  country?: string;
  postalCode?: string;
  displayName?: string;
}

class LocationService {
  private watchId: Location.LocationSubscription | null = null;
  private currentLocation: LocationData | null = null;

  // Request location permissions
  async requestPermissions(): Promise<boolean> {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        const { status: backgroundStatus } = await Location.requestBackgroundPermissionsAsync();
        return backgroundStatus === 'granted';
      }
      return true;
    } catch (error) {
      console.error('Error requesting location permissions:', error);
      return false;
    }
  }

  // Get current location
  async getCurrentLocation(): Promise<LocationData | null> {
    try {
      const hasPermission = await this.requestPermissions();
      if (!hasPermission) {
        throw new Error('Location permission not granted');
      }

      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
        timeout: 10000,
      });

      const locationData: LocationData = {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
        accuracy: location.coords.accuracy,
        altitude: location.coords.altitude,
        timestamp: location.timestamp,
      };

      this.currentLocation = locationData;
      return locationData;
    } catch (error) {
      console.error('Error getting current location:', error);
      return null;
    }
  }

  // Start location tracking
  async startLocationTracking(
    onLocationUpdate: (location: LocationData) => void,
    options: {
      accuracy?: Location.Accuracy;
      distanceInterval?: number;
      timeInterval?: number;
    } = {}
  ): Promise<boolean> {
    try {
      const hasPermission = await this.requestPermissions();
      if (!hasPermission) {
        return false;
      }

      const {
        accuracy = Location.Accuracy.Balanced,
        distanceInterval = 100, // meters
        timeInterval = 300000, // 5 minutes
      } = options;

      this.watchId = await Location.watchPositionAsync(
        {
          accuracy,
          distanceInterval,
          timeInterval,
        },
        (location) => {
          const locationData: LocationData = {
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
            accuracy: location.coords.accuracy,
            altitude: location.coords.altitude,
            timestamp: location.timestamp,
          };

          this.currentLocation = locationData;
          onLocationUpdate(locationData);
        }
      );

      return true;
    } catch (error) {
      console.error('Error starting location tracking:', error);
      return false;
    }
  }

  // Stop location tracking
  stopLocationTracking(): void {
    if (this.watchId) {
      this.watchId.remove();
      this.watchId = null;
    }
  }

  // Reverse geocode coordinates to address
  async reverseGeocode(latitude: number, longitude: number): Promise<GeocodedLocation | null> {
    try {
      const addresses = await Location.reverseGeocodeAsync({
        latitude,
        longitude,
      });

      if (addresses && addresses.length > 0) {
        const address = addresses[0];
        return {
          city: address.city,
          state: address.region,
          country: address.country,
          postalCode: address.postalCode,
          displayName: address.name,
        };
      }

      return null;
    } catch (error) {
      console.error('Error reverse geocoding:', error);
      return null;
    }
  }

  // Geocode address to coordinates
  async geocodeAddress(address: string): Promise<LocationData[]> {
    try {
      const locations = await Location.geocodeAsync(address);

      return locations.map(loc => ({
        latitude: loc.latitude,
        longitude: loc.longitude,
        accuracy: loc.accuracy,
      }));
    } catch (error) {
      console.error('Error geocoding address:', error);
      return [];
    }
  }

  // Get last known location
  getLastKnownLocation(): LocationData | null {
    return this.currentLocation;
  }

  // Store location history (for offline functionality)
  async storeLocationHistory(location: LocationData): Promise<void> {
    try {
      const history = await this.getLocationHistory();
      history.push({
        ...location,
        storedAt: Date.now(),
      });

      // Keep only last 100 locations
      if (history.length > 100) {
        history.splice(0, history.length - 100);
      }

      await AsyncStorage.setItem('locationHistory', JSON.stringify(history));
    } catch (error) {
      console.error('Error storing location history:', error);
    }
  }

  // Get stored location history
  async getLocationHistory(): Promise<(LocationData & { storedAt: number })[]> {
    try {
      const stored = await AsyncStorage.getItem('locationHistory');
      return stored ? JSON.parse(stored) : [];
    } catch (error) {
      console.error('Error getting location history:', error);
      return [];
    }
  }

  // Clear location history
  async clearLocationHistory(): Promise<void> {
    try {
      await AsyncStorage.removeItem('locationHistory');
    } catch (error) {
      console.error('Error clearing location history:', error);
    }
  }

  // Check if location services are enabled
  async isLocationServicesEnabled(): Promise<boolean> {
    try {
      return await Location.hasServicesEnabledAsync();
    } catch (error) {
      console.error('Error checking location services:', error);
      return false;
    }
  }

  // Calculate distance between two points
  calculateDistance(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
  ): number {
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

  // Format location for privacy (round coordinates)
  anonymizeLocation(
    location: LocationData,
    accuracy: 'high' | 'medium' | 'low' = 'medium'
  ): LocationData {
    let precision: number;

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
      default:
        precision = 4;
    }

    return {
      ...location,
      latitude: parseFloat(location.latitude.toFixed(precision)),
      longitude: parseFloat(location.longitude.toFixed(precision)),
    };
  }
}

export const locationService = new LocationService();
export default locationService;
