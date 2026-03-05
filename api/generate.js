const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

function sendJson(res, statusCode, data) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

function parseBody(body) {
  if (!body) return {};
  if (typeof body === 'string') {
    try {
      return JSON.parse(body);
    } catch {
      return null;
    }
  }
  return body;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return sendJson(res, 500, {
      error: 'BACKEND_NOT_CONFIGURED: GEMINI_API_KEY is missing on server env.'
    });
  }

  const body = parseBody(req.body);
  if (!body) {
    return sendJson(res, 400, { error: 'Invalid JSON body.' });
  }

  const model = String(body.model || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const systemInstruction = String(body.systemInstruction || '').trim();
  const parts = Array.isArray(body.parts) ? body.parts : [];

  if (!systemInstruction) {
    return sendJson(res, 400, { error: 'Missing systemInstruction.' });
  }

  if (parts.length === 0) {
    return sendJson(res, 400, { error: 'Missing user input parts.' });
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
      return sendJson(res, geminiResponse.status, { error: message });
    }

    const text = result.candidates?.[0]?.content?.parts
      ?.map((part) => part.text || '')
      .join('\n')
      .trim();

    if (!text) {
      if (result.promptFeedback?.blockReason) {
        return sendJson(res, 400, {
          error: `Blocked by Gemini safety system: ${result.promptFeedback.blockReason}`
        });
      }
      return sendJson(res, 502, { error: 'Gemini returned an empty response.' });
    }

    return sendJson(res, 200, { text });
  } catch (error) {
    return sendJson(res, 500, {
      error: `Failed to connect to Gemini API: ${error.message}`
    });
  }
};
