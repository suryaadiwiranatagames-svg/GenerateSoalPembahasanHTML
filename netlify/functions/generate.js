const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

function response(statusCode, body) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
}

function parseBody(rawBody) {
  if (!rawBody) return {};
  try {
    return JSON.parse(rawBody);
  } catch {
    return null;
  }
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return response(405, { error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return response(500, {
      error: 'BACKEND_NOT_CONFIGURED: GEMINI_API_KEY is missing on server env.'
    });
  }

  const body = parseBody(event.body);
  if (!body) {
    return response(400, { error: 'Invalid JSON body.' });
  }

  const model = String(body.model || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const systemInstruction = String(body.systemInstruction || '').trim();
  const parts = Array.isArray(body.parts) ? body.parts : [];

  if (!systemInstruction) {
    return response(400, { error: 'Missing systemInstruction.' });
  }

  if (parts.length === 0) {
    return response(400, { error: 'Missing user input parts.' });
  }

  const payload = {
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents: [{ role: 'user', parts }]
  };

  const url = `${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const geminiResponse = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const result = await geminiResponse.json().catch(() => ({}));

    if (!geminiResponse.ok) {
      const message = result.error?.message || `API Error ${geminiResponse.status}`;
      return response(geminiResponse.status, { error: message });
    }

    const text = result.candidates?.[0]?.content?.parts
      ?.map((part) => part.text || '')
      .join('\n')
      .trim();

    if (!text) {
      if (result.promptFeedback?.blockReason) {
        return response(400, {
          error: `Blocked by Gemini safety system: ${result.promptFeedback.blockReason}`
        });
      }
      return response(502, { error: 'Gemini returned an empty response.' });
    }

    return response(200, { text });
  } catch (error) {
    return response(500, {
      error: `Failed to connect to Gemini API: ${error.message}`
    });
  }
};
