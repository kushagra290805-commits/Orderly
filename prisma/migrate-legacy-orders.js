/**
 * One-time migration from the legacy `Order`/`OrderItem` tables to the new
 * `orders` / `order_items` / `order_events` schema.
 *
 * Behaviour:
 *   - Groups legacy rows by (userId, orderNumber).
 *   - Merges non-null fields into a single `orders` row (never overwrites a
 *     non-null value with null).
 *   - Creates one `order_items` row per unique line item and one `order_events`
 *     row per legacy order row (best-effort status).
 *   - Does NOT delete or modify the legacy tables.
 *
 * Idempotent: safe to re-run; already-migrated orders are skipped and missing
 * items/events are backfilled.
 */
require('@next/env').loadEnvConfig(process.cwd(), { silent: true });

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const STATUS_MAP = {
  delivered: 'Delivered',
  shipped: 'Shipped',
  processing: 'Ordered',
  cancelled: 'Cancelled',
  returned: 'Return Initiated',
  pending: 'Ordered',
};

function mapStatus(raw) {
  if (!raw) return 'Ordered';
  return STATUS_MAP[raw.toLowerCase()] || raw.charAt(0).toUpperCase() + raw.slice(1);
}

async function migrate() {
  console.log('Reading legacy orders...');
  const legacyOrders = await prisma.legacyOrder.findMany({
    include: { items: true, platform: true },
    orderBy: { orderDate: 'asc' },
  });

  console.log(`Found ${legacyOrders.length} legacy order rows.`);

  // Group by (userId, orderNumber); skip unusable generated placeholders.
  const groups = new Map();
  for (const lo of legacyOrders) {
    const orderNumber = lo.orderNumber;
    if (!orderNumber || orderNumber.startsWith('EMAIL-')) continue;
    const key = `${lo.userId}\u0000${orderNumber}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(lo);
  }

  let migratedOrders = 0;
  let migratedItems = 0;
  let migratedEvents = 0;
  let skipped = 0;

  for (const rows of groups.values()) {
    rows.sort((a, b) => new Date(a.orderDate) - new Date(b.orderDate));
    const first = rows[0];
    const latest = rows[rows.length - 1];
    const platform = first.platform?.name || 'Unknown';

    // Dedupe line items by name + unit price.
    const itemMap = new Map();
    for (const lo of rows) {
      for (const item of lo.items || []) {
        const name = item.productName?.trim();
        if (!name) continue;
        const unitPrice = item.price != null ? Number(item.price) : null;
        const key = `${name}\u0000${unitPrice ?? 'null'}`;
        if (!itemMap.has(key)) {
          itemMap.set(key, {
            itemName: name.slice(0, 500),
            quantity: item.quantity || 1,
            unitPrice,
          });
        }
      }
    }

    const orderData = {
      userId: first.userId,
      orderNumber: first.orderNumber,
      platform,
      deliveryAddress: null, // legacy schema had no delivery address
      currentStatus: mapStatus(latest.status),
    };

    const existing = await prisma.order.findUnique({
      where: {
        userId_orderNumber_platform: {
          userId: first.userId,
          orderNumber: first.orderNumber,
          platform,
        },
      },
    });

    if (!existing) {
      await prisma.order.create({
        data: {
          ...orderData,
          items: { create: [...itemMap.values()] },
          events: {
            create: rows.map((lo) => ({
              status: mapStatus(lo.status),
              eventDate: lo.orderDate,
              source: lo.source || 'email',
              sourceRef: lo.emailSubject || null,
            })),
          },
        },
      });
      migratedOrders++;
      migratedItems += itemMap.size;
      migratedEvents += rows.length;
    } else {
      // Fill in only null fields; never overwrite non-null with null.
      const update = {};
      if (existing.deliveryAddress == null && orderData.deliveryAddress != null) {
        update.deliveryAddress = orderData.deliveryAddress;
      }
      if (existing.currentStatus == null && orderData.currentStatus != null) {
        update.currentStatus = orderData.currentStatus;
      }
      if (Object.keys(update).length) {
        await prisma.order.update({ where: { id: existing.id }, data: update });
      }

      for (const it of itemMap.values()) {
        const found = await prisma.orderItem.findFirst({
          where: { orderId: existing.id, itemName: it.itemName, unitPrice: it.unitPrice },
        });
        if (!found) {
          await prisma.orderItem.create({ data: { orderId: existing.id, ...it } });
          migratedItems++;
        }
      }

      for (const lo of rows) {
        const found = await prisma.orderEvent.findFirst({
          where: {
            orderId: existing.id,
            source: lo.source || 'email',
            sourceRef: lo.emailSubject || null,
            eventDate: lo.orderDate,
          },
        });
        if (!found) {
          await prisma.orderEvent.create({
            data: {
              orderId: existing.id,
              status: mapStatus(lo.status),
              eventDate: lo.orderDate,
              source: lo.source || 'email',
              sourceRef: lo.emailSubject || null,
            },
          });
          migratedEvents++;
        }
      }
      skipped++;
    }
  }

  console.log('\nMigration complete:');
  console.log(`  orders created:    ${migratedOrders}`);
  console.log(`  orders pre-existing (skipped): ${skipped}`);
  console.log(`  order items:       ${migratedItems}`);
  console.log(`  order events:      ${migratedEvents}`);
  console.log('\nLegacy tables were NOT modified or deleted.');
}

migrate()
  .catch((e) => {
    console.error('MIGRATION_ERROR', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
