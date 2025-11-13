const express = require('express');
const { body, validationResult } = require('express-validator');
const { ChatbotSession, ChatbotMessage } = require('../models/Chatbot');
const User = require('../models/User');
const Symptom = require('../models/Symptom');
const { processChatbotMessage, generateSymptomReport } = require('../utils/chatbotService');
const { moderateContent } = require('../utils/groqService');

const router = express.Router();

// Validation middleware
const validateMessage = [
  body('message').trim().isLength({ min: 1, max: 500 }).withMessage('Message must be 1-500 characters'),
  body('sessionId').optional().isUUID().withMessage('Invalid session ID')
];

// POST /api/chatbot/message - Send message to chatbot
router.post('/message', validateMessage, async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { message, sessionId, anonymousId, context } = req.body;

    // Get or create user
    let user = await User.findOne({ anonymousId });
    if (!user) {
      user = new User({ anonymousId });
      await user.save();
    }

    // Get or create session
    let session;
    if (sessionId) {
      session = await ChatbotSession.findOne({ sessionId, userId: user._id });
    }

    if (!session) {
      session = new ChatbotSession({
        userId: user._id,
        context: context || {}
      });
      await session.save();
    }

    // Moderate user message
    const moderationResult = await moderateContent(message);
    if (!moderationResult.isSafe) {
      // Save moderated message
      await new ChatbotMessage({
        sessionId: session.sessionId,
        type: 'user',
        content: { text: message },
        moderationStatus: 'flagged',
        moderationReason: moderationResult.reason
      }).save();

      return res.json({
        sessionId: session.sessionId,
        response: {
          type: 'text',
          content: 'I apologize, but I cannot respond to that message as it may contain inappropriate content. Please rephrase your question.',
          actions: []
        }
      });
    }

    // Save user message
    await new ChatbotMessage({
      sessionId: session.sessionId,
      type: 'user',
      content: { text: message },
      moderationStatus: 'approved'
    }).save();

    // Process message with chatbot service
    const chatbotResponse = await processChatbotMessage(message, session);

    // Save bot response
    await new ChatbotMessage({
      sessionId: session.sessionId,
      type: 'bot',
      content: { text: chatbotResponse.text },
      response: {
        template: chatbotResponse.template,
        variables: chatbotResponse.variables,
        actions: chatbotResponse.actions
      }
    }).save();

    // Update session context
    if (chatbotResponse.updatedContext) {
      session.context = { ...session.context, ...chatbotResponse.updatedContext };
      await session.save();
    }

    res.json({
      sessionId: session.sessionId,
      response: chatbotResponse
    });

  } catch (error) {
    console.error('Error processing chatbot message:', error);
    res.status(500).json({ error: 'Failed to process message' });
  }
});

// POST /api/chatbot/report - Generate symptom report from chatbot conversation
router.post('/report', async (req, res) => {
  try {
    const { sessionId, anonymousId, location } = req.body;

    if (!sessionId || !anonymousId || !location) {
      return res.status(400).json({ error: 'Session ID, anonymous ID, and location are required' });
    }

    const user = await User.findOne({ anonymousId });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const session = await ChatbotSession.findOne({ sessionId, userId: user._id });
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    // Generate symptom report from conversation
    const symptomReport = await generateSymptomReport(session, location);

    if (!symptomReport) {
      return res.status(400).json({ error: 'Could not generate symptom report from conversation' });
    }

    // Save the symptom report
    const symptom = new Symptom(symptomReport);
    await symptom.save();

    // Mark session as completed
    session.status = 'completed';
    session.completedAt = new Date();
    await session.save();

    res.status(201).json({
      message: 'Symptom report created from chatbot conversation',
      reportId: symptom._id,
      symptoms: symptomReport.symptoms
    });

  } catch (error) {
    console.error('Error creating symptom report from chatbot:', error);
    res.status(500).json({ error: 'Failed to create symptom report' });
  }
});

// GET /api/chatbot/history/:sessionId - Get conversation history
router.get('/history/:sessionId', async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { anonymousId } = req.query;

    if (!anonymousId) {
      return res.status(400).json({ error: 'Anonymous ID is required' });
    }

    const user = await User.findOne({ anonymousId });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Verify session belongs to user
    const session = await ChatbotSession.findOne({ sessionId, userId: user._id });
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    const messages = await ChatbotMessage.find({ sessionId })
      .sort({ timestamp: 1 })
      .select('type content response timestamp moderationStatus');

    res.json({
      sessionId,
      session: {
        status: session.status,
        startedAt: session.startedAt,
        lastActivity: session.lastActivity
      },
      messages: messages.map(msg => ({
        type: msg.type,
        content: msg.content,
        response: msg.response,
        timestamp: msg.timestamp,
        moderated: msg.moderationStatus === 'flagged'
      }))
    });

  } catch (error) {
    console.error('Error fetching chat history:', error);
    res.status(500).json({ error: 'Failed to fetch chat history' });
  }
});

// GET /api/chatbot/sessions/:anonymousId - Get user's chatbot sessions
router.get('/sessions/:anonymousId', async (req, res) => {
  try {
    const { anonymousId } = req.params;
    const { limit = 10 } = req.query;

    const user = await User.findOne({ anonymousId });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const sessions = await ChatbotSession.find({ userId: user._id })
      .sort({ lastActivity: -1 })
      .limit(parseInt(limit))
      .select('sessionId status startedAt lastActivity completedAt context');

    res.json({
      count: sessions.length,
      sessions: sessions.map(session => ({
        sessionId: session.sessionId,
        status: session.status,
        startedAt: session.startedAt,
        lastActivity: session.lastActivity,
        completedAt: session.completedAt,
        context: session.context
      }))
    });

  } catch (error) {
    console.error('Error fetching chatbot sessions:', error);
    res.status(500).json({ error: 'Failed to fetch sessions' });
  }
});

// DELETE /api/chatbot/session/:sessionId - End a chatbot session
router.delete('/session/:sessionId', async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { anonymousId } = req.body;

    if (!anonymousId) {
      return res.status(400).json({ error: 'Anonymous ID is required' });
    }

    const user = await User.findOne({ anonymousId });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const session = await ChatbotSession.findOneAndUpdate(
      { sessionId, userId: user._id },
      {
        status: 'completed',
        completedAt: new Date()
      },
      { new: true }
    );

    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    res.json({ message: 'Session ended successfully' });

  } catch (error) {
    console.error('Error ending chatbot session:', error);
    res.status(500).json({ error: 'Failed to end session' });
  }
});

module.exports = router;
