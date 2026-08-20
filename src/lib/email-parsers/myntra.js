/**
 * Myntra email parser
 * Handles: Order Confirmation, Shipped, Delivered emails
 */
function parseMyntraEmail(subject, htmlBody, textBody, platform) {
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

  // Myntra order ID: numeric, usually 10-15 digits
  const orderIdPatterns = [
    /Order\s*(?:ID|No|Number)[:\s]*(\d{10,18})/i,
    /(\d{10,18})/,
  ];
  for (const pattern of orderIdPatterns) {
    const match = text.match(pattern) || subject.match(pattern);
    if (match) {
      result.orderNumber = match[1];
      break;
    }
  }

  // Status detection
  const subjectLower = subject.toLowerCase();
  if (subjectLower.includes('cancelled')) {
    result.status = 'cancelled';
  } else if (subjectLower.includes('shipped') || subjectLower.includes('dispatched')) {
    result.status = 'shipped';
  } else if (subjectLower.includes('delivered')) {
    result.status = 'delivered';
  } else if (subjectLower.includes('confirmed') || subjectLower.includes('placed')) {
    result.status = 'processing';
  } else if (subjectLower.includes('return')) {
    result.status = 'returned';
  }

  // Extract date
  const datePatterns = [
    /(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4})/i,
    /(\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4})/,
  ];
  for (const pattern of datePatterns) {
    const dateMatch = text.match(pattern);
    if (dateMatch) {
      result.orderDate = new Date(dateMatch[1]);
      if (!isNaN(result.orderDate)) break;
    }
  }
  if (!result.orderDate || isNaN(result.orderDate)) {
    result.orderDate = new Date();
  }

  // Extract total
  const totalPatterns = [
    /(?:Order Total|Total Amount|Grand Total|Total)[:\s]*\s*[₹RsINR]*\s*([\d,]+\.?\d*)/i,
  ];
  for (const pattern of totalPatterns) {
    const match = text.match(pattern);
    if (match) {
      result.totalAmount = parseFloat(match[1].replace(/,/g, ''));
      break;
    }
  }

  // Extract items
  const cleanText = text.replace(/<[^>]+>/g, '\n');
  const lines = cleanText.split('\n').map((l) => l.trim()).filter(Boolean);

  for (const line of lines) {
    const priceMatch = line.match(/[₹RsINR]\s*([\d,]+\.?\d*)/);
    if (priceMatch && line.length > 5 && line.length < 200) {
      if (/total|grand|payable|discount|cod|emi/i.test(line)) continue;
      const price = parseFloat(priceMatch[1].replace(/,/g, ''));
      const name = line.replace(/[₹RsINR]\s*[\d,]+\.?\d*/g, '').trim();
      if (name.length > 2 && price > 10) {
        result.items.push({ productName: name, price, quantity: 1 });
      }
    }
  }

  return result;
}

module.exports = { parseMyntraEmail };
