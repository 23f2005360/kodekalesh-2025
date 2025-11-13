# Disease Track Backend API

A comprehensive backend system for anonymous disease tracking and symptom reporting with real-time location-based aggregation and alert systems.

## Features

- **Anonymous Symptom Reporting**: Users can report symptoms without revealing personal information
- **Real-time Location Tracking**: Region-based aggregation with privacy-preserving location handling
- **Risk Alert System**: Automated alerts for symptom clusters and unusual increases
- **Chatbot Integration**: AI-powered assistant for easy symptom reporting
- **Content Moderation**: Groq-powered content safety using llama-guard
- **Real-time Updates**: WebSocket-based live updates for alerts and statistics

## Tech Stack

- **Runtime**: Node.js with Express.js
- **Database**: MongoDB with Mongoose ODM
- **Real-time**: Socket.IO
- **AI/ML**: Groq API (llama-guard-3-8b, llama3-8b-8192)
- **Validation**: Express-validator
- **Security**: Helmet, CORS, Rate limiting
- **Geocoding**: OpenStreetMap Nominatim (free)

## Installation

1. **Clone and navigate to backend directory:**
   ```bash
   cd backend
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Set up environment variables:**
   ```bash
   cp .env.example .env
   ```

   Edit `.env` with your configuration:
   ```env
   MONGODB_URI=mongodb://localhost:27017/diseaseTrack
   PORT=5000
   NODE_ENV=development
   CLIENT_URL=http://localhost:3000
   GROQ_API_KEY=your_groq_api_key_here
   JWT_SECRET=your_jwt_secret_here
   ```

4. **Start MongoDB** (if running locally)

5. **Start the server:**
   ```bash
   npm start
   # or for development with auto-restart:
   npm run dev
   ```

## API Endpoints

### Symptoms

#### POST `/api/symptoms`
Report symptoms anonymously.

**Request Body:**
```json
{
  "symptoms": [
    {
      "name": "fever",
      "severity": "moderate",
      "duration": 2,
      "notes": "Started yesterday"
    }
  ],
  "location": {
    "coordinates": [-122.4194, 37.7749],
    "region": {
      "city": "San Francisco",
      "state": "CA",
      "country": "US"
    },
    "accuracy": "medium"
  },
  "temperature": 38.5,
  "anonymousId": "uuid-here"
}
```

#### GET `/api/symptoms/stats/:region`
Get symptom statistics for a region.

#### GET `/api/symptoms/nearby`
Get anonymized symptom data near a location.

### Alerts

#### GET `/api/alerts/active`
Get active alerts near a location.

#### GET `/api/alerts/:id`
Get specific alert details.

#### POST `/api/alerts/:id/read`
Mark alert as read.

### Chatbot

#### POST `/api/chatbot/message`
Send message to AI chatbot.

#### POST `/api/chatbot/report`
Generate symptom report from chatbot conversation.

#### GET `/api/chatbot/history/:sessionId`
Get conversation history.

### Locations

#### GET `/api/locations/nearby`
Find locations containing a point.

#### GET `/api/locations/:id`
Get location details.

#### GET `/api/locations/search/:query`
Search locations by name.

#### GET `/api/locations/stats/realtime`
Get real-time system statistics.

## Database Models

### User
- Anonymous ID tracking
- Device fingerprinting
- Notification preferences

### Symptom
- Geo-spatial symptom reports
- Multiple symptoms per report
- Moderation status
- Temporal tracking

### Alert
- Location-based alerts
- Severity levels
- Target audience management
- Delivery tracking

### Location
- Geographic boundaries
- Population data
- Risk metrics
- Health infrastructure

### Chatbot Models
- Session management
- Message history
- Intent recognition
- Context tracking

## Real-time Features

### Socket.IO Events

#### Client Events
- `join-region`: Join a region's real-time updates
- `leave-region`: Leave a region's updates

#### Server Events
- `symptom-reported`: New symptom reported in region
- `new-alert`: New alert created
- `risk-update`: Risk level changed
- `alert-updated`: Alert status changed

## Aggregation System

The system automatically:
- Aggregates symptoms by region every 30 minutes
- Calculates risk levels based on report frequency
- Detects unusual increases (50%+ week-over-week)
- Identifies symptom clusters indicating potential outbreaks
- Generates automated alerts

### Risk Levels
- **Low**: < 10 reports/day
- **Medium**: 10-25 reports/day
- **High**: 25-50 reports/day
- **Critical**: > 50 reports/day

## Security & Privacy

### Data Anonymization
- No personal identifiers stored
- Location coordinates rounded for privacy
- Optional device fingerprinting for duplicate prevention

### Content Moderation
- All user input moderated using Groq's llama-guard
- Inappropriate content flagged or rejected
- Medical accuracy validation

### Rate Limiting
- 100 requests per 15 minutes per IP
- Additional limits on sensitive endpoints

## Development

### Scripts
```bash
npm start      # Production server
npm run dev    # Development with nodemon
npm test       # Run tests
```

### Environment Variables
- `MONGODB_URI`: MongoDB connection string
- `GROQ_API_KEY`: Groq API key for AI features
- `JWT_SECRET`: Secret for session management
- `CLIENT_URL`: Frontend URL for CORS
- `PORT`: Server port (default: 5000)

## Deployment

### Production Checklist
- [ ] Set NODE_ENV=production
- [ ] Configure production MongoDB
- [ ] Set up proper CORS origins
- [ ] Enable HTTPS
- [ ] Configure rate limiting
- [ ] Set up monitoring/logging
- [ ] Configure backup strategy

### Docker Support
```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
EXPOSE 5000
CMD ["npm", "start"]
```

## Contributing

1. Follow existing code style
2. Add tests for new features
3. Update documentation
4. Ensure all endpoints are properly validated
5. Test real-time features thoroughly

## License

MIT License - see LICENSE file for details.
