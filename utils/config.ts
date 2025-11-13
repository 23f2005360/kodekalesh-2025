// Configuration utility for React Native app
// Uses environment variables from .env file

const CONFIG = {
  // Backend server URLs - fallback values
  LOCALHOST: 'http://localhost:5000', // iOS Simulator
  COMPUTER_IP: 'http://172.16.20.18:5000', // Replace with your computer's IP
  ANDROID_EMULATOR: 'http://10.0.2.2:5000',

  // Current active configuration - from environment variable
  activeServerUrl: process.env.EXPO_PUBLIC_BACKEND_URL || 'http://localhost:5000',
};

// Function to set the active server URL
export const setServerUrl = (url: string) => {
  CONFIG.activeServerUrl = url;
  console.log(`🔄 Server URL changed to: ${url}`);
};

// Function to get current server URL
export const getServerUrl = () => {
  return CONFIG.activeServerUrl;
};

// Quick setup functions for common scenarios
export const useLocalhost = () => {
  setServerUrl(CONFIG.LOCHOST);
  console.log('🏠 Using localhost (iOS Simulator)');
};

export const useComputerIP = () => {
  setServerUrl(CONFIG.COMPUTER_IP);
  console.log('💻 Using computer IP (Physical Device)');
};

export const useAndroidEmulator = () => {
  setServerUrl(CONFIG.ANDROID_EMULATOR);
  console.log('🤖 Using Android emulator IP');
};

// Function to test server connection
export const testServerConnection = async (url?: string): Promise<boolean> => {
  const testUrl = url || CONFIG.activeServerUrl;

  try {
    const response = await fetch(`${testUrl}/api/locations/stats/realtime`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
      // Short timeout for quick testing
      signal: AbortSignal.timeout(5000),
    });

    return response.ok;
  } catch (error) {
    console.log(`❌ Connection test failed for ${testUrl}:`, error.message);
    return false;
  }
};

// Auto-detect environment (basic)
export const detectEnvironment = () => {
  // This is a simple heuristic - you might want to improve this
  const isProbablyPhysicalDevice = __DEV__ && Platform.OS === 'ios';
  const isProbablyAndroidEmulator = __DEV__ && Platform.OS === 'android';

  if (isProbablyAndroidEmulator) {
    return 'android-emulator';
  } else if (isProbablyPhysicalDevice) {
    return 'physical-device';
  } else {
    return 'simulator';
  }
};

// Initialize with detected environment
export const initializeConfig = () => {
  const env = detectEnvironment();

  switch (env) {
    case 'android-emulator':
      useAndroidEmulator();
      break;
    case 'physical-device':
      useComputerIP();
      break;
    default:
      useLocalhost();
  }

  console.log(`🎯 Auto-detected environment: ${env}`);
};

export default CONFIG;
