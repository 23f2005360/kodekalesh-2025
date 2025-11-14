import { Platform, PermissionsAndroid, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import apiService, { NearbyDevice } from './api';

// Import BLE types but handle missing native module gracefully
let BleManager: any = null;
let State: any = null;

try {
  const bleModule = require('react-native-ble-plx');
  BleManager = bleModule.BleManager;
  State = bleModule.State;
} catch (error) {
  console.warn('react-native-ble-plx not available:', error);
}

// UUID for our app's Shield Mode service
const SHIELD_MODE_SERVICE_UUID = '00001234-0000-1000-8000-00805f9b34fb';
const DEVICE_ID_CHARACTERISTIC_UUID = '00001235-0000-1000-8000-00805f9b34fb';

export interface ShieldModeAlert {
  id: string;
  deviceCount: number;
  devices: NearbyDevice[];
  timestamp: Date;
}

class ShieldModeService {
  private bleManager: any | null = null;
  private isScanning: boolean = false;
  private scanInterval: NodeJS.Timeout | null = null;
  private deviceId: string | null = null;
  private onAlertCallback: ((alert: ShieldModeAlert) => void) | null = null;
  private scannedDevices: Set<string> = new Set();
  private lastCheckTime: number = 0;
  private checkCooldown: number = 30000; // 30 seconds between checks

  constructor() {
    // Don't initialize BleManager here - do it lazily when needed
    this.initializeDeviceId();
  }

  private initializeBleManager() {
    if (!this.bleManager) {
      // Check if BleManager class was successfully imported
      if (!BleManager || typeof BleManager !== 'function') {
        console.warn('BleManager class not available - native module not linked');
        return null;
      }

      try {
        this.bleManager = new BleManager();
        console.log('BleManager initialized successfully');
      } catch (error: any) {
        console.error('Failed to initialize BleManager:', error?.message || error);
        console.warn('BLE functionality not available - please rebuild app with native modules');
        // Mark as permanently unavailable
        this.bleManager = null;
      }
    }
    return this.bleManager;
  }

  private async initializeDeviceId() {
    try {
      let id = await AsyncStorage.getItem('bluetooth_device_id');
      if (!id) {
        // Generate unique device ID
        const timestamp = Date.now().toString(36);
        const randomPart = Math.random().toString(36).substring(2, 15);
        id = `shield-${timestamp}-${randomPart}`;
        await AsyncStorage.setItem('bluetooth_device_id', id);
      }
      this.deviceId = id;
    } catch (error) {
      console.error('Error initializing device ID:', error);
    }
  }

  async getDeviceId(): Promise<string> {
    if (!this.deviceId) {
      await this.initializeDeviceId();
    }
    return this.deviceId || 'unknown';
  }

  async requestPermissions(): Promise<boolean> {
    console.log(`Requesting permissions on ${Platform.OS}...`);
    
    if (Platform.OS === 'android') {
      try {
        const apiLevel = Platform.Version;
        console.log(`Android API level: ${apiLevel}`);
        
        if (apiLevel >= 31) {
          // Android 12+ requires BLUETOOTH_SCAN and BLUETOOTH_CONNECT
          console.log('Requesting Android 12+ Bluetooth permissions...');
          
          // Request them one by one with alerts to guide the user
          const scanResult = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
            {
              title: 'Bluetooth Scan Permission',
              message: 'Shield Mode needs to scan for nearby devices with symptoms.',
              buttonPositive: 'Allow'
            }
          );
          
          const connectResult = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
            {
              title: 'Bluetooth Connect Permission',
              message: 'Shield Mode needs to connect to nearby devices.',
              buttonPositive: 'Allow'
            }
          );
          
          const locationResult = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
            {
              title: 'Location Permission',
              message: 'Bluetooth scanning requires location permission on Android.',
              buttonPositive: 'Allow'
            }
          );
          
          const allGranted = 
            scanResult === PermissionsAndroid.RESULTS.GRANTED &&
            connectResult === PermissionsAndroid.RESULTS.GRANTED &&
            locationResult === PermissionsAndroid.RESULTS.GRANTED;
          
          console.log('Permission results:', { scanResult, connectResult, locationResult });
          return allGranted;
        } else {
          // Android 11 and below
          console.log('Requesting legacy Android Bluetooth permissions...');
          
          const locationResult = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
            {
              title: 'Location Permission',
              message: 'Shield Mode needs location permission for Bluetooth scanning.',
              buttonPositive: 'Allow'
            }
          );
          
          console.log('Permission result:', { locationResult });
          return locationResult === PermissionsAndroid.RESULTS.GRANTED;
        }
      } catch (err) {
        console.error('Error requesting Bluetooth permissions:', err);
        return false;
      }
    }
    
    // iOS handles permissions differently - will prompt when BLE is used
    console.log('iOS detected, permissions will be requested automatically');
    return true;
  }

  async checkBluetoothState(): Promise<boolean> {
    try {
      const manager = this.initializeBleManager();
      if (!manager) {
        Alert.alert(
          'Bluetooth Not Available',
          'Bluetooth functionality is not available on this device or platform.',
          [{ text: 'OK' }]
        );
        return false;
      }

      const state = await manager.state();
      const PoweredOn = State?.PoweredOn || 'PoweredOn';
      if (state !== PoweredOn) {
        Alert.alert(
          'Bluetooth Required',
          'Please enable Bluetooth to use Shield Mode.',
          [{ text: 'OK' }]
        );
        return false;
      }
      return true;
    } catch (error) {
      console.error('Error checking Bluetooth state:', error);
      return false;
    }
  }

  setOnAlertCallback(callback: (alert: ShieldModeAlert) => void) {
    this.onAlertCallback = callback;
  }

  async isBleAvailable(): Promise<boolean> {
    // Check if we're on a platform that supports BLE
    if (Platform.OS === 'web') {
      console.log('Web platform detected - BLE not supported');
      return false;
    }
    
    try {
      // Try to initialize BLE manager
      const manager = this.initializeBleManager();
      if (!manager) {
        console.log('BLE Manager could not be initialized');
        return false;
      }
      console.log('BLE is available');
      return true;
    } catch (error: any) {
      console.error('BLE not available:', error?.message || error);
      return false;
    }
  }

  async startScanning(): Promise<boolean> {
    if (this.isScanning) {
      console.log('Already scanning');
      return true;
    }

    console.log('Starting Shield Mode scanning...');

    try {
      // Request permissions with timeout
      console.log('Requesting Bluetooth permissions...');
      const permissionPromise = this.requestPermissions();
      const timeoutPromise = new Promise<boolean>((resolve) => 
        setTimeout(() => {
          console.log('Permission request timed out');
          resolve(false);
        }, 15000)
      );
      
      const hasPermissions = await Promise.race([permissionPromise, timeoutPromise]);
      
      if (!hasPermissions) {
        console.log('Permissions denied or timed out');
        Alert.alert(
          'Permissions Required',
          'Shield Mode requires Bluetooth and Location permissions. Please enable them in your device settings.',
          [{ text: 'OK' }]
        );
        return false;
      }

      console.log('Permissions granted, checking Bluetooth state...');

      // Check Bluetooth state with timeout
      const statePromise = this.checkBluetoothState();
      const stateTimeoutPromise = new Promise<boolean>((resolve) => 
        setTimeout(() => {
          console.log('Bluetooth state check timed out');
          resolve(false);
        }, 10000)
      );
      
      const bluetoothEnabled = await Promise.race([statePromise, stateTimeoutPromise]);
      
      if (!bluetoothEnabled) {
        console.log('Bluetooth not enabled');
        return false;
      }

      console.log('Bluetooth enabled, updating backend status...');

      // Update backend status
      try {
        const deviceId = await this.getDeviceId();
        await apiService.updateShieldModeStatus(deviceId, true);
      } catch (error) {
        console.error('Error updating Shield Mode status:', error);
        // Don't fail if backend update fails
      }

      this.isScanning = true;
      this.scannedDevices.clear();

      // Start continuous scanning
      this.scanForNearbyDevices();
      
      // Set interval for periodic scans (every 30 seconds)
      this.scanInterval = setInterval(() => {
        this.scanForNearbyDevices();
      }, 30000);

      console.log('✅ Shield Mode scanning started successfully');
      return true;
    } catch (error) {
      console.error('Error starting Shield Mode:', error);
      return false;
    }
  }

  private async scanForNearbyDevices() {
    const manager = this.initializeBleManager();
    if (!manager) {
      console.error('BleManager not available');
      return;
    }

    try {
      console.log('Scanning for nearby Shield Mode devices...');
      
      // Clear previous scan results
      this.scannedDevices.clear();

      // Scan for devices with our service UUID
      manager.startDeviceScan(
        [SHIELD_MODE_SERVICE_UUID],
        { allowDuplicates: false },
        async (error, device) => {
          if (error) {
            console.error('Scan error:', error);
            return;
          }

          if (device && device.name && device.name.startsWith('ShieldMode_')) {
            // Extract device ID from name
            const deviceBtId = device.name.replace('ShieldMode_', '');
            
            if (!this.scannedDevices.has(deviceBtId)) {
              this.scannedDevices.add(deviceBtId);
              console.log(`Found Shield Mode device: ${deviceBtId}`);
            }
          }
        }
      );

      // Stop scan after 10 seconds
      setTimeout(async () => {
        if (manager) {
          manager.stopDeviceScan();
        }
        
        // Check with backend if any devices have symptoms
        if (this.scannedDevices.size > 0) {
          await this.checkDevicesForSymptoms();
        }
      }, 10000);

    } catch (error) {
      console.error('Error during scan:', error);
    }
  }

  private async checkDevicesForSymptoms() {
    // Apply cooldown to prevent too frequent checks
    const now = Date.now();
    if (now - this.lastCheckTime < this.checkCooldown) {
      console.log('Check cooldown active, skipping...');
      return;
    }

    this.lastCheckTime = now;

    try {
      const deviceIds = Array.from(this.scannedDevices);
      console.log(`Checking ${deviceIds.length} devices for symptoms...`);

      const response = await apiService.checkNearbyDevices(deviceIds);
      const data = response.data;

      if (data.devicesWithSymptoms > 0) {
        const alert: ShieldModeAlert = {
          id: `alert-${Date.now()}`,
          deviceCount: data.devicesWithSymptoms,
          devices: data.devices,
          timestamp: new Date()
        };

        console.log(`⚠️ ALERT: ${data.devicesWithSymptoms} nearby device(s) with symptoms detected!`);
        
        // Trigger callback
        if (this.onAlertCallback) {
          this.onAlertCallback(alert);
        }

        // Show system alert
        Alert.alert(
          '⚠️ Shield Mode Alert',
          `${data.devicesWithSymptoms} nearby ${data.devicesWithSymptoms === 1 ? 'device has' : 'devices have'} reported symptoms recently. Please maintain safe distance and follow safety protocols.`,
          [{ text: 'Understood', style: 'default' }]
        );
      } else {
        console.log('✓ No nearby devices with symptoms detected');
      }
    } catch (error) {
      console.error('Error checking devices for symptoms:', error);
    }
  }

  async stopScanning() {
    if (!this.isScanning) {
      return;
    }

    this.isScanning = false;
    
    // Stop BLE scanning
    if (this.bleManager) {
      try {
        this.bleManager.stopDeviceScan();
      } catch (error) {
        console.error('Error stopping BLE scan:', error);
      }
    }
    
    // Clear interval
    if (this.scanInterval) {
      clearInterval(this.scanInterval);
      this.scanInterval = null;
    }

    // Update backend status
    try {
      const deviceId = await this.getDeviceId();
      await apiService.updateShieldModeStatus(deviceId, false);
    } catch (error) {
      console.error('Error updating Shield Mode status:', error);
    }

    this.scannedDevices.clear();
    console.log('Shield Mode scanning stopped');
  }

  isCurrentlyScanning(): boolean {
    return this.isScanning;
  }

  async startBroadcasting(): Promise<boolean> {
    // Note: BLE peripheral mode (advertising) is more complex and platform-specific
    // iOS: Requires CoreBluetooth peripheral manager
    // Android: Requires BLE peripheral mode support (not all devices support it)
    
    // For now, we'll simulate broadcasting by ensuring our device is registered
    // In a production app, you'd implement actual BLE peripheral advertising here
    
    try {
      const deviceId = await this.getDeviceId();
      console.log(`Broadcasting as: ShieldMode_${deviceId}`);
      
      // In a real implementation, you would:
      // 1. Start BLE advertising with SHIELD_MODE_SERVICE_UUID
      // 2. Set the device name to ShieldMode_${deviceId}
      // 3. Add characteristics to allow other devices to read your symptom status
      
      return true;
    } catch (error) {
      console.error('Error starting broadcast:', error);
      return false;
    }
  }

  async stopBroadcasting() {
    // Stop BLE advertising
    console.log('Broadcasting stopped');
  }

  async destroy() {
    await this.stopScanning();
    await this.stopBroadcasting();
    if (this.bleManager) {
      try {
        this.bleManager.destroy();
      } catch (error) {
        console.error('Error destroying BleManager:', error);
      }
    }
  }
}

// Singleton instance
export const shieldModeService = new ShieldModeService();
export default shieldModeService;

