export const dynamic = 'force-dynamic';

const { NextResponse } = require('next/server');
const prisma = require('@/lib/db');
const { encrypt } = require('@/lib/encryption');

export async function POST(request) {
  try {
    const userId = request.headers.get('x-user-id');
    const { provider, email, appPassword } = await request.json();

    // App passwords never contain meaningful whitespace, but non-breaking spaces
    // (U+00A0) can sneak in when users copy Google's grouped password display.
    // Strip all whitespace before storing/validating.
    const normalizedPassword = (appPassword || '').replace(/\s+/g, '');

    if (!provider || !email || !normalizedPassword) {
      return NextResponse.json(
        { error: 'Provider, email, and app password are required' },
        { status: 400 }
      );
    }

    const validProviders = ['gmail', 'outlook', 'yahoo', 'other'];
    if (!validProviders.includes(provider)) {
      return NextResponse.json({ error: 'Invalid provider' }, { status: 400 });
    }

    // Check if this email is already connected
    const existing = await prisma.emailAccount.findFirst({
      where: { userId, email },
    });
    if (existing) {
      return NextResponse.json({ error: 'This email is already connected' }, { status: 409 });
    }

    const encryptedPassword = encrypt(normalizedPassword);

    const emailAccount = await prisma.emailAccount.create({
      data: {
        userId,
        provider,
        email,
        appPassword: encryptedPassword,
      },
    });

    return NextResponse.json({
      message: 'Email connected successfully',
      account: { id: emailAccount.id, provider, email },
    }, { status: 201 });
  } catch (error) {
    console.error('Connect email error:', error);
    return NextResponse.json({ error: 'Failed to connect email' }, { status: 500 });
  }
}

export async function GET(request) {
  try {
    const userId = request.headers.get('x-user-id');
    const accounts = await prisma.emailAccount.findMany({
      where: { userId },
      select: {
        id: true,
        provider: true,
        email: true,
        lastSyncedAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({ accounts });
  } catch (error) {
    console.error('Get email accounts error:', error);
    return NextResponse.json({ error: 'Failed to fetch email accounts' }, { status: 500 });
  }
}
