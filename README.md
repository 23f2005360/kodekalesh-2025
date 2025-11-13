# DiseaseTrack

DiseaseTrack is a privacy-first disease surveillance platform that combines an Expo / React Native mobile app with an Express + MongoDB backend. Residents can anonymously self-report symptoms, receive real-time health alerts, and chat with an AI assistant powered by Groq models. Public health analysts gain insight into location-based risk levels, symptom clusters, and unusual activity spikes through automated aggregation and alerting.

---

## Contents

1. [Key Features](#key-features)  
2. [Architecture](#architecture)  
3. [Tech Stack](#tech-stack)  
4. [Project Structure](#project-structure)  
5. [Getting Started](#getting-started)  
6. [Environment Variables](#environment-variables)  
7. [Running the Apps](#running-the-apps)  
8. [API Reference](#api-reference)  
9. [Real-time Events](#real-time-events)  
10. [Data Models](#data-models)  
11. [Testing](#testing)  
12. [Operational Notes](#operational-notes)  
13. [Troubleshooting](#troubleshooting)  
14. [Next Steps](#next-steps)

---

## Key Features

- **Anonymous Symptom Reporting** – Native mobile workflow with location autofill, severity tagging, temperature capture, and Groq-backed content moderation.
- **Live Health Dashboard** – Aggregated statistics (total reports, last-hour activity, top hotspots) and region-aware alerts delivered in real time via Socket.IO.
- **AI Health Assistant** – Guided conversations using Groq for symptom extraction, safety moderation, and wellness advice with strong medical disclaimers.
- **Automated Risk Scoring** – Scheduled aggregation calculates per-city risk levels, detects unusual increases, clusters high-risk symptom combinations, and auto-creates alerts.
- **Geo-aware Services** – Bi-directional location utilities in both client and server layers for reverse geocoding, anonymization, clustering, and boundary queries.
- **Privacy-first Design** – Anonymous identifiers, optional notes, rounded coordinates, and no personally identifiable information stored.

---

## Architecture

```
┌──────────────────────────┐        ┌──────────────────────────────┐
│ Expo / React Native App  │ ⇄ REST │ Express API (Node.js)        │
│ • Symptom reporting UI   │        │ • Symptoms, Alerts, Locations│
│ • AI chatbot              │        │ • Chatbot session management │
│ • Dashboard + sockets     │        │ • Groq moderation + advice   │
└────────────┬─────────────┘        └────────────┬─────────────────┘
             │  Socket.IO (polling + websocket)  │
             ▼                                    ▼
      Real-time updates                    MongoDB (Mongoose)
                                            • Symptom reports
                                            • Users (anonymous)
                                            • Alerts / Locations
                                            • Chatbot sessions
```

Supporting services:

- **Groq SDK** for content moderation, symptom analysis, and advice generation.
- **OpenStreetMap Nominatim** (via axios) for backend reverse geocoding.
- **Expo Location API** for device-side positioning and anonymization.

---

## Tech Stack

- **Mobile App**: Expo Router, React Native 0.81, TypeScript, Axios, Socket.IO Client, Expo Location, AsyncStorage.
- **Backend**: Node.js, Express, Mongoose, Socket.IO, Groq SDK, Express Validator, Helmet, Rate Limiting, Jest / Supertest.
- **Database**: MongoDB with geospatial indexes and aggregation pipelines.
- **Tooling**: ESLint, Expo CLI, Nodemon, Typescript (app), dotenv, scripts for project reset and IP detection.

---

## Project Structure

```
.
├── app/                     # Expo Router entry + tab screens
│   ├── (tabs)/              # Symptom reporting, dashboard, chatbot
│   └── modal.tsx            # Global modal routes (if extended)
├── components/              # Themed UI primitives and helpers
├── utils/                   # Client-side API, config, sockets, location helpers
├── backend/
│   ├── server.js            # Express bootstrap + Socket.IO setup
│   ├── routes/              # API route modules (symptoms, alerts, chatbot, locations)
│   ├── models/              # Mongoose schemas (Symptom, Alert, Location, User, Chatbot)
│   ├── utils/               # Aggregation pipeline, Groq services, geo helpers
│   └── middleware/          # (Reserved for auth/protection layers)
├── scripts/                 # Project utility scripts (reset, find IP)
├── package.json             # Expo app package definition
└── backend/package.json     # Backend package definition
```

---

## Getting Started

### Prerequisites

- **Node.js** 18.x or newer (Node 20 recommended for long-term support).
- **npm** 9+ (ships with Node). Yarn works but npm scripts are documented.
- **MongoDB** 6.x or MongoDB Atlas connection string.
- **Expo CLI** (optional, auto-installed with `npx expo` but useful globally).
- **Groq API key** for chatbot and moderation features.

### Clone and Install

```sh
git clone https://github.com/<your-org>/diseaseTrack.git
cd diseaseTrack

# Install client dependencies
npm install

# Install backend dependencies
cd backend
npm install
cd ..
```

---

## Environment Variables

Create separate `.env` files for the Expo app and backend.

### Expo / React Native (`.env` at project root)

```
EXPO_PUBLIC_BACKEND_URL=http://localhost:5000
```

- On physical devices, point this to your development machine (e.g. `http://192.168.0.42:5000`).
- `EXPO_PUBLIC_` prefix ensures the value is bundled into the app at build time.

### Backend (`backend/.env`)

```
PORT=5000
CLIENT_URL=http://localhost:8081
MONGODB_URI=mongodb://127.0.0.1:27017/diseaseTrack
GROQ_API_KEY=sk_your_groq_key
# Optional overrides
GROQ_TEXT_MODEL=llama3-70b-8192
```

- `CLIENT_URL` controls CORS and Socket.IO origins (default Expo dev server). Update when running the app elsewhere.
- `GROQ_API_KEY` is required for moderation, symptom parsing, and health advice. Without it, fallbacks return generic safe responses.
- If deploying, also set production-grade secrets (e.g. analytics keys, monitoring).

---

## Running the Apps

### 1. Start MongoDB

Run your local MongoDB instance (`mongod`) or ensure your Atlas cluster is reachable.

### 2. Start the backend

```sh
cd backend
npm run dev            # nodemon with auto-reload
# or
npm start              # plain node server.js
```

The server listens on `PORT` (default 5000) and initializes:

- Express middlewares (Helmet, CORS, JSON body parsing, rate limiting).
- MongoDB connection and indexes.
- Periodic aggregation timer (runs every 30 minutes, initial run after 5 seconds).
- Socket.IO server with polling/WebSocket transports tuned for React Native.

### 3. Start the Expo app

```sh
cd ../
npx expo start         # opens Expo developer tools
```

Useful Expo commands:

- `npm run android` – launch Android emulator.
- `npm run ios` – launch iOS simulator (macOS only).
- `npm run web` – run the app in a browser (limited feature parity).
- `npm run reset-project` – clean caches if the Metro bundler is stuck.

Make sure the Expo app can reach the backend URL defined in `EXPO_PUBLIC_BACKEND_URL`.

---

## API Reference

The backend exposes REST endpoints under `/api`. All responses are JSON.

### Symptoms (`/api/symptoms`)

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/` | Submit anonymous symptom report (validated, moderated, stored). |
| `GET` | `/stats/:region` | Aggregated statistics for a city (`timeframe` query: `24h`, `7d`, `30d`). |
| `GET` | `/nearby` | Geospatial search around `lng`, `lat` within optional `radius` (meters). |

Report payload (simplified):

```json
{
  "symptoms": [{ "name": "fever", "severity": "moderate", "notes": "..." }],
  "location": {
    "coordinates": [-73.935242, 40.73061],
    "region": { "city": "New York", "state": "NY", "country": "USA" },
    "accuracy": "medium"
  },
  "temperature": 37.5,
  "anonymousId": "auto-generated by client"
}
```

### Alerts (`/api/alerts`)

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/active` | Active alerts near optional `lng`, `lat`. Defaults to global alerts. |
| `GET` | `/:id` | Retrieve detailed alert payload. |
| `POST` | `/:id/read` | Mark alert as read for an anonymous user. |
| `POST` | `/create` | System/admin endpoint to create an alert (emits realtime event). |
| `PUT` | `/:id` | Update status or validity window. |
| `GET` | `/history/:anonymousId` | Fetch alert history for a user (secure via anonymous ID). |

### Locations (`/api/locations`)

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/nearby` | Return locations whose polygon contains `lng`, `lat`. |
| `GET` | `/search/:query` | Search by name with optional `type` filter. |
| `GET` | `/:id` | Retrieve single location with metadata and risk metrics. |
| `GET` | `/risk/:level/:type` | List locations at a given risk level and type. |
| `GET` | `/stats/realtime` | Snapshot totals for dashboard metrics. |
| `POST` | `/create` | Admin endpoint to register a new location. |
| `POST` | `/update-risk` | Recompute risk metrics (bulk or specific IDs). |
| `PUT` | `/:id` | Update location metadata. |

### Chatbot (`/api/chatbot`)

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/message` | Send a message, receive AI response (session auto-created). |
| `POST` | `/report` | Convert completed chatbot session into symptom report. |
| `GET` | `/history/:sessionId` | Retrieve message history (requires anonymous ID). |
| `GET` | `/sessions/:anonymousId` | List recent sessions for a user. |
| `DELETE` | `/session/:sessionId` | Mark session as completed/ended. |

- Content moderation uses Groq's `llama-guard` to keep conversations safe.
- Symptom extraction plus advice generation rely on Groq text models (auto-selected unless `GROQ_TEXT_MODEL` is set).

---

## Real-time Events

Socket.IO events provide live updates to the mobile dashboard.

**Client joins a region**

- `join-region` / `leave-region` (client → server) – subscribe to city-specific rooms.

**Server emits**

- `symptom-reported` – when a new report is stored; includes region, total symptoms, timestamp.
- `new-alert` – on alert creation, includes severity, title, and target region.
- `risk-update` – emitted by the aggregation service when location risk metrics change.
- `alert-updated` – alert status transitions (expired, cancelled).

The React Native client uses the custom `socketService` wrapper for connection management, reconnection backoff, and configuration changes.

---

## Data Models

Mongoose schemas are located in `backend/models/`. Highlights:

- **Symptom** – Stores anonymized reports with GeoJSON point, region metadata, symptom array, temperature, moderation status, and timestamps (geospatial + temporal indexes).
- **Alert** – Represents system or automated alerts with geofence, severity, trigger metadata, and recipient read-tracking.
- **Location** – Holds polygon boundaries, population, risk metrics, center coordinates, and helper methods for risk calculation.
- **User** – Anonymous user identity with preferred regions, device ID, and last activity (no PII).
- **ChatbotSession / ChatbotMessage** – Tracks session context, generated messages, moderation state, and completion status.

Refer to the model files for field-level definitions and helper methods such as `Location.updateRiskMetrics()` and `Alert.findActiveAlertsForLocation()`.

---

## Testing

Backend tests use Jest + Supertest (placeholders exist; expand as you implement coverage).

```sh
cd backend
npm test
```

Suggested focus areas for future tests:

- Symptom submission validation and moderation fallbacks.
- Aggregation edge cases (low/high report volumes, unusual increases).
- Chatbot session flows (session reuse, report creation).
- Alert lifecycle (creation, read receipt, status updates).

At present, the Expo app relies on manual / device testing. Consider adding component tests with Jest + React Native Testing Library and E2E flows with Detox once APIs stabilize.

---

## Operational Notes

- **Aggregation Service** – Runs every 30 minutes by default. Adjust the interval in `backend/utils/aggregationService.js` if you need faster feedback in development.
- **Groq Quotas** – API calls happen for moderation, symptom parsing, and advice. Cache or throttle if you approach rate limits.
- **Location Accuracy** – Client and server both include helper methods to anonymize coordinates. Review privacy requirements before increasing precision.
- **Server URL Utilities** – `utils/config.ts` and `find-ip.js` help configure LAN IPs for device testing. Update `CONFIG.COMPUTER_IP` (and fix the `useLocalhost` typo if needed) to match your network.
- **Security** – Rate limiting and Helmet are in place, but there is no authentication layer yet. Add admin auth before exposing create/update endpoints publicly.
- **Deployment** – Plan for environment-specific `.env` files, managed MongoDB, HTTPS termination, and Expo EAS builds.

---

## Troubleshooting

- **App cannot reach backend** – Confirm `EXPO_PUBLIC_BACKEND_URL` matches the machine IP reachable by your device/emulator. Android emulators often need `http://10.0.2.2:5000`.
- **Socket connection fails** – Check backend console for CORS or transport errors. The server expects `CLIENT_URL`; update if Expo runs on a different port or host.
- **Mongo errors on startup** – Ensure MongoDB is running and the URI is correct. For Atlas, allow your IP address and use SRV connection strings (`mongodb+srv://`).
- **Groq moderation blocking messages** – Inspect backend logs. If moderation service fails, the code defaults to safe responses, but flagged content returns a polite rejection.
- **Expo cache issues** – Use `npm run reset-project` to clear Metro, watchman, and derived data.

---

## Next Steps

- Implement automated tests for critical API paths and aggregation logic.
- Add authentication/authorization for admin-only routes (alerts, locations).
- Integrate push notifications for high-severity alerts.
- Build analytics dashboards (web) for public health officials.
- Harden deployment (Dockerfiles, CI/CD, environment promotion scripts).
- Expand chatbot intents (telemedicine routing, FAQ integration) while maintaining medical disclaimers.

---

### Maintainers

- Primary implementation: see Git history in `backend/` and `app/`.
- For questions or contributions, open GitHub issues or contact the core team.

Stay safe and keep your community informed! 🚑


