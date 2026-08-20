/**
 * Generic fallback parser for unknown platforms
 * Attempts to extract order info using common patterns
 */
function parseGenericEmail(subject, htmlBody, textBody, platform) {
  const result = {
    platform: platform || null,
    orderNumber: null,
    orderDate: null,
    totalAmount: null,
    currency: 'INR',
    status: 'delivered',
    items: [],
  };

  const text = htmlBody || textBody || '';

  // Generic order ID patterns
  const orderIdPatterns = [
    /Order\s*(?:ID|No|Number|#)[:\s]*([A-Z0-9-]{6,25})/i,
    /(?:Order|ORD)[-:]?\s*([A-Z0-9-]{6,25})/i,
    /(\d{3}-\d{7}-\d{7})/,
    /OD\d{12,18}/,
    /MSH[-]?\d{6,12}/i,
  ];
  for (const pattern of orderIdPatterns) {
    const match = text.match(pattern) || subject.match(pattern);
    if (match) {
      result.orderNumber = match[1] || match[0];
      break;
    }
  }

  // Detect platform from subject if not provided
  if (!result.platform) {
    const knownInSubject = [
      { name: 'Nykaa', pattern: /nykaa/i },
      { name: 'CRED', pattern: /cred/i },
      { name: 'Swiggy Instamart', pattern: /swiggy.*instamart/i },
      { name: 'Blinkit', pattern: /blinkit|grofers/i },
      { name: 'Zomato', pattern: /zomato/i },
      { name: 'Uber', pattern: /uber/i },
    ];
    for (const kp of knownInSubject) {
      if (kp.pattern.test(subject) || kp.pattern.test(text)) {
        result.platform = { name: kp.name };
        break;
      }
    }
  }

  // Date
  const datePatterns = [
    /(\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4})/i,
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

  // Total
  const totalPatterns = [
    /(?:Order Total|Total Amount|Grand Total|Amount Paid|Total Payable|Total)[:\s]*\s*[₹RsINR]*\s*([\d,]+\.?\d*)/i,
  ];
  for (const pattern of totalPatterns) {
    const match = text.match(pattern);
    if (match) {
      result.totalAmount = parseFloat(match[1].replace(/,/g, ''));
      break;
    }
  }

  // Items
  const cleanText = text.replace(/<[^>]+>/g, '\n');
  const lines = cleanText.split('\n').map((l) => l.trim()).filter(Boolean);

  for (const line of lines) {
    const priceMatch = line.match(/[₹RsINR]\s*([\d,]+\.?\d*)/);
    if (priceMatch && line.length > 5 && line.length < 200) {
      if (/total|grand|payable|discount|shipping|cod|tax|gst/i.test(line)) continue;
      const price = parseFloat(priceMatch[1].replace(/,/g, ''));
      const name = line.replace(/[₹RsINR]\s*[\d,]+\.?\d*/g, '').trim();
      if (name.length > 2 && price > 10) {
        result.items.push({ productName: name, price, quantity: 1 });
      }
    }
  }

  return result;
}

module.exports = { parseGenericEmail };
