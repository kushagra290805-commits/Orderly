const { simpleParser } = require('mailparser');

// Parse raw RFC822 email source into readable parts. Prefers the plain-text
// body and falls back to a rough HTML strip when no plain-text part exists.
async function emailToParts(rawSource) {
  if (!rawSource) return { text: '', html: '', subject: '', date: null };

  const source = Buffer.isBuffer(rawSource) ? rawSource : Buffer.from(String(rawSource));
  const mail = await simpleParser(source);

  let text = '';
  if (typeof mail.text === 'string' && mail.text.trim()) {
    text = mail.text;
  } else if (typeof mail.html === 'string') {
    text = mail.html
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&#x27;|&#39;/gi, "'")
      .replace(/&quot;/gi, '"')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/\s+/g, ' ');
  }

  return {
    text: text.trim(),
    html: typeof mail.html === 'string' ? mail.html : '',
    subject: mail.subject || '',
    date: mail.date ? new Date(mail.date) : null,
    messageId: mail.messageId || null,
  };
}

module.exports = { emailToParts };
