const { SCHEMA_FIELDS } = require('./constants');

function nullCount(extraction) {
  return SCHEMA_FIELDS.filter((f) => extraction[f] == null).length;
}

// Validation gate before any upsert:
//   - order_id missing -> reject (cannot merge without it)
//   - >half of fields null -> review (log to needs_review, don't auto-insert)
//   - otherwise -> upsert
function validateExtraction(extraction) {
  const nulls = nullCount(extraction);
  const total = SCHEMA_FIELDS.length;

  if (!extraction.order_id) {
    return { action: 'reject', reason: 'missing order_id', nullCount: nulls };
  }
  if (nulls > total / 2) {
    return { action: 'review', reason: 'low confidence: more than half of fields are null', nullCount: nulls };
  }
  return { action: 'upsert', reason: null, nullCount: nulls };
}

module.exports = { validateExtraction, nullCount };
