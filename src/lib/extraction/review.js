const prisma = require('../db');

// Persist a low-confidence extraction for manual review (instead of auto-inserting).
async function recordNeedsReview({ userId, source, sourceRef, rawExtract, reason }) {
  return prisma.needsReview.create({
    data: {
      userId: userId || null,
      source,
      sourceRef: sourceRef || null,
      rawExtract: rawExtract || null,
      reason,
    },
  });
}

module.exports = { recordNeedsReview };
