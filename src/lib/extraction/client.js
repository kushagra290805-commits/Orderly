const Groq = require('groq-sdk');
const { MODEL } = require('./constants');

let _client = null;

function getClient() {
  if (!_client) {
    if (!process.env.GROQ_API_KEY) {
      throw new Error('GROQ_API_KEY is not set');
    }
    _client = new Groq({ apiKey: process.env.GROQ_API_KEY });
  }
  return _client;
}

// Best-effort JSON extraction. json_object mode should return clean JSON, but
// this tolerates code fences or stray text around the object/array.
function parseJsonContent(content) {
  if (!content) return null;
  const trimmed = String(content).trim();
  const fenced = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');

  try {
    return JSON.parse(fenced);
  } catch {
    const startObj = fenced.indexOf('{');
    const startArr = fenced.indexOf('[');
    let start = -1;
    let endChar = null;
    if (startObj !== -1 && (startArr === -1 || startObj < startArr)) {
      start = startObj;
      endChar = '}';
    } else if (startArr !== -1) {
      start = startArr;
      endChar = ']';
    }
    if (start !== -1) {
      const end = fenced.lastIndexOf(endChar);
      if (end > start) {
        try {
          return JSON.parse(fenced.slice(start, end + 1));
        } catch {
          /* ignore */
        }
      }
    }
    return null;
  }
}

async function callJson(messages, { temperature = 0 } = {}) {
  const client = getClient();
  const completion = await client.chat.completions.create({
    model: MODEL,
    messages,
    temperature,
    // qwen/qwen3.6-27b is a reasoning model; disabling thinking keeps the
    // output as a bare JSON object so json_object mode never fails validation.
    reasoning_effort: 'none',
    response_format: { type: 'json_object' },
  });
  const content = completion.choices?.[0]?.message?.content;
  return parseJsonContent(content);
}

module.exports = { getClient, callJson, parseJsonContent };
