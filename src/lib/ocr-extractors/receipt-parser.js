/**
 * Receipt/invoice OCR text parser
 * Extracts structured order data from OCR-extracted text
 */

const PLATFORM_KEYWORDS = {
  Amazon: ['amazon', 'amazon.in', 'amazon.com'],
  Flipkart: ['flipkart', 'flipkart.com', 'ws retail'],
  Meesho: ['meesho', 'meesho.com'],
  Myntra: ['myntra', 'myntra.com'],
  Snapdeal: ['snapdeal', 'snapdeal.com'],
  Ajio: ['ajio', 'ajio.com', 'reliance retail'],
  Nykaa: ['nykaa', 'nykaa.com'],
  CRED: ['cred', 'cred.club'],
};

function detectPlatform(text) {
  const textLower = text.toLowerCase();
  for (const [platform, keywords] of Object.entries(PLATFORM_KEYWORDS)) {
    for (const keyword of keywords) {
      if (textLower.includes(keyword)) {
        return platform;
      }
    }
  }
  return null;
}

function extractOrderNumber(text) {
  const patterns = [
    /Order\s*(?:ID|No|Number|#)[:\s]*([A-Z0-9-]{6,25})/i,
    /(?:Order|ORD)[-:]?\s*([A-Z0-9-]{6,25})/i,
    /(\d{3}-\d{7}-\d{7})/,           // Amazon
    /(OD\d{12,18})/,                   // Flipkart
    /(MSH[-]?\d{6,12})/i,             // Meesho
    /Invoice\s*(?:No|Number)[:\s]*(\w{4,20})/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return match[1] || match[0];
  }
  return null;
}

function extractDate(text) {
  const patterns = [
    /(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/,
    /(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4})/i,
    /(\d{4}-\d{2}-\d{2})/,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      const date = new Date(match[1]);
      if (!isNaN(date)) return date.toISOString();
    }
  }
  return null;
}

function extractTotal(text) {
  const patterns = [
    /(?:Grand Total|Order Total|Total Amount|Total Payable|Net Amount|Amount Paid)[:\s]*\s*[₹RsINR\.]*\s*([\d,]+\.?\d*)/i,
    /(?:Total)[:\s]*\s*[₹RsINR\.]*\s*([\d,]+\.?\d{2})/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return parseFloat(match[1].replace(/,/g, ''));
  }
  return null;
}

function extractItems(text) {
  const items = [];
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);

  for (const line of lines) {
    // Look for lines with both a name and a price
    const priceMatch = line.match(/[₹RsINR]\s*([\d,]+\.?\d*)/);
    if (priceMatch) {
      if (/total|grand|payable|discount|shipping|tax|gst|subtotal|coupon/i.test(line)) continue;

      const price = parseFloat(priceMatch[1].replace(/,/g, ''));
      if (price < 10) continue;

      const name = line
        .replace(/[₹RsINR]\s*[\d,]+\.?\d*/g, '')
        .replace(/\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim();

      if (name.length > 2 && name.length < 150) {
        // Try to extract quantity
        const qtyMatch = line.match(/(?:Qty|Quantity)[:\s]*(\d+)/i);
        items.push({
          productName: name,
          price,
          quantity: qtyMatch ? parseInt(qtyMatch[1]) : 1,
        });
      }
    }
  }

  return items;
}

function parseReceiptText(ocrText) {
  return {
    platform: detectPlatform(ocrText),
    orderNumber: extractOrderNumber(ocrText),
    orderDate: extractDate(ocrText),
    totalAmount: extractTotal(ocrText),
    items: extractItems(ocrText),
  };
}

module.exports = { parseReceiptText, detectPlatform };
