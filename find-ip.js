const os = require('os');

// Function to get local IP address
function getLocalIP() {
  const interfaces = os.networkInterfaces();
  const addresses = [];

  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      // Skip internal and non-IPv4 addresses
      if (iface.family === 'IPv4' && !iface.internal) {
        addresses.push({
          name: name,
          address: iface.address,
          netmask: iface.netmask
        });
      }
    }
  }

  return addresses;
}

// Get possible server URLs for React Native
function getReactNativeServerUrls(port = 5000) {
  const localIPs = getLocalIP();
  const urls = [];

  localIPs.forEach(ip => {
    // Common React Native development URLs
    urls.push(`http://${ip.address}:${port}`);
  });

  // Add localhost for simulator/emulator
  urls.unshift(`http://localhost:${port}`);

  // Add common Android emulator IP
  urls.push(`http://10.0.2.2:${port}`);

  return urls;
}

console.log('🔍 Finding your local IP addresses for React Native development...\n');

const localIPs = getLocalIP();
if (localIPs.length === 0) {
  console.log('❌ No network interfaces found. Make sure you are connected to a network.');
  process.exit(1);
}

console.log('📡 Your network interfaces:');
localIPs.forEach((ip, index) => {
  console.log(`${index + 1}. ${ip.name}: ${ip.address}`);
});

console.log('\n🚀 Possible server URLs for React Native app:');
const serverUrls = getReactNativeServerUrls();
serverUrls.forEach((url, index) => {
  const type = index === 0 ? '(iOS Simulator)' :
              index === serverUrls.length - 1 ? '(Android Emulator)' :
              '(Physical Device)';
  console.log(`${index + 1}. ${url} ${type}`);
});

console.log('\n💡 Instructions:');
console.log('1. Make sure your backend server is running on port 5000');
console.log('2. In your React Native app, if connection fails, try updating the server URL:');
console.log('   socketService.setServerUrl("http://YOUR_IP:5000")');
console.log('3. For physical devices, use your computer\'s IP address (not localhost)');
console.log('4. Make sure both devices are on the same WiFi network');

console.log('\n🔧 To test connection manually, you can run:');
console.log(`curl http://${localIPs[0]?.address || 'YOUR_IP'}:5000/api/locations/stats/realtime`);

module.exports = { getLocalIP, getReactNativeServerUrls };