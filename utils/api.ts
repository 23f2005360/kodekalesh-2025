import axios, { AxiosInstance, AxiosResponse } from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getServerUrl } from './config';

// API Configuration - uses same server URL as Socket.IO
const getApiBaseUrl = () => `${getServerUrl()}/api`;

// For physical device testing - export function to change base URL
export const setApiBaseUrl = (url: string) => {
  (apiService as any).defaults.baseURL = `${url}/api`;
};

export { getApiBaseUrl };

class ApiService {
  private api: AxiosInstance;
  private anonymousId: string | null = null;

  constructor() {
    this.api = axios.create({
      baseURL: getApiBaseUrl(),
      timeout: 10000,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Request interceptor to add anonymous ID
    this.api.interceptors.request.use(async (config) => {
      const anonymousId = await this.getAnonymousId();
      if (anonymousId) {
        config.headers['X-Anonymous-ID'] = anonymousId;
      }
      return config;
    });

    // Response interceptor for error handling
    this.api.interceptors.response.use(
      (response) => response,
      (error) => {
        console.error('API Error:', error);
        return Promise.reject(error);
      }
    );
  }

  private async getAnonymousId(): Promise<string> {
    if (this.anonymousId) {
      return this.anonymousId;
    }

    try {
      const stored = await AsyncStorage.getItem('anonymousId');
      if (stored) {
        this.anonymousId = stored;
        return stored;
      }

      // Generate new anonymous ID (React Native compatible)
      const timestamp = Date.now().toString(36);
      const randomPart = Math.random().toString(36).substring(2, 15);
      const newId = `anon-${timestamp}-${randomPart}`;
      await AsyncStorage.setItem('anonymousId', newId);
      this.anonymousId = newId;
      return newId;
    } catch (error) {
      console.error('Error getting anonymous ID:', error);
      return 'anonymous';
    }
  }

  // Symptoms API
  async reportSymptoms(data: SymptomReportData): Promise<AxiosResponse> {
    const anonymousId = await this.getAnonymousId();
    return this.api.post('/symptoms', {
      ...data,
      anonymousId
    });
  }

  async updateSymptomReport(reportId: string, data: SymptomReportData): Promise<AxiosResponse> {
    const anonymousId = await this.getAnonymousId();
    return this.api.put(`/symptoms/${reportId}`, {
      ...data,
      anonymousId
    });
  }

  async deleteSymptomReport(reportId: string): Promise<AxiosResponse> {
    const anonymousId = await this.getAnonymousId();
    return this.api.delete(`/symptoms/${reportId}`, {
      data: { anonymousId }
    });
  }

  async getSymptomStats(region: string, timeframe: string = '7d'): Promise<AxiosResponse> {
    return this.api.get(`/symptoms/stats/${region}`, {
      params: { timeframe }
    });
  }

  async getNearbySymptoms(lng: number, lat: number, radius: number = 50000): Promise<AxiosResponse> {
    return this.api.get('/symptoms/nearby', {
      params: { lng, lat, radius }
    });
  }

  // Alerts API
  async getActiveAlerts(lng?: number, lat?: number, radius: number = 50000): Promise<AxiosResponse> {
    return this.api.get('/alerts/active', {
      params: { lng, lat, radius }
    });
  }

  async getAlertDetails(alertId: string): Promise<AxiosResponse> {
    return this.api.get(`/alerts/${alertId}`);
  }

  async markAlertAsRead(alertId: string): Promise<AxiosResponse> {
    const anonymousId = await this.getAnonymousId();
    return this.api.post(`/alerts/${alertId}/read`, { anonymousId });
  }

  async getAlertHistory(): Promise<AxiosResponse> {
    const anonymousId = await this.getAnonymousId();
    return this.api.get(`/alerts/history/${anonymousId}`);
  }

  // Chatbot API
  async sendChatbotMessage(message: string, sessionId?: string): Promise<AxiosResponse> {
    const anonymousId = await this.getAnonymousId();
    return this.api.post('/chatbot/message', {
      message,
      sessionId,
      anonymousId
    });
  }

  async createSymptomReportFromChat(sessionId: string, location: LocationData): Promise<AxiosResponse> {
    const anonymousId = await this.getAnonymousId();
    return this.api.post('/chatbot/report', {
      sessionId,
      anonymousId,
      location
    });
  }

  async getChatHistory(sessionId: string): Promise<AxiosResponse> {
    const anonymousId = await this.getAnonymousId();
    return this.api.get(`/chatbot/history/${sessionId}`, {
      params: { anonymousId }
    });
  }

  async getChatbotSessions(): Promise<AxiosResponse> {
    const anonymousId = await this.getAnonymousId();
    return this.api.get(`/chatbot/sessions/${anonymousId}`);
  }

  // Locations API
  async getNearbyLocations(lng: number, lat: number): Promise<AxiosResponse> {
    return this.api.get('/locations/nearby', {
      params: { lng, lat }
    });
  }

  async searchLocations(query: string): Promise<AxiosResponse> {
    return this.api.get(`/locations/search/${query}`);
  }

  async getRealtimeStats(): Promise<AxiosResponse> {
    return this.api.get('/locations/stats/realtime');
  }

  // Settings and preferences
  async updateUserPreferences(preferences: UserPreferences): Promise<void> {
    const anonymousId = await this.getAnonymousId();
    await AsyncStorage.setItem(`preferences_${anonymousId}`, JSON.stringify(preferences));
  }

  async getUserPreferences(): Promise<UserPreferences> {
    const anonymousId = await this.getAnonymousId();
    try {
      const stored = await AsyncStorage.getItem(`preferences_${anonymousId}`);
      return stored ? JSON.parse(stored) : {
        notificationsEnabled: true,
        locationAccuracy: 'medium',
        language: 'en'
      };
    } catch {
      return {
        notificationsEnabled: true,
        locationAccuracy: 'medium',
        language: 'en'
      };
    }
  }

  // Shield Mode API
  async updateShieldModeStatus(bluetoothId: string, enabled: boolean): Promise<AxiosResponse> {
    const anonymousId = await this.getAnonymousId();
    return this.api.post('/shield-mode/status', {
      anonymousId,
      bluetoothId,
      enabled
    });
  }

  async checkNearbyDevices(bluetoothIds: string[]): Promise<AxiosResponse> {
    return this.api.post('/shield-mode/check', {
      bluetoothIds
    });
  }

  async updateSymptomFlag(): Promise<AxiosResponse> {
    const anonymousId = await this.getAnonymousId();
    return this.api.post('/shield-mode/update-symptoms', {
      anonymousId
    });
  }

  async getMyShieldModeStatus(): Promise<AxiosResponse> {
    const anonymousId = await this.getAnonymousId();
    return this.api.get('/shield-mode/my-status', {
      params: { anonymousId }
    });
  }
}

// Types
export interface Symptom {
  name: string;
  severity: 'mild' | 'moderate' | 'severe';
  duration?: number;
  notes?: string;
}

export interface LocationData {
  coordinates: [number, number]; // [longitude, latitude]
  region?: {
    city?: string;
    state?: string;
    country?: string;
  };
  accuracy?: 'high' | 'medium' | 'low';
}

export interface SymptomReportData {
  symptoms: Symptom[];
  location: LocationData;
  temperature?: number;
  symptomStartDate?: string;
}

export interface UserPreferences {
  notificationsEnabled: boolean;
  locationAccuracy: 'high' | 'medium' | 'low';
  language: string;
}

export interface NearbyDevice {
  bluetoothId: string;
  hasSymptoms: boolean;
  symptomCount: number;
  lastReportedAt: string;
  commonSymptoms: string[];
}

export interface ShieldModeStatus {
  enabled: boolean;
  hasSymptomsFlag: boolean;
}

export const apiService = new ApiService();
export default apiService;
