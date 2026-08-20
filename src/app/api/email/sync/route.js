export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const { NextResponse } = require('next/server');
const prisma = require('@/lib/db');
const { decrypt } = require('@/lib/encryption');
const { extractEmailRaw } = require('@/lib/extraction');
const { ingestExtraction } = require('@/lib/ingest');
const { ImapFlow } = require('imapflow');

const IMAP_HOSTS = {
  gmail: 'imap.gmail.com',
  outlook: 'outlook.office365.com',
  yahoo: 'imap.mail.yahoo.com',
  other: 'imap.gmail.com',
};

const SUBJECT_KEYWORDS = ['order', 'shipped', 'delivered', 'delivery', 'arrived', 'confirmation', 'invoice', 'dispatch', 'placed', 'receipt'];

// UPI / payment / non-e-commerce senders to skip during email sync.
const NON_ECOMMERCE_DOMAINS = ['cred.club'];

// How many emails to run through extraction per request, and how long to keep
// working before handing a cursor back to the client. Both keep a single
// invocation well inside the serverless execution limit.
const BATCH_SIZE = Number(process.env.SYNC_BATCH_SIZE || 20);
const TIME_BUDGET_MS = Number(process.env.SYNC_TIME_BUDGET_MS || 40000);

// Re-scan a short window before lastSyncedAt so messages that landed mid-sync
// are not skipped. Reprocessing is safe because ingest upserts on
// (userId, orderNumber, platform).
const OVERLAP_MS = 24 * 60 * 60 * 1000;
const INITIAL_LOOKBACK_YEARS = 2;

// Ledger outcomes that should NOT block a re-sync. Only "error" qualifies: it
// means extraction threw (usually the LLM or network), so a retry is warranted.
// "reject"/"review" are deterministic verdicts, and "deleted" is a deliberate user
// action — auto-resurrecting those on the next sync would be wrong.
const RETRYABLE_OUTCOMES = ['error'];

function senderDomain(message) {
  const from = message.envelope?.from;
  if (!from || !from.length) return '';
  const address = (from[0].address || '').toLowerCase();
  const at = address.lastIndexOf('@');
  return at >= 0 ? address.slice(at + 1) : address;
}

function syncWindowStart(lastSyncedAt) {
  if (!lastSyncedAt) {
    const since = new Date();
    since.setFullYear(since.getFullYear() - INITIAL_LOOKBACK_YEARS);
    return since;
  }
  return new Date(new Date(lastSyncedAt).getTime() - OVERLAP_MS);
}

// Ask the server to narrow by subject so bodies are never downloaded for
// unrelated mail. Falls back to a date-only search if the provider rejects the
// nested OR query; the in-process keyword check below covers that case.
async function searchCandidateUids(client, since) {
  try {
    const uids = await client.search(
      { since, or: SUBJECT_KEYWORDS.map((kw) => ({ subject: kw })) },
      { uid: true },
    );
    return uids || [];
  } catch (err) {
    console.warn('Subject search unsupported, falling back to date-only:', err.message);
    const uids = await client.search({ since }, { uid: true });
    return uids || [];
  }
}

// Record what the agent did with this email. Writing the ledger must never sink
// a sync run, so failures are logged and swallowed — the worst case is that the
// email gets re-examined on the next pass.
async function recordSyncedEmail({
  userId,
  accountId,
  message,
  messageId,
  outcome,
  reason,
  orderId,
  rawExtract,
  normalized,
}) {
  if (!messageId) return;

  const from = message.envelope?.from?.[0];
  const data = {
    subject: message.envelope?.subject?.slice(0, 500) || null,
    sender: from?.address?.toLowerCase() || null,
    emailDate: message.envelope?.date || null,
    accountId,
    outcome,
    reason: reason ? String(reason).slice(0, 500) : null,
    orderId,
    rawExtract: rawExtract ?? null,
    normalized: normalized ?? null,
  };

  try {
    await prisma.syncedEmail.upsert({
      where: { userId_messageId: { userId, messageId } },
      create: { userId, messageId, ...data },
      update: data,
    });
  } catch (err) {
    console.error('Failed to record synced email:', err.message);
  }
}

export async function POST(request) {
  try {
    const userId = request.headers.get('x-user-id');
    const { accountId, cursor } = await request.json();

    if (!accountId) {
      return NextResponse.json({ error: 'Account ID is required' }, { status: 400 });
    }

    const account = await prisma.emailAccount.findFirst({
      where: { id: accountId, userId },
    });

    if (!account) {
      return NextResponse.json({ error: 'Email account not found' }, { status: 404 });
    }

    const startedAt = Date.now();
    const password = decrypt(account.appPassword).replace(/\s+/g, '');
    const host = IMAP_HOSTS[account.provider] || IMAP_HOSTS.other;

    // A resumed request keeps the original window so the candidate list stays
    // stable across batches.
    const since = syncWindowStart(account.lastSyncedAt);

    let totalFound = 0;
    let reviewed = 0;
    let rejected = 0;
    let skipped = 0;
    let processed = 0;
    let lastUid = typeof cursor === 'number' ? cursor : null;
    let totalMatched = 0;
    let remaining = 0;
    let done = true;
    const newOrders = [];

    const client = new ImapFlow({
      host,
      port: 993,
      secure: true,
      auth: { user: account.email, pass: password },
      logger: false,
    });

    await client.connect();

    try {
      const lock = await client.getMailboxLock('INBOX');

      try {
        const allUids = (await searchCandidateUids(client, since)).sort((a, b) => a - b);
        totalMatched = allUids.length;

        const pending = lastUid === null ? allUids : allUids.filter((uid) => uid > lastUid);
        const batch = pending.slice(0, BATCH_SIZE);
        remaining = pending.length - batch.length;
        done = remaining === 0;

        if (batch.length) {
          let consumed = 0;

          for await (const message of client.fetch(
            batch.join(','),
            { envelope: true, source: true },
            { uid: true },
          )) {
            // Stop cleanly rather than being killed mid-message; the cursor lets
            // the client pick up exactly where this batch stopped. Always consume
            // at least one message so the cursor advances and the client cannot
            // loop forever without making progress.
            if (consumed > 0 && Date.now() - startedAt > TIME_BUDGET_MS) {
              done = false;
              break;
            }
            consumed++;

            const subjectLower = (message.envelope?.subject || '').toLowerCase();
            const hasKeyword = SUBJECT_KEYWORDS.some((kw) => subjectLower.includes(kw));
            const envelopeMessageId = message.envelope?.messageId || null;

            if (!hasKeyword || NON_ECOMMERCE_DOMAINS.includes(senderDomain(message)) || !message.source) {
              skipped++;
              lastUid = message.uid;
              continue;
            }

            // The ledger records every email already looked at, whatever the
            // outcome, so a re-sync never pays for the same LLM extraction twice.
            // Transient failures are the exception — those stay eligible.
            if (envelopeMessageId) {
              const seen = await prisma.syncedEmail.findUnique({
                where: { userId_messageId: { userId, messageId: envelopeMessageId } },
                select: { outcome: true },
              });
              if (seen && !RETRYABLE_OUTCOMES.includes(seen.outcome)) {
                skipped++;
                lastUid = message.uid;
                continue;
              }
            }

            // Per-email isolation: one bad message/LLM response must not abort
            // the whole batch.
            try {
              const { raw, normalized, messageId } = await extractEmailRaw(message.source);
              const result = await ingestExtraction({
                userId,
                source: 'email',
                sourceRef: messageId || envelopeMessageId || null,
                raw,
                normalized,
              });

              if (result.action === 'upsert') {
                totalFound++;
                newOrders.push({
                  orderId: result.orderId,
                  orderNumber: normalized.order_id,
                  platform: normalized.platform,
                  status: result.status,
                });
              } else if (result.action === 'review') {
                reviewed++;
              } else {
                rejected++;
              }

              await recordSyncedEmail({
                userId,
                accountId,
                message,
                // Key on the envelope id so this matches the dedup lookup above;
                // mailparser can normalize the header differently.
                messageId: envelopeMessageId || messageId,
                outcome: result.action,
                reason: result.reason || null,
                orderId: result.orderId || null,
                rawExtract: raw ?? null,
                normalized: normalized ?? null,
              });
            } catch (err) {
              console.error('Skipping email due to extraction/ingest error:', err.message);
              rejected++;
              // Logged as "error", not "reject": a thrown exception is usually
              // transient (LLM/network), so RETRYABLE_OUTCOMES lets the next sync
              // pick it up again instead of blacklisting the email forever.
              await recordSyncedEmail({
                userId,
                accountId,
                message,
                messageId: envelopeMessageId,
                outcome: 'error',
                reason: `extraction error: ${err.message}`,
                orderId: null,
                rawExtract: null,
              });
            }

            processed++;
            lastUid = message.uid;
          }

          // If the server returned nothing for this batch (messages moved or
          // deleted), skip past it so the cursor cannot stall on the same UIDs.
          if (consumed === 0) {
            lastUid = batch[batch.length - 1];
          }

          // Recompute against what actually got consumed, in case the time
          // budget cut the batch short.
          remaining = allUids.filter((uid) => uid > lastUid).length;
          done = remaining === 0;
        }
      } finally {
        lock.release();
      }
    } finally {
      await client.logout();
    }

    // Only advance the watermark once the whole window is consumed, otherwise a
    // partial run would permanently skip everything it did not reach.
    if (done) {
      await prisma.emailAccount.update({
        where: { id: accountId },
        data: { lastSyncedAt: new Date() },
      });
    }

    return NextResponse.json({
      done,
      cursor: lastUid,
      processed,
      totalMatched,
      remaining,
      totalFound,
      reviewed,
      rejected,
      skipped,
      orders: newOrders,
      message: done
        ? `Sync complete! Found ${totalFound} orders (${reviewed} flagged for review, ${rejected} skipped).`
        : `Synced ${processed} emails, ${remaining} remaining...`,
    });
  } catch (error) {
    console.error('Sync error:', error);
    if (error.message?.includes('authentication') || error.message?.includes('login')) {
      return NextResponse.json(
        { error: 'Authentication failed. Please check your email and app password.' },
        { status: 401 }
      );
    }
    return NextResponse.json({ error: 'Sync failed: ' + error.message }, { status: 500 });
  }
}
