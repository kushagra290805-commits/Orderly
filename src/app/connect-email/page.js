'use client';

import { useState, useEffect } from 'react';

const PROVIDERS = [
  { id: 'gmail', name: 'Gmail', icon: '📧', helpUrl: 'https://support.google.com/accounts/answer/185833' },
  { id: 'outlook', name: 'Outlook / Hotmail', icon: '📬', helpUrl: 'https://support.microsoft.com/en-us/office/manage-app-passwords-for-two-step-verification-d6118791-6573-47a3-bdcb-4040ef52c0e5' },
  { id: 'yahoo', name: 'Yahoo Mail', icon: '🟣', helpUrl: 'https://help.yahoo.com/kb/generate-app-password-sln15241.html' },
  { id: 'other', name: 'Other (IMAP)', icon: '⚙️', helpUrl: null },
];

const IMAP_HELP = {
  gmail: 'Go to your Google Account → Security → 2-Step Verification → App passwords → Generate a new app password. Use this 16-character password below.',
  outlook: 'Go to your Microsoft Account → Security → Advanced security options → App passwords → Create a new app password.',
  yahoo: 'Go to Yahoo Account → Security → Two-step verification → Manage app passwords → Generate app password.',
  other: 'You\'ll need to enable IMAP access and generate an app password from your email provider\'s security settings.',
};

// Upper bound on resumable sync requests per click, so a mailbox that keeps
// returning work can never spin indefinitely.
const MAX_SYNC_ROUNDS = 50;

export default function ConnectEmailPage() {
  const [accounts, setAccounts] = useState([]);
  const [provider, setProvider] = useState('gmail');
  const [email, setEmail] = useState('');
  const [appPassword, setAppPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [syncing, setSyncing] = useState(null);
  const [syncResult, setSyncResult] = useState(null);

  useEffect(() => {
    fetchAccounts();
  }, []);

  async function fetchAccounts() {
    try {
      const res = await fetch('/api/email/connect');
      const data = await res.json();
      setAccounts(data.accounts || []);
    } catch (err) {
      console.error('Fetch accounts error:', err);
    }
  }

  async function handleConnect(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      const res = await fetch('/api/email/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, email, appPassword }),
      });
      const data = await res.json();

      if (res.ok) {
        setSuccess(`✅ ${data.account.email} connected successfully!`);
        setEmail('');
        setAppPassword('');
        fetchAccounts();
      } else {
        setError(data.error || 'Failed to connect');
      }
    } catch {
      setError('Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  async function handleSync(accountId) {
    setSyncing(accountId);
    setSyncResult(null);

    const totals = { totalFound: 0, reviewed: 0, rejected: 0, skipped: 0, processed: 0 };
    let cursor = null;

    try {
      // The server processes a bounded batch per request and hands back a cursor.
      // Keep calling until it reports done so a large mailbox still completes.
      for (let round = 0; round < MAX_SYNC_ROUNDS; round++) {
        const res = await fetch('/api/email/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accountId, cursor }),
        });
        const data = await res.json();

        if (!res.ok) {
          setSyncResult({ accountId, ...data });
          return;
        }

        totals.totalFound += data.totalFound || 0;
        totals.reviewed += data.reviewed || 0;
        totals.rejected += data.rejected || 0;
        totals.skipped += data.skipped || 0;
        totals.processed += data.processed || 0;

        if (data.done) {
          setSyncResult({
            accountId,
            ...totals,
            message: `Sync complete! Found ${totals.totalFound} orders (${totals.reviewed} flagged for review, ${totals.rejected} skipped).`,
          });
          fetchAccounts();
          return;
        }

        setSyncResult({
          accountId,
          ...totals,
          message: `Scanning… ${totals.processed} emails checked, ${data.remaining} to go.`,
        });
        cursor = data.cursor;
      }

      setSyncResult({
        accountId,
        ...totals,
        message: `Paused after ${totals.processed} emails. Run sync again to continue.`,
      });
      fetchAccounts();
    } catch {
      setSyncResult({ accountId, error: 'Sync failed' });
    } finally {
      setSyncing(null);
    }
  }

  async function handleDisconnect(accountId) {
    if (!confirm('Disconnect this email account?')) return;
    try {
      await fetch(`/api/email/accounts?id=${accountId}`, { method: 'DELETE' });
      setAccounts(accounts.filter((a) => a.id !== accountId));
    } catch (err) {
      console.error('Disconnect error:', err);
    }
  }

  return (
    <div className="connectEmailPage">
      <h1 className="pageTitle">✉️ Connect Your Email</h1>
      <p className="pageSubtitle">
        We&apos;ll scan your inbox for order confirmations from Amazon, Flipkart, Meesho, Myntra, and more.
        Your password is encrypted and stored securely.
      </p>

      {/* Connect Form */}
      <div className="card">
        <h2 className="cardTitle">Add New Email Account</h2>

        <form onSubmit={handleConnect}>
          {error && <div className="formError">{error}</div>}
          {success && <div className="formSuccess">{success}</div>}

          <div className="formGroup">
            <label className="formLabel">Email Provider</label>
            <div className="providerGrid">
              {PROVIDERS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`providerBtn ${provider === p.id ? 'providerBtnActive' : ''}`}
                  onClick={() => setProvider(p.id)}
                >
                  <span className="providerBtnIcon">{p.icon}</span>
                  <span className="providerBtnName">{p.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="helpBox">
            <strong>📋 How to get your App Password:</strong>
            <p>{IMAP_HELP[provider]}</p>
            {PROVIDERS.find((p) => p.id === provider)?.helpUrl && (
              <a href={PROVIDERS.find((p) => p.id === provider).helpUrl} target="_blank" rel="noreferrer">
                Open guide →
              </a>
            )}
          </div>

          <div className="formRow">
            <div className="formGroup formGroupFlex">
              <label className="formLabel" htmlFor="email">Email Address</label>
              <input
                id="email"
                type="email"
                className="formInput"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={`your.email@${provider === 'gmail' ? 'gmail.com' : provider === 'outlook' ? 'outlook.com' : provider === 'yahoo' ? 'yahoo.com' : 'example.com'}`}
                required
              />
            </div>
            <div className="formGroup formGroupFlex">
              <label className="formLabel" htmlFor="appPassword">App Password</label>
              <input
                id="appPassword"
                type="password"
                className="formInput"
                value={appPassword}
                onChange={(e) => setAppPassword(e.target.value)}
                placeholder="Enter your 16-char app password"
                required
              />
            </div>
          </div>

          <button type="submit" className="btn btnPrimary btnLg" disabled={loading}>
            {loading ? '⏳ Connecting...' : '🔗 Connect & Start Importing'}
          </button>
        </form>
      </div>

      {/* Connected Accounts */}
      {accounts.length > 0 && (
        <div className="card" style={{ marginTop: 'var(--space-lg)' }}>
          <h2 className="cardTitle">Connected Accounts</h2>
          <div className="accountList">
            {accounts.map((acc) => (
              <div key={acc.id} className="accountCard">
                <div className="accountInfo">
                  <span className={`accountProvider accountProvider${acc.provider}`}>
                    {PROVIDERS.find((p) => p.id === acc.provider)?.icon} {acc.provider}
                  </span>
                  <span className="accountEmail">{acc.email}</span>
                  <span className="accountLastSync">
                    Last sync: {acc.lastSyncedAt
                      ? new Date(acc.lastSyncedAt).toLocaleString('en-IN')
                      : 'Never synced'}
                  </span>
                </div>
                <div className="accountActions">
                  {syncResult?.accountId === acc.id && (
                    <span className={syncResult.error ? 'syncError' : 'syncSuccess'}>
                      {syncResult.error || syncResult.message}
                    </span>
                  )}
                  <button
                    className="btn btnPrimary btnSm"
                    disabled={syncing === acc.id}
                    onClick={() => handleSync(acc.id)}
                  >
                    {syncing === acc.id ? '⏳ Syncing...' : '🔄 Sync Now'}
                  </button>
                  <button
                    className="btn btnGhost btnSm"
                    onClick={() => handleDisconnect(acc.id)}
                  >
                    Disconnect
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Supported Platforms */}
      <div className="card" style={{ marginTop: 'var(--space-lg)' }}>
        <h2 className="cardTitle">Supported Platforms</h2>
        <p className="supportedText">
          We detect order emails from these platforms automatically. We also have a generic parser
          that can extract order details from other platforms.
        </p>
        <div className="supportedGrid">
          {['Amazon', 'Flipkart', 'Meesho', 'Myntra', 'Snapdeal', 'Ajio', 'Nykaa', 'CRED'].map((name) => (
            <div key={name} className="supportedChip">✓ {name}</div>
          ))}
          <div className="supportedChip supportedChipOther">+ any platform (generic parser)</div>
        </div>
      </div>
    </div>
  );
}
