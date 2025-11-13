import { io, Socket } from 'socket.io-client';
import { getServerUrl, setServerUrl as setConfigServerUrl } from './config';

interface ServerToClientEvents {
  'symptom-reported': (data: {
    region: string;
    symptomCount: number;
    timestamp: Date;
  }) => void;

  'new-alert': (data: {
    alertId: string;
    type: string;
    title: string;
    severity: string;
    region: string;
  }) => void;

  'risk-update': (data: {
    location: string;
    riskLevel: string;
    symptomReports: number;
    timestamp: Date;
  }) => void;

  'alert-updated': (data: {
    alertId: string;
    status: string;
  }) => void;
}

interface ClientToServerEvents {
  'join-region': (regionId: string) => void;
  'leave-region': (regionId: string) => void;
}

class SocketService {
  private socket: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;
  private connectedRegions: Set<string> = new Set();
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 3; // Reduced for faster feedback
  private serverUrl: string;

  constructor() {
    this.serverUrl = getServerUrl();
    this.connect();
  }

  private connect(): void {
    if (this.socket?.connected) {
      return;
    }

    try {
      // For React Native, use polling as primary transport and add better error handling
      this.socket = io(this.serverUrl, {
        transports: ['polling', 'websocket'], // Polling first, websocket fallback
        timeout: 10000,
        forceNew: true,
        reconnection: false, // We'll handle reconnection manually
        autoConnect: true,
        upgrade: true,
        rememberUpgrade: true,
        // Additional options for React Native compatibility
        jsonp: false,
        forceJSONP: false,
        extraHeaders: {
          'User-Agent': 'ReactNative-DiseaseTrack/1.0'
        }
      });

      this.socket.on('connect', () => {
        console.log('✅ Socket.IO connected to server');
        this.reconnectAttempts = 0;

        // Rejoin previously joined regions
        this.connectedRegions.forEach(region => {
          this.socket?.emit('join-region', region);
        });
      });

      this.socket.on('disconnect', (reason) => {
        console.log('❌ Socket.IO disconnected from server:', reason);

        if (reason === 'io server disconnect') {
          // Server disconnected, try to reconnect
          this.attemptReconnect();
        }
      });

      this.socket.on('connect_error', (error) => {
        console.error('❌ Socket.IO connection error:', error);
        this.attemptReconnect();
      });

      this.socket.on('reconnect_attempt', (attemptNumber) => {
        console.log(`🔄 Socket.IO reconnection attempt ${attemptNumber}`);
      });

      this.socket.on('reconnect', (attemptNumber) => {
        console.log(`✅ Socket.IO reconnected after ${attemptNumber} attempts`);
      });

    } catch (error) {
      console.error('❌ Failed to create socket connection:', error);
    }
  }

  private attemptReconnect(): void {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      console.log(`Attempting to reconnect (${this.reconnectAttempts}/${this.maxReconnectAttempts})`);

      setTimeout(() => {
        this.connect();
      }, 2000 * this.reconnectAttempts); // Exponential backoff
    } else {
      console.error('Max reconnection attempts reached');
    }
  }

  // Join a region's real-time updates
  joinRegion(regionId: string): void {
    if (!this.socket) {
      this.connect();
      return;
    }

    if (!this.connectedRegions.has(regionId)) {
      this.connectedRegions.add(regionId);
      this.socket.emit('join-region', regionId);
      console.log(`Joined region: ${regionId}`);
    }
  }

  // Leave a region's real-time updates
  leaveRegion(regionId: string): void {
    if (this.socket && this.connectedRegions.has(regionId)) {
      this.connectedRegions.delete(regionId);
      this.socket.emit('leave-region', regionId);
      console.log(`Left region: ${regionId}`);
    }
  }

  // Subscribe to symptom reports in a region
  onSymptomReported(callback: ServerToClientEvents['symptom-reported']): void {
    this.socket?.on('symptom-reported', callback);
  }

  // Subscribe to new alerts
  onNewAlert(callback: ServerToClientEvents['new-alert']): void {
    this.socket?.on('new-alert', callback);
  }

  // Subscribe to risk level updates
  onRiskUpdate(callback: ServerToClientEvents['risk-update']): void {
    this.socket?.on('risk-update', callback);
  }

  // Subscribe to alert updates
  onAlertUpdated(callback: ServerToClientEvents['alert-updated']): void {
    this.socket?.on('alert-updated', callback);
  }

  // Get connection status
  isConnected(): boolean {
    return this.socket?.connected || false;
  }

  // Get connected regions
  getConnectedRegions(): string[] {
    return Array.from(this.connectedRegions);
  }

  // Disconnect and clean up
  disconnect(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
      this.connectedRegions.clear();
      this.reconnectAttempts = 0;
    }
  }

  // Force reconnection
  reconnect(): void {
    this.disconnect();
    this.connect();
  }

  // Set custom server URL (useful for physical device testing)
  setServerUrl(url: string): void {
    if (this.serverUrl !== url) {
      console.log(`🔄 Changing server URL from ${this.serverUrl} to ${url}`);
      setConfigServerUrl(url);
      this.serverUrl = url;
      this.reconnect();
    }
  }

  // Get current server URL
  getServerUrl(): string {
    return this.serverUrl;
  }

  // Get socket instance (for advanced usage)
  getSocket(): Socket<ServerToClientEvents, ClientToServerEvents> | null {
    return this.socket;
  }

  // Test connection to different URLs (useful for debugging)
  async testConnection(url?: string): Promise<boolean> {
    const testUrl = url || this.serverUrl;
    return new Promise((resolve) => {
      const testSocket = io(testUrl, {
        transports: ['polling', 'websocket'],
        timeout: 5000,
        forceNew: true,
      });

      const timeout = setTimeout(() => {
        testSocket.disconnect();
        resolve(false);
      }, 5000);

      testSocket.on('connect', () => {
        clearTimeout(timeout);
        testSocket.disconnect();
        resolve(true);
      });

      testSocket.on('connect_error', () => {
        clearTimeout(timeout);
        testSocket.disconnect();
        resolve(false);
      });
    });
  }
}

// Create singleton instance
export const socketService = new SocketService();

// Export types for use in components
export type { ServerToClientEvents, ClientToServerEvents };
export default socketService;
