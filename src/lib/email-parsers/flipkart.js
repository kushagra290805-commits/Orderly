/**
 * Flipkart email parser
 * Handles: Order Confirmation, Shipped, Delivered, Cancelled emails
 */
function parseFlipkartEmail(subject, htmlBody, textBody, platform) {
  const result = {
    platform: platform,
    orderNumber: null,
    orderDate: null,
    totalAmount: null,
    currency: 'INR',
    status: 'processing',
    items: [],
  };

  // Flipkart order ID format: ODXXXXXXXXXXXXXX (alphanumeric)
  const text = htmlBody || textBody || '';
  const orderIdMatch = text.match(/OD\d{12,18}/) || subject.match(/OD\d{12,18}/);
  if (orderIdMatch) result.orderNumber = orderIdMatch[0];

  // Detect status
  const subjectLower = subject.toLowerCase();
  if (subjectLower.includes('cancelled')) {
    result.status = 'cancelled';
  } else if (subjectLower.includes('shipped') || subjectLower.includes('dispatched')) {
    result.status = 'shipped';
  } else if (subjectLower.includes('delivered')) {
    result.status = 'delivered';
  } else if (subjectLower.includes('return')) {
    result.status = 'returned';
  } else if (subjectLower.includes('confirmed') || subjectLower.includes('placed')) {
    result.status = 'processing';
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

  // Extract total amount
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

  // Extract items from HTML
  const cleanText = text.replace(/<[^>]+>/g, '\n');
  const lines = cleanText.split('\n').map((l) => l.trim()).filter((l) => l.length > 0);

  let currentPrice = null;
  for (const line of lines) {
    const priceMatch = line.match(/[₹RsINR]\s*([\d,]+\.?\d*)/);
    if (priceMatch) {
      currentPrice = parseFloat(priceMatch[1].replace(/,/g, ''));
    }

    // Flipkart often has "Qty: X" or quantity info
    const qtyMatch = line.match(/(?:Qty|Quantity)[:\s]*(\d+)/i);

    if (line.length > 5 && line.length < 200 && !/total|grand|amount|price|shipping/i.test(line)) {
      if (currentPrice && currentPrice > 10) {
        result.items.push({
          productName: line,
          price: currentPrice,
          quantity: qtyMatch ? parseInt(qtyMatch[1]) : 1,
        });
        currentPrice = null;
      }
    }
  }

  // Deduplicate items
  const seen = new Set();
  result.items = result.items.filter((item) => {
    const key = item.productName + item.price;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return result;
}

module.exports = { parseFlipkartEmail };
