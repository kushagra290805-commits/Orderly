const prisma = require('./db');
const { validateExtraction } = require('./extraction/validate');
const { recordNeedsReview } = require('./extraction/review');

// If the model captured a total but no per-item price, derive a unit price from
// the total so the order doesn't render as ₹0. For a single line item this keeps
// the computed order total equal to the amount the model saw.
function resolveUnitPrice(unit_price, total_amount, quantity) {
  if (unit_price != null) return unit_price;
  if (total_amount == null) return null;
  const qty = quantity != null && quantity > 0 ? quantity : 1;
  return total_amount / qty;
}

// Upsert one line item into an order. Line items are matched by itemName, so a
// repeat email for the same order backfills price/quantity instead of duplicating.
async function upsertOrderItem(orderId, { item_name, quantity, unit_price, total_amount }) {
  const unitPrice = resolveUnitPrice(unit_price, total_amount, quantity);

  // Shipping emails sometimes omit the product name but still carry a total; keep
  // a placeholder line so the amount is not silently dropped to ₹0.
  if (!item_name && unitPrice == null && quantity == null) return;

  const name = item_name || 'Order item';
  const existing = await prisma.orderItem.findFirst({
    where: { orderId, itemName: name.slice(0, 500) },
  });

  if (existing) {
    const data = {};
    if (existing.quantity == null && quantity != null) data.quantity = quantity;
    if (existing.unitPrice == null && unitPrice != null) data.unitPrice = unitPrice;
    if (Object.keys(data).length) {
      await prisma.orderItem.update({ where: { id: existing.id }, data });
    }
  } else {
    await prisma.orderItem.create({
      data: {
        orderId,
        itemName: name.slice(0, 500),
        quantity: quantity ?? null,
        unitPrice: unitPrice ?? null,
      },
    });
  }
}

// Derive currentStatus from the most recent event (by eventDate, then createdAt).
async function recomputeStatus(orderId) {
  const latest = await prisma.orderEvent.findFirst({
    where: { orderId },
    orderBy: [{ eventDate: 'desc' }, { createdAt: 'desc' }],
  });
  return latest?.status ?? null;
}

/**
 * Run a single normalized extraction through the validation gate and persist it
 * into the two-table schema. Returns a small result descriptor for the caller.
 *
 *   - missing order_id -> rejected (no write)
 *   - >half fields null -> logged to needs_review (no order write)
 *   - otherwise -> upsert order + line item + event
 */
async function ingestExtraction({ userId, source, sourceRef, raw, normalized }) {
  const verdict = validateExtraction(normalized);

  if (verdict.action === 'reject') {
    return { action: 'reject', reason: verdict.reason };
  }

  if (verdict.action === 'review') {
    await recordNeedsReview({
      userId,
      source,
      sourceRef,
      rawExtract: raw ?? normalized,
      reason: verdict.reason,
    });
    return { action: 'review', reason: verdict.reason };
  }

  const {
    order_id: orderNumber,
    platform,
    delivery_address: deliveryAddress,
    status,
    event_date: eventDate,
  } = normalized;

  const unique = { userId, orderNumber, platform };
  let order = await prisma.order.findUnique({
    where: { userId_orderNumber_platform: unique },
  });

  if (!order) {
    // Platform names can vary between emails for the same order (the model may
    // return a differently-cased or garbled name). Fall back to matching on the
    // order number alone so a shipment update does not split the order.
    order = await prisma.order.findFirst({
      where: { userId, orderNumber },
    });
  }

  if (!order) {
    order = await prisma.order.create({
      data: {
        userId,
        orderNumber,
        platform,
        deliveryAddress,
      },
    });
  } else if (deliveryAddress && !order.deliveryAddress) {
    // Fill null fields only; never overwrite a known address with null.
    order = await prisma.order.update({
      where: { id: order.id },
      data: { deliveryAddress },
    });
  }

  await upsertOrderItem(order.id, normalized);

  if (status) {
    await prisma.orderEvent.create({
      data: {
        orderId: order.id,
        status,
        eventDate: eventDate ? new Date(eventDate) : null,
        source,
        sourceRef: sourceRef || null,
        rawExtract: raw ?? null,
      },
    });
  }

  const currentStatus = await recomputeStatus(order.id);
  if (currentStatus !== order.currentStatus) {
    await prisma.order.update({
      where: { id: order.id },
      data: { currentStatus },
    });
  }

  return { action: 'upsert', orderId: order.id, status: currentStatus };
}

module.exports = { ingestExtraction };
