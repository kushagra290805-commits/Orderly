export const dynamic = 'force-dynamic';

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

function senderDomain(message) {
  const from = message.envelope?.from;
  if (!from || !from.length) return '';
  const address = (from[0].address || '').toLowerCase();
  const at = address.lastIndexOf('@');
  return at >= 0 ? address.slice(at + 1) : address;
}

export async function POST(request) {
  try {
    const userId = request.headers.get('x-user-id');
    const { accountId } = await request.json();

    if (!accountId) {
      return NextResponse.json({ error: 'Account ID is required' }, { status: 400 });
    }

    const account = await prisma.emailAccount.findFirst({
      where: { id: accountId, userId },
    });

    if (!account) {
      return NextResponse.json({ error: 'Email account not found' }, { status: 404 });
    }

    const password = decrypt(account.appPassword).replace(/\s+/g, '');
    const host = IMAP_HOSTS[account.provider] || IMAP_HOSTS.other;

    let totalFound = 0;
    let reviewed = 0;
    let rejected = 0;
    const newOrders = [];

    const client = new ImapFlow({
      host,
      port: 993,
      secure: true,
      auth: {
        user: account.email,
        pass: password,
      },
      logger: false,
    });

    await client.connect();

    try {
      const lock = await client.getMailboxLock('INBOX');

      try {
        const since = new Date();
        since.setFullYear(since.getFullYear() - 2); // last 2 years

        for await (const message of client.fetch(
          { since },
          { envelope: true, source: true },
        )) {
          const subjectLower = (message.envelope.subject || '').toLowerCase();
          const hasKeyword = SUBJECT_KEYWORDS.some((kw) => subjectLower.includes(kw));
          if (!hasKeyword) continue;
          if (NON_ECOMMERCE_DOMAINS.includes(senderDomain(message))) continue;
          if (!message.source) continue;

          // Per-email isolation: one bad message/LLM response must not abort the
          // whole mailbox sync.
          try {
            const { raw, normalized, messageId } = await extractEmailRaw(message.source);
            const result = await ingestExtraction({
              userId,
              source: 'email',
              sourceRef: messageId || null,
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
          } catch (err) {
            console.error('Skipping email due to extraction/ingest error:', err.message);
          }
        }
      } finally {
        lock.release();
      }
    } finally {
      await client.logout();
    }

    await prisma.emailAccount.update({
      where: { id: accountId },
      data: { lastSyncedAt: new Date() },
    });

    return NextResponse.json({
      message: `Sync complete! Found ${totalFound} orders (${reviewed} flagged for review, ${rejected} skipped).`,
      totalFound,
      reviewed,
      rejected,
      orders: newOrders,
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
