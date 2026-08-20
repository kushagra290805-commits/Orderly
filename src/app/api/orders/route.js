export const dynamic = 'force-dynamic';

const { NextResponse } = require('next/server');
const prisma = require('@/lib/db');

export async function GET(request) {
  try {
    const userId = request.headers.get('x-user-id');
    const { searchParams } = new URL(request.url);

    const platform = searchParams.get('platform');
    const status = searchParams.get('status');
    const source = searchParams.get('source');
    const search = searchParams.get('search');
    const page = parseInt(searchParams.get('page')) || 1;
    const limit = parseInt(searchParams.get('limit')) || 20;

    const where = { userId };
    if (platform) where.platform = platform;
    if (status) where.currentStatus = status;
    if (source) where.events = { some: { source } };
    if (search) {
      where.items = { some: { itemName: { contains: search, mode: 'insensitive' } } };
    }

    const [orders, total, platformRows] = await Promise.all([
      prisma.order.findMany({
        where,
        include: {
          items: true,
          events: { orderBy: { eventDate: 'asc' } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.order.count({ where }),
      prisma.order.findMany({
        where: { userId },
        select: { platform: true },
        distinct: ['platform'],
      }),
    ]);

    const platforms = platformRows.map((r) => r.platform).filter(Boolean).sort();

    return NextResponse.json({
      orders,
      platforms,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Get orders error:', error);
    return NextResponse.json({ error: 'Failed to fetch orders' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const userId = request.headers.get('x-user-id');
    const body = await request.json();

    const { platform, orderNumber, deliveryAddress, status, items } = body;

    if (!platform || !orderNumber) {
      return NextResponse.json(
        { error: 'Platform and order number are required' },
        { status: 400 }
      );
    }

    const existing = await prisma.order.findUnique({
      where: { userId_orderNumber_platform: { userId, orderNumber, platform } },
    });
    if (existing) {
      return NextResponse.json(
        { error: 'This order already exists', orderId: existing.id },
        { status: 409 }
      );
    }

    const order = await prisma.order.create({
      data: {
        userId,
        orderNumber,
        platform,
        deliveryAddress: deliveryAddress || null,
        items: items?.length
          ? {
              create: items.map((item) => ({
                itemName: item.itemName,
                quantity: item.quantity ?? null,
                unitPrice: item.unitPrice ?? null,
              })),
            }
          : undefined,
      },
      include: { items: true },
    });

    if (status) {
      await prisma.orderEvent.create({
        data: { orderId: order.id, status, eventDate: new Date(), source: 'manual' },
      });
      await prisma.order.update({
        where: { id: order.id },
        data: { currentStatus: status },
      });
    }

    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    console.error('Create order error:', error);
    return NextResponse.json({ error: 'Failed to create order' }, { status: 500 });
  }
}
