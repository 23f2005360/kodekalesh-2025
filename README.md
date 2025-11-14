# DiseaseTrack - Anonymous Disease Tracking & Alerting System

A comprehensive, privacy-first mobile application for anonymous disease tracking and symptom reporting with real-time location-based alerts and AI-powered assistance.

## 🌟 Features

### Core Features
- **📊 Anonymous Symptom Reporting**: Report symptoms without revealing personal information
- **🗺️ Real-time Location Tracking**: Region-based aggregation with privacy-preserving location handling
- **🚨 Risk Alert System**: Automated alerts for symptom clusters and unusual increases
- **🤖 AI Chatbot Assistant**: Groq-powered conversational symptom reporting
- **🛡️ Shield Mode**: Bluetooth-based proximity tracking for anonymous exposure notifications
- **📍 Geospatial Analytics**: Interactive maps showing symptom hotspots and risk levels
- **🔔 Push Notifications**: Real-time alerts for nearby health concerns
- **📈 Statistics Dashboard**: View trends and analytics for your region

### Privacy & Security
- ✅ 100% Anonymous - No personal data collected
- ✅ Location coordinates rounded for privacy
- ✅ Device fingerprinting for duplicate prevention only
- ✅ Content moderation using AI
- ✅ Rate limiting and security headers
- ✅ Encrypted data transmission

## 🏗️ Tech Stack

### Frontend (React Native + Expo)
- **Framework**: React Native 0.81.5 with Expo ~54.0.23
- **Navigation**: Expo Router (file-based routing)
- **State Management**: React Hooks + AsyncStorage
- **Real-time**: Socket.IO Client
- **HTTP Client**: Axios
- **Location Services**: Expo Location
- **Bluetooth**: react-native-ble-plx (Shield Mode)
- **UI**: Custom themed components with iOS/Android support

### Backend (Node.js + Express)
- **Runtime**: Node.js with Express.js
- **Database**: MongoDB with Mongoose ODM
- **Real-time**: Socket.IO
- **AI/ML**: Groq API (llama-guard-3-8b, llama3-8b-8192)
- **Validation**: Express-validator
- **Security**: Helmet, CORS, Rate limiting
- **Geocoding**: OpenStreetMap Nominatim (free)

## 📋 Prerequisites

- **Node.js** >= 16.x
- **npm** or **yarn**
- **MongoDB** (local or cloud instance)
- **Expo CLI**: `npm install -g expo-cli`
- **iOS Simulator** (Mac only) or **Android Studio** (for Android development)
- **Groq API Key** (for AI features) - Get one at [console.groq.com](https://console.groq.com)

## 🚀 Quick Start

### 1. Clone the Repository

```bash
git clone <repository-url>
cd kodekalesh-2025
```

### 2. Install Dependencies

#### Frontend
```bash
npm install
```

#### Backend
```bash
cd backend
npm install
cd ..
```

### 3. Configure Environment Variables

#### Backend Configuration

Create `backend/.env`:

```env
# Database
MONGODB_URI=mongodb://localhost:27017/diseaseTrack

# Server
PORT=5000
NODE_ENV=development

# Frontend URL for CORS
CLIENT_URL=http://localhost:3000

# AI Services
GROQ_API_KEY=your_groq_api_key_here

# Security
JWT_SECRET=your_jwt_secret_here

# Optional: Proxy settings
TRUST_PROXY=loopback
```

#### Frontend Configuration

Create `.env` in the root directory:

```env
# Backend URL - Change based on your setup
EXPO_PUBLIC_BACKEND_URL=http://localhost:5000
```

**Important**: Update the backend URL based on your device:
- **iOS Simulator**: `http://localhost:5000`
- **Android Emulator**: `http://10.0.2.2:5000`
- **Physical Device**: `http://YOUR_COMPUTER_IP:5000` (find your IP using `ipconfig` on Windows or `ifconfig` on Mac/Linux)

### 4. Start MongoDB

#### Local MongoDB
```bash
# Windows
net start MongoDB

# Mac/Linux
sudo systemctl start mongod
# or
brew services start mongodb-community
```

#### Or use MongoDB Atlas (Cloud)
Update `MONGODB_URI` in `backend/.env` with your Atlas connection string.

### 5. Start the Backend Server

```bash
cd backend
npm start
# or for development with auto-reload:
npm run dev
```

You should see:
```
MongoDB connected
Server running on port 5000
```

### 6. Start the React Native App

In a new terminal, from the project root:

```bash
npm start
```

Then press:
- `i` for iOS simulator
- `a` for Android emulator
- Scan QR code with Expo Go app on physical device

## 🔧 Configuration & Setup

### Finding Your Computer's IP Address

For testing on physical devices, you need your computer's local IP:

#### Windows
```bash
ipconfig
# Look for "IPv4 Address" under your active network adapter
```

#### Mac/Linux
```bash
ifconfig
# Look for "inet" under your active network interface (usually en0 or wlan0)
```

Or use the included helper script:
```bash
node find-ip.js
```

### Update Server URL

Update the IP in `utils/config.ts`:

```typescript
const CONFIG = {
  COMPUTER_IP: 'http://YOUR_IP_HERE:5000', // Replace with your IP
};
```

### Testing Server Connection

The app includes a server connection test. Check the console logs when the app starts to verify connectivity.

## 📱 App Structure

```
kodekalesh-2025/
├── app/                      # Expo Router pages
│   ├── (tabs)/              # Tab navigation screens
│   │   ├── index.tsx        # Symptom reporting
│   │   ├── explore.tsx      # Map & statistics
│   │   ├── chat.tsx         # AI Chatbot
│   │   └── shield.tsx       # Shield Mode (BLE)
│   ├── _layout.tsx          # Root layout
│   └── modal.tsx            # Modal screens
├── components/              # Reusable components
│   ├── ui/                  # UI components
│   └── themed-*.tsx         # Themed components
├── utils/                   # Utilities
│   ├── api.ts              # API service
│   ├── config.ts           # App configuration
│   ├── locationService.ts  # Location utilities
│   ├── socketService.ts    # Socket.IO client
│   └── shieldModeService.ts # Bluetooth service
├── backend/                 # Backend server
│   ├── routes/             # API routes
│   ├── models/             # MongoDB models
│   ├── middleware/         # Express middleware
│   ├── utils/              # Backend utilities
│   └── server.js           # Entry point
├── constants/              # App constants
└── hooks/                  # Custom React hooks
```

## 🔌 API Endpoints

### Symptoms
- `POST /api/symptoms` - Report symptoms
- `PUT /api/symptoms/:reportId` - Update report
- `DELETE /api/symptoms/:reportId` - Delete report
- `GET /api/symptoms/stats/:region` - Get regional statistics
- `GET /api/symptoms/nearby` - Get nearby symptoms

### Alerts
- `GET /api/alerts/active` - Get active alerts
- `GET /api/alerts/:id` - Get alert details
- `POST /api/alerts/:id/read` - Mark alert as read
- `GET /api/alerts/history/:anonymousId` - Get alert history

### Chatbot
- `POST /api/chatbot/message` - Send message to AI
- `POST /api/chatbot/report` - Generate report from chat
- `GET /api/chatbot/history/:sessionId` - Get chat history
- `GET /api/chatbot/sessions/:anonymousId` - Get all sessions

### Shield Mode
- `POST /api/shield-mode/status` - Update Shield Mode status
- `POST /api/shield-mode/check` - Check nearby devices
- `POST /api/shield-mode/update-symptoms` - Update symptom flag
- `GET /api/shield-mode/my-status` - Get my status

### Locations
- `GET /api/locations/nearby` - Find nearby locations
- `GET /api/locations/search/:query` - Search locations
- `GET /api/locations/stats/realtime` - Get real-time stats

See [Backend README](backend/README.md) for detailed API documentation.

## 🛡️ Shield Mode

Shield Mode uses Bluetooth Low Energy (BLE) to anonymously detect proximity to others who have also reported symptoms.

**How it works:**
1. Enable Shield Mode to broadcast anonymous Bluetooth signals
2. App detects other Shield Mode users nearby
3. If they've reported symptoms, you receive a privacy-preserving notification
4. No personal data or location is shared

**Permissions Required:**
- Bluetooth
- Background location (to scan while app is closed)

## 🤖 AI Chatbot

The integrated chatbot uses Groq's Llama models to:
- Guide users through symptom reporting
- Answer health-related questions
- Provide general health advice (not medical diagnosis)
- Generate structured symptom reports

**Content Safety:**
- All messages are moderated using llama-guard-3-8b
- Inappropriate content is flagged and rejected
- Medical accuracy validation

## 📊 Real-time Features

The app uses Socket.IO for real-time updates:

**Events:**
- `symptom-reported` - New symptom in your region
- `new-alert` - New health alert
- `risk-update` - Risk level changed
- `symptom-deleted` - Report removed

**Rooms:**
Join region-specific rooms to receive localized updates only.

## 🐛 Troubleshooting

### Backend Connection Issues (404 Errors)

If you see `Request failed with status code 404`:

1. **Verify backend is running**:
   ```bash
   cd backend
   npm start
   ```

2. **Check the server URL** in your app:
   - Look at console logs when app starts
   - Verify it matches your backend URL

3. **Update URL in `.env`**:
   ```env
   EXPO_PUBLIC_BACKEND_URL=http://YOUR_IP:5000
   ```

4. **Clear cache and restart**:
   ```bash
   npm start -- --clear
   ```

### MongoDB Connection Issues

```bash
# Check if MongoDB is running
# Windows
sc query MongoDB

# Mac/Linux
sudo systemctl status mongod
```

### Location Not Working

1. Check location permissions in device settings
2. For iOS Simulator: Features → Location → Custom Location
3. For Android Emulator: Use Extended Controls → Location

### Bluetooth (Shield Mode) Issues

1. Ensure Bluetooth is enabled on device
2. Grant Bluetooth permissions when prompted
3. For iOS: Privacy & Security → Bluetooth
4. For Android: Settings → Apps → Permissions → Bluetooth

### Build Errors

```bash
# Clear all caches
npm start -- --clear
cd android && ./gradlew clean && cd ..
expo prebuild --clean
```

## 📦 Building for Production

### Android

```bash
# Development build
expo run:android

# Production build
eas build --platform android

# Or generate APK
cd android
./gradlew assembleRelease
```

### iOS

```bash
# Development build (Mac only)
expo run:ios

# Production build (requires Apple Developer account)
eas build --platform ios
```

### Configuration

Edit `app.json` and `eas.json` for build settings, app icons, splash screens, etc.

## 🧪 Testing

### Backend Tests
```bash
cd backend
npm test
```

### Frontend Testing
```bash
# Run linter
npm run lint

# Type checking
npx tsc --noEmit
```

## 🚀 Deployment

### Backend Deployment

**Recommended Platforms:**
- Railway
- Render
- Heroku
- AWS EC2
- DigitalOcean

**Environment Variables to Set:**
- `NODE_ENV=production`
- `MONGODB_URI` (production database)
- `CLIENT_URL` (production frontend URL)
- `GROQ_API_KEY`
- `JWT_SECRET`
- `PORT`

### Frontend Deployment

**For Web:**
```bash
npm run build:web
# Deploy to Vercel, Netlify, etc.
```

**For Mobile:**
1. Configure app signing
2. Build production APK/IPA
3. Submit to Google Play / App Store

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature-name`
3. Commit changes: `git commit -m 'Add feature'`
4. Push to branch: `git push origin feature-name`
5. Open a Pull Request

**Guidelines:**
- Follow existing code style
- Add tests for new features
- Update documentation
- Ensure backend endpoints are validated
- Test on both iOS and Android

## 📄 License

MIT License - see LICENSE file for details.

## 🙏 Acknowledgments

- **Groq** - AI/ML infrastructure
- **OpenStreetMap** - Free geocoding services
- **Expo** - React Native development platform
- **MongoDB** - Database platform

## 📞 Support

For issues and questions:
1. Check the [Troubleshooting](#-troubleshooting) section
2. Search existing GitHub issues
3. Create a new issue with:
   - Description of the problem
   - Steps to reproduce
   - Device/platform information
   - Relevant logs/screenshots

## 🗺️ Roadmap

- [ ] Push notifications for alerts
- [ ] Multi-language support
- [ ] Dark mode improvements
- [ ] Offline support
- [ ] Data export functionality
- [ ] Enhanced analytics dashboard
- [ ] Integration with health APIs
- [ ] Web version

---

**⚠️ Disclaimer**: This application is for informational purposes only and is not a substitute for professional medical advice, diagnosis, or treatment. Always seek the advice of your physician or other qualified health provider with any questions you may have regarding a medical condition.

---

Made with ❤️ for public health awareness

App Download link and QR
<img width="322" height="317" alt="image" src="https://github.com/user-attachments/assets/70dc993d-35c4-4282-b90d-8eac622c138f" />
https://expo.dev/accounts/altvedansh/projects/diseaseTrack/builds/ea849d06-e61a-4e31-b761-9a75cc93ad12

