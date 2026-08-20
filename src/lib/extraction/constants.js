// Shared constants and prompts for the LLM order-extraction layer.

const MODEL = process.env.GROQ_MODEL || 'qwen/qwen3.6-27b';

const STATUSES = [
  'Ordered',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Return Initiated',
  'Refunded',
  'Payment Failed',
  'Cancelled',
];

// Groq documents a max of 5 images per request for qwen3.6-27b; the product
// spec asked to stay at 3 for safety.
const MAX_IMAGES_PER_REQUEST = 3;

const SYSTEM_PROMPT =
  'You are an order-data extraction engine. Extract only fields explicitly present in the input. ' +
  'Return null for anything not present or ambiguous — never guess or infer a value. ' +
  'Return ONLY valid JSON matching the schema, no explanation.';

const SCHEMA_FIELDS = [
  'order_id',
  'platform',
  'item_name',
  'quantity',
  'unit_price',
  'total_amount',
  'delivery_address',
  'status',
  'event_date',
];

// A concrete, valid-JSON example. Using real JSON (not a type sketch) keeps the
// model in json_object mode from echoing pseudo-syntax back, which Groq rejects.
const SCHEMA_OBJECT = JSON.stringify(
  {
    order_id: null,
    platform: null,
    item_name: null,
    quantity: null,
    unit_price: null,
    total_amount: null,
    delivery_address: null,
    status: null,
    event_date: null,
  },
  null,
  2,
);

const SCHEMA_DESCRIPTION =
  'Field rules:\n' +
  '- order_id: the exact order number shown in the email, or null if absent.\n' +
  '- platform: the seller/marketplace name (e.g. "Amazon.in"), or null.\n' +
  '- item_name: the product name, or null.\n' +
  '- quantity: an integer, or null.\n' +
  '- unit_price: the price of the line item shown in this email, as a number, or null.\n' +
  '- total_amount: the order or line total shown in this email, as a number, or null.\n' +
  '  Always copy any currency amount that appears; do not omit a visible price.\n' +
  '- delivery_address: the shipping address if shown, or null.\n' +
  '- status: the single current status of THIS order as stated in the email. Use the subject line first (e.g. "Delivered: ..." => "Delivered", "Shipped: ..." => "Shipped"). A static progress bar listing Ordered/Shipped/Out for delivery/Delivered is NOT the current status. Choose one of ' +
  JSON.stringify(STATUSES) +
  ', or null if no status is stated.\n' +
  '- event_date: ISO 8601 date-time string, or null.';

module.exports = {
  MODEL,
  STATUSES,
  MAX_IMAGES_PER_REQUEST,
  SYSTEM_PROMPT,
  SCHEMA_FIELDS,
  SCHEMA_OBJECT,
  SCHEMA_DESCRIPTION,
};
