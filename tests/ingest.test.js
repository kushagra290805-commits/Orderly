const { test } = require('node:test');
const assert = require('node:assert/strict');

const { loadEnvConfig } = require('@next/env');
loadEnvConfig(process.cwd(), { silent: true });

const prisma = require('../src/lib/db');
const { ingestExtraction } = require('../src/lib/ingest');

test('ingestExtraction upserts order + item + events and derives currentStatus', async () => {
  const user = await prisma.user.create({
    data: {
      email: `test-${Date.now()}@example.com`,
      passwordHash: 'x',
      name: 'Test',
    },
  });

  try {
    const base = { userId: user.id, source: 'email', raw: null };

    const r1 = await ingestExtraction({
      ...base,
      sourceRef: 'msg-1',
      normalized: {
        order_id: '404-5713065-8617107',
        platform: 'Amazon.in',
        item_name: 'KeraSmooth Serum',
        quantity: 1,
        unit_price: 549,
        total_amount: 554,
        delivery_address: 'ABU ROAD, RAJASTHAN',
        status: 'Ordered',
        event_date: '2026-07-18T07:48:10.000Z',
      },
    });
    assert.equal(r1.action, 'upsert');
    assert.equal(r1.status, 'Ordered');

    // Same order, later status -> must add an event, not duplicate the order.
    const r2 = await ingestExtraction({
      ...base,
      sourceRef: 'msg-2',
      normalized: {
        order_id: '404-5713065-8617107',
        platform: 'Amazon.in',
        item_name: 'KeraSmooth Serum',
        quantity: null,
        unit_price: null,
        total_amount: null,
        delivery_address: null,
        status: 'Shipped',
        event_date: '2026-07-19T07:36:25.000Z',
      },
    });
    assert.equal(r2.action, 'upsert');
    assert.equal(r2.status, 'Shipped');

    const order = await prisma.order.findUnique({
      where: {
        userId_orderNumber_platform: {
          userId: user.id,
          orderNumber: '404-5713065-8617107',
          platform: 'Amazon.in',
        },
      },
      include: { items: true, events: { orderBy: { eventDate: 'asc' } } },
    });

    assert.ok(order, 'order should exist');
    assert.equal(order.currentStatus, 'Shipped');
    assert.equal(order.items.length, 1);
    assert.equal(order.items[0].quantity, 1);
    assert.equal(Number(order.items[0].unitPrice), 549);
    assert.deepEqual(order.events.map((e) => e.status), ['Ordered', 'Shipped']);

    // Missing order_id -> rejected without writing.
    const r3 = await ingestExtraction({
      ...base,
      sourceRef: 'msg-3',
      normalized: {
        order_id: null,
        platform: 'Amazon.in',
        item_name: null,
        quantity: null,
        unit_price: null,
        total_amount: null,
        delivery_address: null,
        status: null,
        event_date: null,
      },
    });
    assert.equal(r3.action, 'reject');
  } finally {
    await prisma.user.delete({ where: { id: user.id } });
  }
});
