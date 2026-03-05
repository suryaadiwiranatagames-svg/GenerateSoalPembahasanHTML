const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT_DIR = process.cwd();
const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const PORT = Number(process.env.PORT || 5500);
const MAX_BODY_SIZE = 25 * 1024 * 1024;

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;

  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const idx = trimmed.indexOf('=');
    if (idx <= 0) continue;

    const key = trimmed.slice(0, idx).trim();
    let value = trimmed.slice(idx + 1).trim();

    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }

    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

function loadEnv() {
  loadEnvFile(path.join(ROOT_DIR, '.env.local'));
  loadEnvFile(path.join(ROOT_DIR, '.env'));
}

function sendJson(res, statusCode, data) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

function getContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();

  if (ext === '.html') return 'text/html; charset=utf-8';
  if (ext === '.js') return 'application/javascript; charset=utf-8';
  if (ext === '.css') return 'text/css; charset=utf-8';
  if (ext === '.json') return 'application/json; charset=utf-8';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.ico') return 'image/x-icon';

  return 'application/octet-stream';
}

function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';

    req.on('data', (chunk) => {
      raw += chunk;
      if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_SIZE) {
        reject(new Error('Payload too large.'));
        req.destroy();
      }
    });

    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        resolve(parsed);
      } catch {
        reject(new Error('Invalid JSON body.'));
      }
    });

    req.on('error', (err) => reject(err));
  });
}

async function handleGenerate(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return sendJson(res, 500, {
      error: 'BACKEND_NOT_CONFIGURED: GEMINI_API_KEY is missing on server env.'
    });
  }

  let body;
  try {
    body = await parseJsonBody(req);
  } catch (error) {
    return sendJson(res, 400, { error: error.message || 'Invalid request body.' });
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
}

function serveStatic(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.end('Method Not Allowed');
    return;
  }

  const urlPath = req.url.split('?')[0];
  let targetPath = urlPath === '/' ? '/index.html' : urlPath;

  targetPath = path.normalize(targetPath).replace(/^\.{2}(\/|\\|$)/, '');
  const filePath = path.join(ROOT_DIR, targetPath);

  if (!filePath.startsWith(ROOT_DIR)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.statusCode = 404;
      res.end('Not Found');
      return;
    }

    res.setHeader('Content-Type', getContentType(filePath));
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      res.statusCode = 500;
      res.end('Internal Server Error');
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    stream.pipe(res);
  });
}

loadEnv();

const server = http.createServer(async (req, res) => {
  if (req.url.startsWith('/api/health')) {
    return sendJson(res, 200, { ok: true });
  }

  if (req.url.startsWith('/api/generate')) {
    return handleGenerate(req, res);
  }

  return serveStatic(req, res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Server ready at http://127.0.0.1:${PORT}`);
});
