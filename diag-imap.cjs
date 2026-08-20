require('@next/env').loadEnvConfig(process.cwd(), { silent: true });
const prisma = require('./src/lib/db');
const { decrypt } = require('./src/lib/encryption');
const { ImapFlow } = require('imapflow');

(async () => {
  const accounts = await prisma.emailAccount.findMany();
  for (const a of accounts) {
    let p;
    try {
      p = decrypt(a.appPassword);
    } catch (e) {
      console.log(JSON.stringify({ email: a.email, decryptError: e.message }));
      continue;
    }

    console.log(JSON.stringify({
      email: a.email,
      provider: a.provider,
      len: p.length,
      trimmedLen: p.trim().length,
      hasWhitespace: /\s/.test(p),
      spaceCount: (p.match(/ /g) || []).length,
      tabCount: (p.match(/\t/g) || []).length,
      newlineCount: (p.match(/\n/g) || []).length,
      looksLikeAppPasswordFormat: /^[a-z]{4}( [a-z]{4}){3}$/.test(p.trim())
    }));

    for (const variant of [{ label: 'stored-as-is', pass: p }, { label: 'trimmed', pass: p.trim() }]) {
      const client = new ImapFlow({
        host: 'imap.gmail.com', port: 993, secure: true,
        auth: { user: a.email, pass: variant.pass },
        logger: false
      });
      try {
        await client.connect();
        console.log('AUTH_OK', variant.label);
        await client.logout();
      } catch (err) {
        console.log('AUTH_FAIL', variant.label, JSON.stringify({
          message: err.message,
          authenticationFailed: err.authenticationFailed,
          responseText: err.responseText,
          serverResponseCode: err.serverResponseCode
        }));
      }
    }
  }
  await prisma.$disconnect();
})().catch((e) => { console.error('DIAG_ERROR', e); process.exit(1); });
