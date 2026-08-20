const fs = require('fs');
const path = require('path');
const { callJson } = require('./client');
const { cleanEmailText } = require('./clean');
const { emailToParts } = require('./parse');
const { normalizeExtraction } = require('./normalize');
const { SYSTEM_PROMPT, SCHEMA_OBJECT, SCHEMA_DESCRIPTION, MAX_IMAGES_PER_REQUEST } = require('./constants');

function imageToDataUrl(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const mime =
    ext === '.png' ? 'image/png'
      : ext === '.gif' ? 'image/gif'
        : ext === '.webp' ? 'image/webp'
          : 'image/jpeg';
  const data = fs.readFileSync(filePath);
  return `data:${mime};base64,${data.toString('base64')}`;
}

// The subject line is the most reliable signal for the current event ("Delivered:",
// "Shipped:", etc.). Use it to override the model when it misreads the static
// Ordered/Shipped/Out-for-delivery/Delivered progress bar.
function statusFromSubject(subject) {
  if (!subject) return null;
  const s = subject.toLowerCase();
  if (s.includes('delivered')) return 'Delivered';
  if (s.includes('out for delivery')) return 'Out for Delivery';
  if (s.includes('refund')) return 'Refunded';
  if (s.includes('return')) return 'Return Initiated';
  if (s.includes('cancelled') || s.includes('canceled')) return 'Cancelled';
  if (s.includes('payment failed')) return 'Payment Failed';
  if (s.includes('shipped') || s.includes('dispatched')) return 'Shipped';
  if (s.includes('ordered') || s.includes('placed') || s.includes('confirmation')) return 'Ordered';
  return null;
}

// Returns both the raw LLM response and the normalized extraction, so callers
// can persist the raw payload (order_events.raw_extract / needs_review).
async function extractEmailRaw(emailText) {
  const parts = await emailToParts(emailText);
  const cleanText = cleanEmailText(parts.text || parts.html);

  const subjectLine = parts.subject ? `Email subject: ${parts.subject}` : '';
  const header = parts.date ? `Email sent: ${parts.date.toISOString()}` : '';
  const userContent = [
    subjectLine,
    header,
    'Extract order data from the email text below.',
    '',
    cleanText,
    '',
    SCHEMA_DESCRIPTION,
    '',
    `Return ONLY a JSON object with exactly this shape:\n${SCHEMA_OBJECT}`,
  ]
    .filter(Boolean)
    .join('\n');

  const raw = await callJson([
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: userContent },
  ]);

  const normalized = normalizeExtraction(raw);

  // Prefer the subject's explicit status over the model's guess.
  const subjectStatus = statusFromSubject(parts.subject);
  if (subjectStatus) {
    normalized.status = subjectStatus;
  }

  // The send date is reliable order metadata; use it when the body has none.
  if (!normalized.event_date && parts.date) {
    normalized.event_date = parts.date.toISOString();
  }

  return { raw, normalized, date: parts.date, subject: parts.subject, messageId: parts.messageId };
}

async function extractFromEmail(emailText) {
  const { normalized } = await extractEmailRaw(emailText);
  return normalized;
}

async function extractScreenshotsRaw(imagePaths) {
  const paths = Array.isArray(imagePaths) ? imagePaths : [imagePaths];

  // Split into chunks to respect the per-request image limit.
  const chunks = [];
  for (let i = 0; i < paths.length; i += MAX_IMAGES_PER_REQUEST) {
    chunks.push(paths.slice(i, i + MAX_IMAGES_PER_REQUEST));
  }

  const results = [];
  for (const chunk of chunks) {
    const content = [
      {
        type: 'text',
        text:
          `Extract every order visible in the image(s). Return a JSON object of the form ` +
          `{"orders": [ ... ]} where each element has exactly this shape:\n${SCHEMA_OBJECT}\n` +
          `${SCHEMA_DESCRIPTION}\n` +
          `If no order is visible, return {"orders": []}.`,
      },
      ...chunk.map((p) => ({ type: 'image_url', image_url: { url: imageToDataUrl(p) } })),
    ];

    const raw = await callJson([
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content },
    ]);

    const list = Array.isArray(raw?.orders) ? raw.orders : Array.isArray(raw) ? raw : [];
    for (const item of list) {
      results.push({ raw: item, normalized: normalizeExtraction(item) });
    }
  }

  return results;
}

async function extractFromScreenshot(imagePaths) {
  const results = await extractScreenshotsRaw(imagePaths);
  return results.map((r) => r.normalized);
}

module.exports = {
  extractFromEmail,
  extractEmailRaw,
  extractFromScreenshot,
  extractScreenshotsRaw,
};
