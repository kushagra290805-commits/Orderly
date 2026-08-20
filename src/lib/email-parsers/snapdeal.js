/**
 * Snapdeal email parser
 */
function parseSnapdealEmail(subject, htmlBody, textBody, platform) {
  const result = {
    platform: platform,
    orderNumber: null,
    orderDate: null,
    totalAmount: null,
    currency: 'INR',
    status: 'processing',
    items: [],
  };

  const text = htmlBody || textBody || '';

  // Snapdeal order ID format: numeric
  const orderIdMatch = text.match(/Order\s*(?:ID|No|Number)[:\s]*(\d{8,18})/i) ||
                        subject.match(/(\d{8,18})/);
  if (orderIdMatch) result.orderNumber = orderIdMatch[1];

  // Status
  const subjectLower = subject.toLowerCase();
  if (subjectLower.includes('cancelled')) result.status = 'cancelled';
  else if (subjectLower.includes('shipped')) result.status = 'shipped';
  else if (subjectLower.includes('delivered')) result.status = 'delivered';
  else if (subjectLower.includes('confirmed')) result.status = 'processing';

  // Date
  const dateMatch = text.match(/(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4})/i) ||
                    text.match(/(\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4})/);
  result.orderDate = dateMatch ? new Date(dateMatch[1]) : new Date();
  if (isNaN(result.orderDate)) result.orderDate = new Date();

  // Total
  const totalMatch = text.match(/(?:Order Total|Total Amount|Total)[:\s]*\s*[₹RsINR]*\s*([\d,]+\.?\d*)/i);
  if (totalMatch) result.totalAmount = parseFloat(totalMatch[1].replace(/,/g, ''));

  // Items
  const cleanText = text.replace(/<[^>]+>/g, '\n');
  const lines = cleanText.split('\n').map((l) => l.trim()).filter(Boolean);

  for (const line of lines) {
    const priceMatch = line.match(/[₹RsINR]\s*([\d,]+\.?\d*)/);
    if (priceMatch && line.length > 5 && line.length < 200 && !/total|grand|payable/i.test(line)) {
      const price = parseFloat(priceMatch[1].replace(/,/g, ''));
      const name = line.replace(/[₹RsINR]\s*[\d,]+\.?\d*/g, '').trim();
      if (name.length > 2 && price > 10) {
        result.items.push({ productName: name, price, quantity: 1 });
      }
    }
  }

  return result;
}

module.exports = { parseSnapdealEmail };
