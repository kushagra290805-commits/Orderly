// Turns parsed email text into a compact, LLM-friendly string: drops URLs,
// navigation/footer boilerplate, unsubscribe/opt-out links and related-item noise.

const URL_RE = /https?:\/\/[^\s]+/g;

const FOOTER_PATTERNS = [
  /^your orders$/i,
  /^your account$/i,
  /^buy again$/i,
  /^track package$/i,
  /^view or edit order$/i,
  /^view order details$/i,
  /copyright/i,
  /all rights reserved/i,
  /^unsubscribe$/i,
  /opt[- ]?out/i,
  /notification[- ]?only/i,
  /please do not reply/i,
  /^orders$/i,
  /^account$/i,
  /^help$/i,
  /^related items$/i,
  /recommended for you/i,
];

function stripUrls(line) {
  return String(line).replace(URL_RE, ' ').trim();
}

function isNoise(line) {
  if (!line) return true;
  return FOOTER_PATTERNS.some((re) => re.test(line));
}

function cleanEmailText(text) {
  if (!text) return '';
  const out = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = stripUrls(raw);
    if (isNoise(line)) continue;
    out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

module.exports = { cleanEmailText, stripUrls };
