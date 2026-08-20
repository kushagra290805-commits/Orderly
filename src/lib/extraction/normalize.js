const { STATUSES } = require('./constants');

function toStr(v) {
  if (v == null) return null;
  const s = String(v).trim();
  return s.length ? s : null;
}

function toInt(v) {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.trunc(v) : null;
  const n = parseInt(String(v).replace(/[^\d-]/g, ''), 10);
  return Number.isNaN(n) ? null : n;
}

function toNum(v) {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const n = parseFloat(String(v).replace(/[^\d.-]/g, ''));
  return Number.isNaN(n) ? null : n;
}

// Prices of 0 or less mean the model found no usable amount (e.g. a shipment
// email with no price). Treat them as null so a later email can backfill a real
// price instead of a ₹0 blocking the merge.
function toMoney(v) {
  const n = toNum(v);
  return n != null && n > 0 ? n : null;
}

function toDate(v) {
  if (v == null) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// Coerce a raw LLM response into the canonical extraction shape. Accepts either
// snake_case or camelCase keys. Invalid statuses and dates become null.
function normalizeExtraction(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const status = toStr(src.status);
  return {
    order_id: toStr(src.order_id ?? src.orderId),
    platform: toStr(src.platform),
    item_name: toStr(src.item_name ?? src.itemName),
    quantity: toInt(src.quantity),
    unit_price: toMoney(src.unit_price ?? src.unitPrice),
    total_amount: toMoney(src.total_amount ?? src.totalAmount),
    delivery_address: toStr(src.delivery_address ?? src.deliveryAddress),
    status: STATUSES.includes(status) ? status : null,
    event_date: toDate(src.event_date ?? src.eventDate),
  };
}

module.exports = { normalizeExtraction };
