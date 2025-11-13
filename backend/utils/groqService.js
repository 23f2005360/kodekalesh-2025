const Groq = require('groq-sdk');

const groq = new Groq({
	apiKey: process.env.GROQ_API_KEY,
});

// Dynamic text model selection with caching
let CACHED_TEXT_MODEL = null;
async function getTextModel() {
	if (process.env.GROQ_TEXT_MODEL) {
		return process.env.GROQ_TEXT_MODEL;
	}
	if (CACHED_TEXT_MODEL) return CACHED_TEXT_MODEL;
	try {
		const list = await groq.models.list();
		const models = list?.data?.map(m => m.id) || [];
		// Prefer newer llama-3.x non-guard models
		const preferred = models.find(id => /llama[-_.]?3(\.\d+)?/i.test(id) && !/guard/i.test(id));
		CACHED_TEXT_MODEL = preferred || models.find(id => /mixtral/i.test(id)) || 'mixtral-8x7b-32768';
		return CACHED_TEXT_MODEL;
	} catch (e) {
		// Fallback if listing not permitted
		CACHED_TEXT_MODEL = 'mixtral-8x7b-32768';
		return CACHED_TEXT_MODEL;
	}
}

// Content moderation using Groq's llama-guard
async function moderateContent(content) {
	try {
		if (!content || content.trim().length === 0) {
			return { isSafe: true, reason: '' };
		}

		const prompt = `You are a content moderator. Analyze the following text for inappropriate, harmful, or unsafe content related to health reporting. Consider if the content:

1. Contains hate speech or discrimination
2. Includes threats or violence
3. Has spam or irrelevant content
4. Contains personal identifiable information (PII)
5. Is medically inaccurate or dangerous advice
6. Attempts to manipulate or spread misinformation

Text to analyze: "${content}"

Respond with only "SAFE" if the content is appropriate, or "UNSAFE: [brief reason]" if it violates any guidelines.`;

		const response = await groq.chat.completions.create({
			messages: [{ role: 'user', content: prompt }],
			model: 'meta-llama/llama-guard-4-12b',
			temperature: 0.1,
			max_tokens: 50
		});

		const resultRaw = response.choices[0]?.message?.content?.trim() || '';
		const result = resultRaw.toUpperCase();

		if (result.startsWith('SAFE')) {
			return { isSafe: true, reason: '' };
		} else if (result.startsWith('UNSAFE')) {
			const reason = resultRaw.replace(/^UNSAFE:?/i, '').trim();
			return { isSafe: false, reason: reason || 'Content flagged by moderation system' };
		} else {
			// Default to safe if unclear
			console.warn('Unclear moderation response:', resultRaw);
			return { isSafe: true, reason: '' };
		}

	} catch (error) {
		console.error('Error in content moderation:', error);
		// Default to safe on error to avoid blocking legitimate reports
		return { isSafe: true, reason: '' };
	}
}

// Enhanced content analysis for symptom reports
async function analyzeSymptomReport(symptoms, notes = '') {
	try {
		const symptomText = symptoms.map(s => `${s.name} (${s.severity})`).join(', ');
		const fullText = `${symptomText}${notes ? '. Notes: ' + notes : ''}`;

		const prompt = `Analyze this health symptom report for validity and severity. Consider:

1. Medical accuracy of reported symptoms
2. Overall severity assessment
3. Whether this might indicate a serious condition requiring immediate attention
4. Any red flags that suggest urgent medical care

Symptoms: ${fullText}

Provide a JSON response with:
{
	"isValid": boolean,
	"severity": "low|medium|high|critical",
	"redFlags": ["flag1", "flag2"],
	"recommendations": ["rec1", "rec2"],
	"confidence": number (0-1)
}`;

		const model = await getTextModel();
		const response = await groq.chat.completions.create({
			messages: [{ role: 'user', content: prompt }],
			model,
			temperature: 0.2,
			max_tokens: 300,
			response_format: { type: "json_object" }
		});

		const result = JSON.parse(response.choices[0]?.message?.content || '{}');

		return {
			isValid: result.isValid !== false,
			severity: result.severity || 'medium',
			redFlags: result.redFlags || [],
			recommendations: result.recommendations || [],
			confidence: result.confidence || 0.5
		};

	} catch (error) {
		console.error('Error analyzing symptom report:', error);
		return {
			isValid: true,
			severity: 'medium',
			redFlags: [],
			recommendations: ['Please consult a healthcare professional for proper diagnosis'],
			confidence: 0.3
		};
	}
}

// Generate health advice based on symptoms (with disclaimers)
async function generateHealthAdvice(symptoms, severity) {
	try {
		const symptomText = symptoms.map(s => `${s.name} (${s.severity})`).join(', ');

		const prompt = `As an AI health assistant, provide general wellness advice for these symptoms. IMPORTANT: Always include strong disclaimers about not being a substitute for professional medical advice.

Symptoms: ${symptomText}
Overall severity: ${severity}

Provide helpful, general wellness tips with these guidelines:
1. Always start with disclaimer about seeking professional medical help
2. Focus on general wellness and self-care
3. Never diagnose conditions
4. Suggest when to seek medical attention
5. Keep response concise and supportive

Response format: Start with disclaimer, then provide 3-5 general tips.`;

		const model = await getTextModel();
		const response = await groq.chat.completions.create({
			messages: [{ role: 'user', content: prompt }],
			model,
			temperature: 0.3,
			max_tokens: 400
		});

		return response.choices[0]?.message?.content?.trim() || 'Please consult a healthcare professional for personalized advice.';

	} catch (error) {
		console.error('Error generating health advice:', error);
		return 'Please consult a healthcare professional for personalized medical advice. I am not a substitute for qualified medical care.';
	}
}

// Process natural language symptom queries
async function processSymptomQuery(query) {
	try {
		const prompt = `Extract symptom information from this health-related query. Return structured data about mentioned symptoms.

Query: "${query}"

Extract and categorize any symptoms mentioned. For each symptom, determine:
- Name (standardized)
- Severity (mild/moderate/severe)
- Duration if mentioned
- Any additional context

Return as JSON:
{
	"symptoms": [
		{
			"name": "standardized_name",
			"severity": "mild|moderate|severe",
			"duration": "hours/days",
			"context": "additional details"
		}
	],
	"intent": "report_symptoms|ask_advice|other",
	"urgency": "low|medium|high"
}`;

		const model = await getTextModel();
		const response = await groq.chat.completions.create({
			messages: [{ role: 'user', content: prompt }],
			model,
			temperature: 0.1,
			max_tokens: 300,
			response_format: { type: "json_object" }
		});

		const result = JSON.parse(response.choices[0]?.message?.content || '{}');

		return {
			symptoms: result.symptoms || [],
			intent: result.intent || 'other',
			urgency: result.urgency || 'low'
		};

	} catch (error) {
		console.error('Error processing symptom query:', error);
		return {
			symptoms: [],
			intent: 'other',
			urgency: 'low'
		};
	}
}

module.exports = {
	moderateContent,
	analyzeSymptomReport,
	generateHealthAdvice,
	processSymptomQuery
};
