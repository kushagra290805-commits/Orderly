'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

const STATUS_COLORS = {
  Ordered: '#6366f1',
  Shipped: '#f59e0b',
  'Out for Delivery': '#8b5cf6',
  Delivered: '#22c55e',
  'Return Initiated': '#ef4444',
  Refunded: '#64748b',
  'Payment Failed': '#dc2626',
  Cancelled: '#dc2626',
};

const SOURCE_COLORS = {
  email: '#6366f1',
  screenshot: '#8b5cf6',
  manual: '#64748b',
  ocr: '#22c55e',
};

// Upper bound on resumable sync requests per click, so a mailbox that keeps
// returning work can never spin indefinitely.
const MAX_SYNC_ROUNDS = 50;

export default function DashboardPage() {
  const [stats, setStats] = useState(null);
  const [recentOrders, setRecentOrders] = useState([]);
  const [platforms, setPlatforms] = useState([]);
  const [emailAccounts, setEmailAccounts] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchDashboardData();
  }, []);

  async function fetchDashboardData() {
    try {
      const [ordersRes, platformsRes, accountsRes, analyticsRes] = await Promise.all([
        fetch('/api/orders?limit=10'),
        fetch('/api/platforms'),
        fetch('/api/email/connect'),
        fetch('/api/analytics/spending?months=12'),
      ]);

      const ordersData = await ordersRes.json();
      const platformsData = await platformsRes.json();
      const accountsData = await accountsRes.json();
      const analyticsData = await analyticsRes.json();

      setRecentOrders(ordersData.orders || []);
      setPlatforms(platformsData.platforms || []);
      setEmailAccounts(accountsData.accounts || []);
      setStats(analyticsData);
    } catch (err) {
      console.error('Dashboard fetch error:', err);
    } finally {
      setLoading(false);
    }
  }

  async function handleSync(accountId) {
    setSyncing(true);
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
          setSyncResult(data);
          return;
        }

        totals.totalFound += data.totalFound || 0;
        totals.reviewed += data.reviewed || 0;
        totals.rejected += data.rejected || 0;
        totals.skipped += data.skipped || 0;
        totals.processed += data.processed || 0;

        if (data.done) {
          setSyncResult({
            ...totals,
            message: `Sync complete! Found ${totals.totalFound} orders (${totals.reviewed} flagged for review, ${totals.rejected} skipped).`,
          });
          fetchDashboardData();
          return;
        }

        setSyncResult({
          ...totals,
          message: `Scanning… ${totals.processed} emails checked, ${data.remaining} to go.`,
        });
        cursor = data.cursor;
      }

      setSyncResult({
        ...totals,
        message: `Paused after ${totals.processed} emails. Run sync again to continue.`,
      });
      fetchDashboardData();
    } catch (err) {
      setSyncResult({ error: 'Sync failed. Try again.' });
    } finally {
      setSyncing(false);
    }
  }

  function formatDate(date) {
    if (!date) return '—';
    return new Date(date).toLocaleDateString('en-IN', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
  }

  function formatCurrency(amount) {
    const num = parseFloat(amount || 0);
    return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  }

  function orderTotal(order) {
    return (order.items || []).reduce(
      (sum, it) => sum + (Number(it.unitPrice) || 0) * (it.quantity || 1),
      0,
    );
  }

  function placedDate(order) {
    const dated = (order.events || []).filter((e) => e.eventDate);
    return dated.length ? dated[0].eventDate : order.createdAt;
  }

  const hasEmailAccounts = emailAccounts.length > 0;

  if (loading) {
    return <div className="loading"><div className="spinner" /></div>;
  }

  return (
    <div className="dashboard">
      {/* Setup Prompt */}
      {!hasEmailAccounts && (
        <div className="setupBanner">
          <div className="setupBannerContent">
            <div className="setupBannerText">
              <h2>📧 Connect your email to auto-import orders</h2>
              <p>
                Link your Gmail, Outlook, or Yahoo account and we&apos;ll automatically
                find all your order confirmations from Amazon, Flipkart, Meesho, Myntra, and more.
              </p>
            </div>
            <Link href="/connect-email" className="btn btnPrimary btnLg">
              Connect Email →
            </Link>
          </div>
        </div>
      )}

      {/* Sync Status */}
      {syncResult && (
        <div className={`syncResult ${syncResult.error ? 'syncResultError' : 'syncResultSuccess'}`}>
          {syncResult.error
            ? `⚠️ ${syncResult.error}`
            : `✅ ${syncResult.message}`
          }
          <button className="syncResultClose" onClick={() => setSyncResult(null)}>✕</button>
        </div>
      )}

      {/* Stats Cards */}
      <div className="statsGrid">
        <div className="statCard">
          <div className="statIcon">📦</div>
          <div className="statInfo">
            <span className="statValue">{stats?.totalOrders || 0}</span>
            <span className="statLabel">Total Orders</span>
          </div>
        </div>
        <div className="statCard">
          <div className="statIcon">💰</div>
          <div className="statInfo">
            <span className="statValue">{formatCurrency(stats?.totalSpending)}</span>
            <span className="statLabel">Total Spending</span>
          </div>
        </div>
        <div className="statCard">
          <div className="statIcon">📊</div>
          <div className="statInfo">
            <span className="statValue">{formatCurrency(stats?.avgOrderValue)}</span>
            <span className="statLabel">Avg. Order Value</span>
          </div>
        </div>
        <div className="statCard">
          <div className="statIcon">✉️</div>
          <div className="statInfo">
            <span className="statValue">{emailAccounts.length}</span>
            <span className="statLabel">Emails Connected</span>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="quickActions">
        <h3 className="sectionTitle">Quick Actions</h3>
        <div className="quickActionsGrid">
          {emailAccounts.map((account) => (
            <button
              key={account.id}
              className="btn btnPrimary"
              disabled={syncing}
              onClick={() => handleSync(account.id)}
            >
              {syncing ? '⏳ Syncing...' : '🔄 Sync ' + account.email}
            </button>
          ))}
          <Link href="/upload-receipt" className="btn btnSuccess">
            📷 Upload Receipt
          </Link>
          <Link href="/connect-email" className="btn btnSecondary">
            ✉️ {hasEmailAccounts ? 'Add More Emails' : 'Connect Email'}
          </Link>
        </div>
      </div>

      {/* Two column layout */}
      <div className="dashboardGrid">
        {/* Recent Orders */}
        <div className="card">
          <div className="cardHeader">
            <h3 className="sectionTitle">Recent Orders</h3>
            <Link href="/orders" className="btn btnGhost btnSm">View All →</Link>
          </div>

          {recentOrders.length === 0 ? (
            <div className="emptyState">
              <div className="emptyStateIcon">📭</div>
              <h3 className="emptyStateTitle">No orders yet</h3>
              <p className="emptyStateText">
                Connect your email or upload a receipt to start tracking orders.
              </p>
              <div className="emptyStateActions">
                <Link href="/connect-email" className="btn btnPrimary">Connect Email</Link>
                <Link href="/upload-receipt" className="btn btnSecondary">Upload Receipt</Link>
              </div>
            </div>
          ) : (
            <div className="ordersList">
              {recentOrders.map((order) => {
                const color = STATUS_COLORS[order.currentStatus] || '#6366f1';
                return (
                  <Link href={`/orders/${order.id}`} key={order.id} className="orderRow">
                    <div className="orderRowLeft">
                      <div
                        className="platformDot"
                        style={{ backgroundColor: color }}
                      />
                      <div>
                        <div className="orderRowPlatform">{order.platform || 'Unknown'}</div>
                        <div className="orderRowItems">
                          {order.items?.[0]?.itemName || 'Order'}{order.items?.length > 1 ? ` +${order.items.length - 1} more` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="orderRowRight">
                      <div className="orderRowDate">{formatDate(placedDate(order))}</div>
                      <div className="orderRowAmount">{formatCurrency(orderTotal(order))}</div>
                      {order.currentStatus ? (
                        <span className="badge" style={{ background: color + '15', color }}>
                          {order.currentStatus}
                        </span>
                      ) : (
                        <span className="orderRowDate">—</span>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Spending by Platform */}
        <div className="card">
          <div className="cardHeader">
            <h3 className="sectionTitle">Spending by Platform</h3>
          </div>

          {(!stats?.spendingByPlatform || stats.spendingByPlatform.length === 0) ? (
            <div className="emptyState">
              <div className="emptyStateIcon">📊</div>
              <p className="emptyStateText">No spending data yet.</p>
            </div>
          ) : (
            <div className="platformChart">
              {stats.spendingByPlatform.map((p) => {
                const maxTotal = Math.max(...stats.spendingByPlatform.map((s) => s.total));
                const pct = maxTotal > 0 ? (p.total / maxTotal) * 100 : 0;

                return (
                  <div key={p.platformId} className="platformChartRow">
                    <div className="platformChartLabel">{p.platform}</div>
                    <div className="platformChartBarBg">
                      <div
                        className="platformChartBar"
                        style={{ width: `${pct}%`, backgroundColor: p.color }}
                      />
                    </div>
                    <div className="platformChartValue">{formatCurrency(p.total)}</div>
                    <div className="platformChartCount">{p.count} orders</div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Source breakdown */}
          {stats?.sourceBreakdown && stats.sourceBreakdown.length > 0 && (
            <div className="sourceBreakdown">
              <h4 className="sectionSubtitle">Data Sources</h4>
              <div className="sourceChips">
                {stats.sourceBreakdown.map((s) => {
                  const source = s.source || 'unknown';
                  const color = SOURCE_COLORS[source] || '#64748b';
                  return (
                    <div key={source} className="badge" style={{ background: color + '15', color }}>
                      {source}: {s.count}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Connected emails */}
      {hasEmailAccounts && (
        <div className="card" style={{ marginTop: 'var(--space-md)' }}>
          <div className="cardHeader">
            <h3 className="sectionTitle">Connected Email Accounts</h3>
          </div>
          <div className="emailList">
            {emailAccounts.map((acc) => (
              <div key={acc.id} className="emailRow">
                <div className="emailInfo">
                  <span className="emailProvider">{acc.provider}</span>
                  <span className="emailAddr">{acc.email}</span>
                </div>
                <div className="emailSync">
                  Last sync: {acc.lastSyncedAt ? formatDate(acc.lastSyncedAt) : 'Never'}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
