const { processSymptomQuery, generateHealthAdvice, moderateContent } = require('./groqService');

// Chatbot conversation flow states
const CONVERSATION_STATES = {
  GREETING: 'greeting',
  ASKING_SYMPTOMS: 'asking_symptoms',
  GATHERING_DETAILS: 'gathering_details',
  ASSESSING_SEVERITY: 'assessing_severity',
  PROVIDING_ADVICE: 'providing_advice',
  CONFIRMING_REPORT: 'confirming_report',
  COMPLETED: 'completed'
};

// Symptom categories for better organization
const SYMPTOM_CATEGORIES = {
  respiratory: ['cough', 'shortness_of_breath', 'sore_throat', 'runny_nose', 'congestion', 'sneezing'],
  gastrointestinal: ['nausea', 'vomiting', 'diarrhea', 'abdominal_pain'],
  general: ['fever', 'fatigue', 'headache', 'muscle_pain', 'chills', 'sweating'],
  skin: ['rash', 'itchy_eyes'],
  sensory: ['loss_of_taste', 'loss_of_smell'],
  other: ['dizziness', 'chest_pain', 'joint_pain', 'other']
};

async function processChatbotMessage(message, session) {
  try {
    const context = session.context || {};
    const currentState = context.currentState || CONVERSATION_STATES.GREETING;

    // Process the message with Groq to extract symptoms and intent
    const queryAnalysis = await processSymptomQuery(message.toLowerCase());

    let response = {
      type: 'text',
      template: 'default',
      variables: {},
      actions: [],
      updatedContext: {}
    };

    switch (currentState) {
      case CONVERSATION_STATES.GREETING:
        response = await handleGreeting(message, queryAnalysis);
        break;

      case CONVERSATION_STATES.ASKING_SYMPTOMS:
        response = await handleSymptomCollection(message, queryAnalysis, context);
        break;

      case CONVERSATION_STATES.GATHERING_DETAILS:
        response = await handleSymptomDetails(message, queryAnalysis, context);
        break;

      case CONVERSATION_STATES.ASSESSING_SEVERITY:
        response = await handleSeverityAssessment(message, queryAnalysis, context);
        break;

      case CONVERSATION_STATES.PROVIDING_ADVICE:
        response = await handleAdviceRequest(message, queryAnalysis, context);
        break;

      case CONVERSATION_STATES.CONFIRMING_REPORT:
        response = await handleReportConfirmation(message, queryAnalysis, context);
        break;

      default:
        response = await handleGeneralQuery(message, queryAnalysis, context);
    }

    return response;

  } catch (error) {
    console.error('Error processing chatbot message:', error);
    return {
      type: 'text',
      content: 'I apologize, but I encountered an error. Please try again or contact support if the issue persists.',
      template: 'error',
      actions: [],
      updatedContext: {}
    };
  }
}

async function handleGreeting(message, queryAnalysis) {
  const hasSymptoms = queryAnalysis.symptoms.length > 0;

  if (hasSymptoms) {
    // User mentioned symptoms immediately
    return {
      type: 'text',
      content: `I understand you're experiencing some symptoms. Let me help you report them accurately. I detected: ${queryAnalysis.symptoms.map(s => s.name).join(', ')}.

Can you tell me more about the severity of these symptoms? (mild, moderate, or severe)`,
      template: 'symptom_detection',
      variables: { detectedSymptoms: queryAnalysis.symptoms },
      actions: [
        {
          type: 'quick_reply',
          text: 'Select severity',
          options: ['Mild', 'Moderate', 'Severe']
        }
      ],
      updatedContext: {
        currentState: CONVERSATION_STATES.ASSESSING_SEVERITY,
        detectedSymptoms: queryAnalysis.symptoms
      }
    };
  } else {
    // Standard greeting
    return {
      type: 'text',
      content: `Hello! I'm here to help you anonymously report your symptoms and stay informed about health trends in your area.

What symptoms are you experiencing today? You can describe them in your own words, and I'll help organize the information.`,
      template: 'greeting',
      actions: [
        {
          type: 'quick_reply',
          text: 'Common symptoms',
          options: ['Fever & Cough', 'Headache & Fatigue', 'Digestive Issues', 'Skin Problems', 'Other']
        }
      ],
      updatedContext: {
        currentState: CONVERSATION_STATES.ASKING_SYMPTOMS
      }
    };
  }
}

async function handleSymptomCollection(message, queryAnalysis, context) {
  const symptoms = queryAnalysis.symptoms;

  if (symptoms.length > 0) {
    return {
      type: 'text',
      content: `Thank you for sharing that. I understand you're experiencing: ${symptoms.map(s => s.name).join(', ')}.

To provide better assistance, could you tell me:
1. How severe are these symptoms? (mild, moderate, or severe)
2. When did they start?
3. Any other details you'd like to add?`,
      template: 'symptom_confirmation',
      variables: { symptoms },
      actions: [
        {
          type: 'quick_reply',
          text: 'Severity level',
          options: ['Mild', 'Moderate', 'Severe']
        }
      ],
      updatedContext: {
        currentState: CONVERSATION_STATES.GATHERING_DETAILS,
        symptoms
      }
    };
  } else {
    // Try to identify symptoms from the message
    return {
      type: 'text',
      content: `I want to make sure I understand correctly. Could you please list the specific symptoms you're experiencing? For example: fever, cough, headache, etc.

You can also select from common categories:`,
      template: 'clarify_symptoms',
      actions: [
        {
          type: 'quick_reply',
          text: 'Common symptoms',
          options: ['Fever', 'Cough', 'Headache', 'Fatigue', 'Nausea', 'Rash', 'Other']
        }
      ],
      updatedContext: {
        currentState: CONVERSATION_STATES.ASKING_SYMPTOMS
      }
    };
  }
}

async function handleSymptomDetails(message, queryAnalysis, context) {
  const symptoms = context.symptoms || [];

  // Extract severity from message
  const severityMatch = message.toLowerCase().match(/(mild|moderate|severe)/);
  const severity = severityMatch ? severityMatch[1] : 'moderate';

  // Update symptoms with severity
  const updatedSymptoms = symptoms.map(symptom => ({
    ...symptom,
    severity
  }));

  return {
    type: 'text',
    content: `Thank you for that information. Based on what you've shared, I can help you:

1. **Report your symptoms anonymously** to help track health trends in your area
2. **Get general wellness advice** (remember, I'm not a substitute for professional medical care)
3. **Receive alerts** about health concerns in your location

Would you like me to help you submit this symptom report, or would you prefer some general wellness suggestions first?`,
    template: 'options',
    variables: { symptoms: updatedSymptoms, severity },
    actions: [
      {
        type: 'quick_reply',
        text: 'What would you like to do?',
        options: ['Submit Report', 'Get Advice', 'Both']
      }
    ],
    updatedContext: {
      currentState: CONVERSATION_STATES.CONFIRMING_REPORT,
      symptoms: updatedSymptoms,
      severity
    }
  };
}

async function handleSeverityAssessment(message, queryAnalysis, context) {
  // This handles the case where symptoms were detected in greeting
  const detectedSymptoms = context.detectedSymptoms || [];
  const severity = message.toLowerCase().includes('severe') ? 'severe' :
                   message.toLowerCase().includes('mild') ? 'mild' : 'moderate';

  const symptoms = detectedSymptoms.map(symptom => ({
    ...symptom,
    severity
  }));

  return {
    type: 'text',
    content: `Thank you for specifying the severity. Now I have a clearer picture of your symptoms.

I can help you submit this information anonymously to contribute to community health monitoring, or provide some general wellness tips. What would you prefer?`,
    template: 'severity_confirmed',
    variables: { symptoms, severity },
    actions: [
      {
        type: 'quick_reply',
        text: 'Choose action',
        options: ['Submit Anonymous Report', 'Get Wellness Tips', 'Both']
      }
    ],
    updatedContext: {
      currentState: CONVERSATION_STATES.CONFIRMING_REPORT,
      symptoms,
      severity
    }
  };
}

async function handleAdviceRequest(message, queryAnalysis, context) {
  const symptoms = context.symptoms || [];
  const severity = context.severity || 'moderate';

  const advice = await generateHealthAdvice(symptoms, severity);

  return {
    type: 'text',
    content: advice,
    template: 'advice',
    variables: { symptoms, severity },
    actions: [
      {
        type: 'quick_reply',
        text: 'Next steps',
        options: ['Submit Report', 'Ask Another Question', 'End Chat']
      }
    ],
    updatedContext: {
      currentState: context.symptoms ? CONVERSATION_STATES.CONFIRMING_REPORT : CONVERSATION_STATES.GREETING,
      adviceProvided: true
    }
  };
}

async function handleReportConfirmation(message, queryAnalysis, context) {
  const wantsToReport = message.toLowerCase().includes('submit') ||
                       message.toLowerCase().includes('report') ||
                       message.toLowerCase().includes('yes');

  if (wantsToReport) {
    return {
      type: 'text',
      content: `Great! To submit your anonymous symptom report, I'll need to know your general location (city/area) for regional tracking. This helps identify health trends while keeping your identity completely private.

What's your current city or general area? (You can be as specific or general as you feel comfortable)`,
      template: 'location_request',
      actions: [],
      updatedContext: {
        currentState: CONVERSATION_STATES.COMPLETED,
        readyToReport: true
      }
    };
  } else {
    return {
      type: 'text',
      content: `No problem! Remember, if you change your mind and want to contribute to community health monitoring, you can always come back and submit your symptoms anonymously.

Is there anything else I can help you with today?`,
      template: 'report_declined',
      actions: [
        {
          type: 'quick_reply',
          text: 'Anything else?',
          options: ['Ask a Question', 'Get More Advice', 'End Chat']
        }
      ],
      updatedContext: {
        currentState: CONVERSATION_STATES.GREETING
      }
    };
  }
}

async function handleGeneralQuery(message, queryAnalysis, context) {
  // Handle general questions or fallback
  const lowerMessage = message.toLowerCase();

  if (lowerMessage.includes('help') || lowerMessage.includes('what can you do')) {
    return {
      type: 'text',
      content: `I'm here to help you with:

• **Anonymous Symptom Reporting**: Share your symptoms to help track health trends
• **General Wellness Advice**: Get tips for common symptoms (not medical diagnosis)
• **Health Alerts**: Stay informed about health concerns in your area
• **Symptom Tracking**: Monitor patterns in your community

What would you like to know more about?`,
      template: 'help',
      actions: [
        {
          type: 'quick_reply',
          text: 'Choose topic',
          options: ['Report Symptoms', 'Get Advice', 'Health Alerts']
        }
      ],
      updatedContext: {
        currentState: CONVERSATION_STATES.GREETING
      }
    };
  }

  return {
    type: 'text',
    content: `I'm here to help with symptom reporting and general wellness information. For specific medical advice or diagnosis, please consult a healthcare professional.

Would you like to report symptoms, get general wellness tips, or ask something else?`,
    template: 'fallback',
    actions: [
      {
        type: 'quick_reply',
        text: 'What can I help with?',
        options: ['Report Symptoms', 'Get Advice', 'Health Information']
      }
    ],
    updatedContext: {
      currentState: CONVERSATION_STATES.GREETING
    }
  };
}

async function generateSymptomReport(session, location) {
  try {
    const context = session.context || {};
    const symptoms = context.symptoms || [];
    const severity = context.severity || 'moderate';

    if (symptoms.length === 0) {
      return null;
    }

    // Convert chatbot symptoms to database format
    const formattedSymptoms = symptoms.map(symptom => ({
      name: symptom.name,
      severity: symptom.severity || severity,
      duration: symptom.duration,
      notes: symptom.context || ''
    }));

    return {
      userId: session.userId,
      location: {
        type: 'Point',
        coordinates: [location.longitude, location.latitude],
        region: location.region || {},
        accuracy: location.accuracy || 'medium'
      },
      symptoms: formattedSymptoms,
      symptomStartDate: context.symptomStartDate,
      moderationStatus: 'approved'
    };

  } catch (error) {
    console.error('Error generating symptom report from chatbot:', error);
    return null;
  }
}

module.exports = {
  processChatbotMessage,
  generateSymptomReport,
  CONVERSATION_STATES,
  SYMPTOM_CATEGORIES
};
