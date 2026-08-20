export const dynamic = 'force-dynamic';

const { NextResponse } = require('next/server');
const prisma = require('@/lib/db');
const { ingestExtraction } = require('@/lib/ingest');

// Browse the sync ledger. `outcome` filters to a single class of result, which is
// what the restore UI uses to list orders that were deleted but are recoverable.
export async function GET(request) {
  try {
    const userId = request.headers.get('x-user-id');
    const { searchParams } = new URL(request.url);
    const outcome = searchParams.get('outcome');
    const limit = Math.min(Number(searchParams.get('limit') || 50), 200);

    const where = { userId };
    if (outcome) where.outcome = outcome;

    const entries = await prisma.syncedEmail.findMany({
      where,
      orderBy: { emailDate: 'desc' },
      take: limit,
      select: {
        id: true,
        messageId: true,
        subject: true,
        sender: true,
        emailDate: true,
        outcome: true,
        reason: true,
        orderId: true,
        createdAt: true,
        // Enough to preview what a restore would recreate, without shipping the
        // whole LLM response to the browser.
        normalized: true,
      },
    });

    return NextResponse.json({ entries });
  } catch (error) {
    console.error('List synced emails error:', error);
    return NextResponse.json({ error: 'Failed to fetch synced emails' }, { status: 500 });
  }
}

// Rebuild an order from a stored extraction. Because the payload is replayed
// through the normal ingest path, restore reuses the same validation and upsert
// rules as a live sync — and costs nothing, since the LLM is not called again.
export async function POST(request) {
  try {
    const userId = request.headers.get('x-user-id');
    const { id } = await request.json();

    if (!id) {
      return NextResponse.json({ error: 'Entry ID is required' }, { status: 400 });
    }

    const entry = await prisma.syncedEmail.findFirst({ where: { id, userId } });

    if (!entry) {
      return NextResponse.json({ error: 'Synced email not found' }, { status: 404 });
    }

    if (!entry.normalized) {
      return NextResponse.json(
        { error: 'This email has no stored extraction to restore from.' },
        { status: 409 }
      );
    }

    const result = await ingestExtraction({
      userId,
      source: 'email',
      sourceRef: entry.messageId,
      raw: entry.rawExtract,
      normalized: entry.normalized,
    });

    if (result.action !== 'upsert') {
      return NextResponse.json(
        { error: `Could not restore: ${result.reason || result.action}` },
        { status: 409 }
      );
    }

    await prisma.syncedEmail.update({
      where: { id: entry.id },
      data: { outcome: 'upsert', orderId: result.orderId, reason: null },
    });

    return NextResponse.json({
      message: 'Order restored successfully',
      orderId: result.orderId,
      status: result.status,
    });
  } catch (error) {
    console.error('Restore synced email error:', error);
    return NextResponse.json({ error: 'Failed to restore order' }, { status: 500 });
  }
}
