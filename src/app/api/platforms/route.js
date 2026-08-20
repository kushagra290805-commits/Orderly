export const dynamic = 'force-dynamic';

const { NextResponse } = require('next/server');
const prisma = require('@/lib/db');

export async function GET() {
  try {
    const platforms = await prisma.platform.findMany({
      orderBy: { name: 'asc' },
    });
    return NextResponse.json({ platforms });
  } catch (error) {
    console.error('Get platforms error:', error);
    return NextResponse.json({ error: 'Failed to fetch platforms' }, { status: 500 });
  }
}
