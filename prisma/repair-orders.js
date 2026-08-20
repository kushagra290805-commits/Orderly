require('@next/env').loadEnvConfig(process.cwd(), { silent: true });
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

function money(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function resolvePrice(raw, itemQuantity) {
  if (!raw || typeof raw !== 'object') return null;
  const qty = itemQuantity && itemQuantity > 0 ? itemQuantity : money(raw.quantity) || 1;
  const unit = money(raw.unit_price ?? raw.unitPrice);
  if (unit != null) return unit;
  const total = money(raw.total_amount ?? raw.totalAmount);
  return total != null ? total / qty : null;
}

async function mergeDuplicates() {
  const groups = await prisma.$queryRaw`
    SELECT "userId", "orderNumber"
    FROM "orders"
    GROUP BY "userId", "orderNumber"
    HAVING COUNT(*) > 1
  `;

  let merged = 0;
  for (const g of groups) {
    const orders = await prisma.order.findMany({
      where: { userId: g.userId, orderNumber: g.orderNumber },
      orderBy: { createdAt: 'asc' },
      include: { items: true, events: true },
    });
    if (orders.length < 2) continue;
    const canonical = orders[0];
    for (const dup of orders.slice(1)) {
      await prisma.orderItem.updateMany({ where: { orderId: dup.id }, data: { orderId: canonical.id } });
      await prisma.orderEvent.updateMany({ where: { orderId: dup.id }, data: { orderId: canonical.id } });
      await prisma.order.delete({ where: { id: dup.id } });
      merged++;
    }
  }
  return merged;
}

async function backfillPrices() {
  const orders = await prisma.order.findMany({
    include: { items: true, events: { orderBy: { eventDate: 'asc' } } },
  });

  let updated = 0;
  for (const order of orders) {
    const events = order.events || [];

    // Fill null/zero prices on existing items from the stored LLM extract.
    for (const item of order.items) {
      if (money(item.unitPrice) != null) continue;
      for (const ev of events) {
        const price = resolvePrice(ev.rawExtract, item.quantity || 1);
        if (price != null) {
          await prisma.orderItem.update({ where: { id: item.id }, data: { unitPrice: price } });
          updated++;
          break;
        }
      }
    }

    // Orders with no items but a known total: create a placeholder line item.
    if (order.items.length === 0) {
      for (const ev of events) {
        const raw = ev.rawExtract;
        if (!raw || typeof raw !== 'object') continue;
        const qty = money(raw.quantity) || 1;
        const price = resolvePrice(raw, qty);
        if (price != null) {
          const name = String(raw.item_name ?? raw.itemName ?? 'Order item').slice(0, 500) || 'Order item';
          await prisma.orderItem.create({
            data: { orderId: order.id, itemName: name, quantity: qty, unitPrice: price },
          });
          updated++;
          break;
        }
      }
    }
  }
  return updated;
}

async function recomputeStatuses() {
  const orders = await prisma.order.findMany({
    include: { events: { orderBy: [{ eventDate: 'desc' }, { createdAt: 'desc' }] } },
  });
  let updated = 0;
  for (const o of orders) {
    const status = o.events[0]?.status ?? null;
    if (status !== o.currentStatus) {
      await prisma.order.update({ where: { id: o.id }, data: { currentStatus: status } });
      updated++;
    }
  }
  return updated;
}

(async () => {
  console.log('Merging duplicate orders...');
  const merged = await mergeDuplicates();
  console.log('Merged', merged, 'duplicate order(s).');

  console.log('Backfilling prices from stored extracts...');
  const prices = await backfillPrices();
  console.log('Backfilled', prices, 'item price(s).');

  console.log('Recomputing currentStatus...');
  const statuses = await recomputeStatuses();
  console.log('Updated', statuses, 'status(es).');

  await prisma.$disconnect();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
