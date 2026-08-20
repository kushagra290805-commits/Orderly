/**
 * Amazon India email parser
 * Handles: Order Confirmation, Shipment, Cancellation emails
 */
function parseAmazonEmail(subject, htmlBody, textBody, platform) {
  const result = {
    platform: platform,
    orderNumber: null,
    orderDate: null,
    totalAmount: null,
    currency: 'INR',
    status: 'processing',
    items: [],
  };

  // Extract order ID (Amazon format: 404-XXXXXXXX-XXXXXXXX)
  const orderIdMatch = (htmlBody || textBody || '').match(/(\d{3}-\d{7}-\d{7})/);
  if (orderIdMatch) result.orderNumber = orderIdMatch[1];

  // Fallback: look in subject for order ID
  if (!result.orderNumber) {
    const subjectMatch = subject.match(/(\d{3}-\d{7}-\d{7})/);
    if (subjectMatch) result.orderNumber = subjectMatch[1];
  }

  // Detect status from subject
  const subjectLower = subject.toLowerCase();
  if (subjectLower.includes('cancelled')) {
    result.status = 'cancelled';
  } else if (subjectLower.includes('shipped') || subjectLower.includes('dispatched')) {
    result.status = 'shipped';
  } else if (subjectLower.includes('delivered')) {
    result.status = 'delivered';
  } else if (subjectLower.includes('confirmation') || subjectLower.includes('has been placed')) {
    result.status = 'processing';
  } else if (subjectLower.includes('return')) {
    result.status = 'returned';
  }

  // Extract order date
  const datePatterns = [
    /(\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4})/i,
    /(?:Order Placed|Date)[:\s]*(\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4})/i,
  ];
  for (const pattern of datePatterns) {
    const dateMatch = (htmlBody || textBody || '').match(pattern);
    if (dateMatch) {
      result.orderDate = new Date(dateMatch[1]);
      if (!isNaN(result.orderDate)) break;
    }
  }
  if (!result.orderDate || isNaN(result.orderDate)) {
    result.orderDate = new Date(); // fallback to now
  }

  // Extract total amount — look for "Order Total", "Total", "Grand Total"
  const totalPatterns = [
    /(?:Order Total|Grand Total|Total Amount|Total)[:\s]*\s*[₹RsINR]*\s*([\d,]+\.?\d*)/i,
    /(?:Grand Total|Amount Paid)[:\s]*\s*[₹RsINR]*\s*([\d,]+\.?\d*)/i,
  ];
  for (const pattern of totalPatterns) {
    const match = (htmlBody || textBody || '').match(pattern);
    if (match) {
      result.totalAmount = parseFloat(match[1].replace(/,/g, ''));
      break;
    }
  }

  // Extract items — look for product names and prices in the email body
  // Amazon emails typically have items in a table or list
  const text = htmlBody || textBody || '';

  // Try to extract item blocks from HTML
  const itemRegex = /(?:<td|<div)[^>]*class="[^"]*(?:product|item|order)[^"]*"[^>]*>(.*?)<\/(?:td|div)>/gis;
  const itemMatches = text.match(itemRegex);

  if (itemMatches) {
    for (const match of itemMatches) {
      const cleanText = match.replace(/<[^>]+>/g, '').trim();
      if (cleanText.length > 3 && cleanText.length < 200) {
        // Try to find a price near this item
        const priceMatch = cleanText.match(/[₹RsINR]\s*([\d,]+\.?\d*)/) ||
                           cleanText.match(/([\d,]+\.?\d{2})\s*$/);
        const price = priceMatch ? parseFloat(priceMatch[1].replace(/,/g, '')) : 0;

        if (price > 0 || cleanText.length > 5) {
          result.items.push({
            productName: cleanText.substring(0, 150),
            price: price,
            quantity: 1,
          });
        }
      }
    }
  }

  // Fallback: try simpler text-based extraction
  if (result.items.length === 0) {
    const lines = text.replace(/<[^>]+>/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const priceInLine = line.match(/[₹RsINR]\s*([\d,]+\.?\d*)/);

      if (priceInLine && line.length > 5 && line.length < 200) {
        // Skip if this looks like a total/subtotal line
        if (/total|grand|amount paid/i.test(line)) continue;

        const price = parseFloat(priceInLine[1].replace(/,/g, ''));
        const name = line.replace(/[₹RsINR]\s*[\d,]+\.?\d*/g, '').trim();

        if (name.length > 2 && price > 10) {
          result.items.push({
            productName: name,
            price: price,
            quantity: 1,
          });
        }
      }
    }
  }

  return result;
}

module.exports = { parseAmazonEmail };
