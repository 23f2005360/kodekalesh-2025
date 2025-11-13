const mongoose = require('mongoose');

const chatbotSessionSchema = new mongoose.Schema({
  // Reference to anonymous user
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  // Session metadata
  sessionId: {
    type: String,
    required: true,
    unique: true,
    default: () => require('uuid').v4()
  },
  // Platform (mobile app, web, etc.)
  platform: {
    type: String,
    enum: ['mobile', 'web', 'api'],
    default: 'mobile'
  },
  // Session status
  status: {
    type: String,
    enum: ['active', 'completed', 'expired'],
    default: 'active'
  },
  // Conversation context (free-form to avoid cast errors)
  context: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  // Session timestamps
  startedAt: {
    type: Date,
    default: Date.now
  },
  lastActivity: {
    type: Date,
    default: Date.now
  },
  completedAt: Date
});

// Message schema for individual messages
const messageSchema = new mongoose.Schema({
  sessionId: {
    type: String,
    required: true,
    index: true
  },
  // Message type
  type: {
    type: String,
    enum: ['user', 'bot', 'system'],
    required: true
  },
  // Message content
  content: {
    text: String,
    attachments: [{
      type: {
        type: String,
        enum: ['image', 'audio', 'location']
      },
      url: String,
      metadata: mongoose.Schema.Types.Mixed
    }]
  },
  // Intent recognition
  intent: {
    name: String,
    confidence: Number,
    entities: [{
      name: String,
      value: String,
      confidence: Number
    }]
  },
  // Response metadata (for bot messages)
  response: {
    template: String,
    variables: mongoose.Schema.Types.Mixed,
    actions: [mongoose.Schema.Types.Mixed]
  },
  // Moderation (using Groq)
  moderationStatus: {
    type: String,
    enum: ['pending', 'approved', 'flagged'],
    default: 'approved'
  },
  moderationReason: String,
  // Timestamp
  timestamp: {
    type: Date,
    default: Date.now,
    index: true
  }
});

// Indexes
chatbotSessionSchema.index({ userId: 1, status: 1 });
chatbotSessionSchema.index({ lastActivity: -1 });
chatbotSessionSchema.index({ startedAt: -1 });

messageSchema.index({ sessionId: 1, timestamp: -1 });
messageSchema.index({ type: 1, timestamp: -1 });

// Pre-save middleware for sessions
chatbotSessionSchema.pre('save', function(next) {
  this.lastActivity = new Date();
  next();
});

// Method to check if session is expired
chatbotSessionSchema.methods.isExpired = function() {
  const maxSessionTime = 24 * 60 * 60 * 1000; // 24 hours
  return Date.now() - this.lastActivity.getTime() > maxSessionTime;
};

// Static method to clean up expired sessions
chatbotSessionSchema.statics.cleanupExpiredSessions = async function() {
  const expiryTime = new Date(Date.now() - 24 * 60 * 60 * 1000);
  return this.updateMany(
    { lastActivity: { $lt: expiryTime }, status: 'active' },
    { status: 'expired' }
  );
};

const ChatbotSession = mongoose.model('ChatbotSession', chatbotSessionSchema);
const ChatbotMessage = mongoose.model('ChatbotMessage', messageSchema);

module.exports = {
  ChatbotSession,
  ChatbotMessage
};
