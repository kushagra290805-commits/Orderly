const prisma = require('../db');
const { parseAmazonEmail } = require('./amazon');
const { parseFlipkartEmail } = require('./flipkart');
const { parseMeeshoEmail } = require('./meesho');
const { parseMyntraEmail } = require('./myntra');
const { parseSnapdealEmail } = require('./snapdeal');
const { parseAjioEmail } = require('./ajio');
const { parseGenericEmail } = require('./generic');

const PARSER_MAP = {
  Amazon: parseAmazonEmail,
  Flipkart: parseFlipkartEmail,
  Meesho: parseMeeshoEmail,
  Myntra: parseMyntraEmail,
  Snapdeal: parseSnapdealEmail,
  Ajio: parseAjioEmail,
};

async function identifyPlatform(fromAddress) {
  const platforms = await prisma.platform.findMany();
  const fromLower = fromAddress.toLowerCase();

  for (const platform of platforms) {
    const allPatterns = [
      ...platform.emailDomains.map((d) => d.toLowerCase()),
      ...platform.senderPatterns.map((s) => s.toLowerCase()),
    ];
    for (const pattern of allPatterns) {
      if (fromLower.includes(pattern)) return platform;
    }
  }
  return null;
}

async function parseEmail(fromAddress, subject, htmlBody, textBody) {
  const platform = await identifyPlatform(fromAddress);

  if (!platform) {
    return parseGenericEmail(subject, htmlBody, textBody);
  }

  const parser = PARSER_MAP[platform.name];
  if (parser) {
    return parser(subject, htmlBody, textBody, platform);
  }

  return parseGenericEmail(subject, htmlBody, textBody, platform);
}

module.exports = { parseEmail, identifyPlatform };
