const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const http = require('http');
const socketIo = require('socket.io');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: process.env.CLIENT_URL || "http://localhost:3000",
    methods: ["GET", "POST"],
    credentials: true
  },
  // React Native compatible settings
  transports: ['polling', 'websocket'],
  allowEIO3: true,
  pingTimeout: 60000,
  pingInterval: 25000,
  upgradeTimeout: 30000,
  allowUpgrades: true,
  cookie: false
});

// Export io immediately to avoid circular dependency
module.exports = { io };

// Configure trusted proxies (if any). Leaving TRUST_PROXY undefined keeps the default (no trust).
const trustProxySetting = process.env.TRUST_PROXY?.trim();
if (trustProxySetting) {
  app.set('trust proxy', trustProxySetting);
  console.log(`[server] trust proxy enabled for: ${trustProxySetting}`);
}

// Middleware
app.use(helmet());
app.use(cors({
  origin: process.env.CLIENT_URL || "http://localhost:3000",
  credentials: true
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100 // limit each IP to 100 requests per windowMs
});
app.use(limiter);

// Database connection
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/diseaseTrack', {
  useNewUrlParser: true,
  useUnifiedTopology: true,
})
.then(() => console.log('MongoDB connected'))
.catch(err => console.error('MongoDB connection error:', err));

// Routes
app.use('/api/symptoms', require('./routes/symptoms'));
app.use('/api/alerts', require('./routes/alerts'));
app.use('/api/chatbot', require('./routes/chatbot'));
app.use('/api/locations', require('./routes/locations'));
app.use('/api/shield-mode', require('./routes/shieldMode'));

// Initialize periodic aggregation
const { initializePeriodicAggregation } = require('./utils/aggregationService');
initializePeriodicAggregation();

// Socket.IO for real-time updates
io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  socket.on('join-region', (regionId) => {
    socket.join(regionId);
    console.log(`User ${socket.id} joined region ${regionId}`);
  });

  socket.on('leave-region', (regionId) => {
    socket.leave(regionId);
    console.log(`User ${socket.id} left region ${regionId}`);
  });

  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
  });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Something went wrong!' });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
