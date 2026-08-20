const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { loadEnvConfig } = require('@next/env');
const { extractEmailRaw } = require('../src/lib/extraction/extract');
const { validateExtraction, nullCount } = require('../src/lib/extraction/validate');
const { STATUSES } = require('../src/lib/extraction/constants');

loadEnvConfig(process.cwd(), { silent: true });

const ROOT = process.cwd();
const hasKey = Boolean(process.env.GROQ_API_KEY);

// Each file is a different lifecycle email for the same product.
const SAMPLES = [
  { file: 'sample_item_ordered.txt', expectStatus: 'Ordered', expectOrderId: true },
  { file: 'sample_item_shipped.txt', expectStatus: 'Shipped', expectOrderId: true },
  // A "regarding your recent order" feedback request carries no explicit order id,
  // so the extractor should return null for it (never guess).
  { file: 'sample_item_feedback.txt', expectStatus: null, expectOrderId: false },
];

function readSample(file) {
  return fs.readFileSync(path.join(ROOT, file), 'utf8');
}

for (const sample of SAMPLES) {
  test(`extract ${sample.file}`, { skip: !hasKey && 'GROQ_API_KEY not set' }, async () => {
    const raw = readSample(sample.file);
    const { normalized, date } = await extractEmailRaw(raw);

    // eslint-disable-next-line no-console
    console.log(`\n=== ${sample.file} ===`);
    // eslint-disable-next-line no-console
    console.log(JSON.stringify(normalized, null, 2));

    assert.ok(normalized.platform, `platform should be extracted from ${sample.file}`);

    if (sample.expectOrderId) {
      assert.ok(normalized.order_id, `order_id should be extracted from ${sample.file}`);
      assert.ok(
        normalized.status && STATUSES.includes(normalized.status),
        `status should be a known value, got ${normalized.status}`,
      );
      assert.equal(normalized.status, sample.expectStatus);
      assert.ok(normalized.event_date, `event_date should fall back to send date if needed`);

      const verdict = validateExtraction(normalized);
      assert.equal(verdict.action, 'upsert', `expected upsert, got ${verdict.action}: ${verdict.reason}`);
      assert.ok(nullCount(normalized) <= 5, 'extraction should not be mostly null');
    } else {
      assert.equal(normalized.order_id, null, 'feedback email should not fabricate an order_id');
      const verdict = validateExtraction(normalized);
      assert.equal(verdict.action, 'reject', `expected reject for missing order_id, got ${verdict.action}`);
    }

    // The send date should parse to a valid timestamp.
    assert.ok(date instanceof Date && !Number.isNaN(date.getTime()), 'parsed send date should be valid');
  });
}
