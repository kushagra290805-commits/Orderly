const { extractFromEmail, extractEmailRaw, extractFromScreenshot, extractScreenshotsRaw } = require('./extract');
const { cleanEmailText } = require('./clean');
const { emailToParts } = require('./parse');
const { normalizeExtraction } = require('./normalize');
const { validateExtraction, nullCount } = require('./validate');
const { recordNeedsReview } = require('./review');
const { STATUSES, MODEL, SYSTEM_PROMPT, SCHEMA_FIELDS, SCHEMA_OBJECT, SCHEMA_DESCRIPTION, MAX_IMAGES_PER_REQUEST } = require('./constants');

module.exports = {
  extractFromEmail,
  extractEmailRaw,
  extractFromScreenshot,
  extractScreenshotsRaw,
  cleanEmailText,
  emailToParts,
  normalizeExtraction,
  validateExtraction,
  nullCount,
  recordNeedsReview,
  STATUSES,
  MODEL,
  SYSTEM_PROMPT,
  SCHEMA_FIELDS,
  SCHEMA_OBJECT,
  SCHEMA_DESCRIPTION,
  MAX_IMAGES_PER_REQUEST,
};
