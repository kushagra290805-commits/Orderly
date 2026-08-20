export const dynamic = 'force-dynamic';

const { NextResponse } = require('next/server');
const prisma = require('@/lib/db');

export async function GET(request, { params }) {
  try {
    const userId = request.headers.get('x-user-id');
    const order = await prisma.order.findFirst({
      where: { id: params.id, userId },
      include: {
        items: true,
        events: { orderBy: { eventDate: 'asc' } },
      },
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    return NextResponse.json({ order });
  } catch (error) {
    console.error('Get order error:', error);
    return NextResponse.json({ error: 'Failed to fetch order' }, { status: 500 });
  }
}

function toNum(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'object' && typeof v.toNumber === 'function') return v.toNumber();
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function cleanString(v) {
  if (v == null) return null;
  const s = String(v).trim();
  return s || null;
}

export async function PUT(request, { params }) {
  try {
    const userId = request.headers.get('x-user-id');
    const body = await request.json();

    const order = await prisma.order.findFirst({
      where: { id: params.id, userId },
      include: { items: true },
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    // orderNumber is intentionally locked: it cannot be changed manually.
    const updateData = {};
    const manualEdits = new Set(order.manualEdits || []);

    if (body.platform !== undefined) {
      const v = cleanString(body.platform);
      if (v && v !== order.platform) {
        updateData.platform = v;
        manualEdits.add('platform');
      }
    }
    if (body.deliveryAddress !== undefined) {
      const v = cleanString(body.deliveryAddress);
      if (v !== (order.deliveryAddress ?? null)) {
        updateData.deliveryAddress = v;
        manualEdits.add('deliveryAddress');
      }
    }
    if (body.currentStatus !== undefined) {
      const v = cleanString(body.currentStatus);
      if (v !== (order.currentStatus ?? null)) {
        updateData.currentStatus = v;
        manualEdits.add('currentStatus');
      }
    }

    if (manualEdits.size) updateData.manualEdits = [...manualEdits];

    if (Object.keys(updateData).length) {
      await prisma.order.update({ where: { id: params.id }, data: updateData });
    }

    // Items: diff-based upsert so synced rows keep their flags and only changed
    // rows get marked as manually edited.
    if (Array.isArray(body.items)) {
      const incomingIds = body.items.map((i) => i.id).filter(Boolean);
      const existingById = new Map(order.items.map((i) => [i.id, i]));

      const toDelete = order.items.filter((i) => !incomingIds.includes(i.id)).map((i) => i.id);
      if (toDelete.length) {
        await prisma.orderItem.deleteMany({ where: { id: { in: toDelete } } });
      }

      for (const item of body.items) {
        const name = cleanString(item.itemName);
        const quantity = toNum(item.quantity);
        const unitPrice = toNum(item.unitPrice);

        if (item.id && existingById.has(item.id)) {
          const existing = existingById.get(item.id);
          const data = {};
          if (name && name !== existing.itemName) data.itemName = name;
          if (quantity != null && quantity !== existing.quantity) data.quantity = quantity;
          if (unitPrice != null && unitPrice !== toNum(existing.unitPrice)) data.unitPrice = unitPrice;
          if (Object.keys(data).length) {
            data.manuallyEdited = true;
            await prisma.orderItem.update({ where: { id: item.id }, data });
          }
        } else if (name) {
          await prisma.orderItem.create({
            data: {
              orderId: params.id,
              itemName: name,
              quantity: quantity ?? null,
              unitPrice: unitPrice ?? null,
              manuallyEdited: true,
            },
          });
        }
      }
    }

    const updated = await prisma.order.findUnique({
      where: { id: params.id },
      include: { items: true, events: { orderBy: { eventDate: 'asc' } } },
    });

    return NextResponse.json({ order: updated });
  } catch (error) {
    console.error('Update order error:', error);
    return NextResponse.json({ error: 'Failed to update order' }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  try {
    const userId = request.headers.get('x-user-id');
    const order = await prisma.order.findFirst({
      where: { id: params.id, userId },
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    // Keep the ledger row but detach it from the deleted order. The email stays
    // marked as synced (no re-extraction) and rawExtract still allows a restore.
    await prisma.syncedEmail.updateMany({
      where: { userId, orderId: params.id },
      data: { orderId: null, outcome: 'deleted' },
    });

    await prisma.order.delete({ where: { id: params.id } });

    return NextResponse.json({ message: 'Order deleted successfully' });
  } catch (error) {
    console.error('Delete order error:', error);
    return NextResponse.json({ error: 'Failed to delete order' }, { status: 500 });
  }
}
