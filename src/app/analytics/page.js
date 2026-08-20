'use client';

import { useState, useEffect } from 'react';

const MONTH_RANGES = [
  { label: 'Last 3 months', value: 3 },
  { label: 'Last 6 months', value: 6 },
  { label: 'Last 12 months', value: 12 },
  { label: 'All time', value: 60 },
];

export default function AnalyticsPage() {
  const [data, setData] = useState(null);
  const [months, setMonths] = useState(12);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAnalytics();
  }, [months]);

  async function fetchAnalytics() {
    setLoading(true);
    try {
      const res = await fetch(`/api/analytics/spending?months=${months}`);
      const d = await res.json();
      setData(d);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  function formatCurrency(amount) {
    return `₹${parseFloat(amount || 0).toLocaleString('en-IN')}`;
  }

  if (loading) return <div className="loading"><div className="spinner" /></div>;
  if (!data) return <div className="emptyState"><p>No data available</p></div>;

  const maxPlatformTotal = Math.max(...(data.spendingByPlatform || []).map((s) => s.total), 1);
  const maxMonthlyTotal = Math.max(...(data.monthlySpending || []).map((m) => m.total), 1);
  const totalStatusCount = (data.statusBreakdown || []).reduce((s, b) => s + b.count, 0);

  return (
    <div className="analyticsPage">
      <div className="analyticsHeader">
        <div>
          <h1 className="pageTitle">📈 Analytics</h1>
          <p className="pageSubtitle">Your spending insights and order breakdown</p>
        </div>
        <div className="rangeSelector">
          {MONTH_RANGES.map((r) => (
            <button
              key={r.value}
              className={`rangeBtn ${months === r.value ? 'rangeBtnActive' : ''}`}
              onClick={() => setMonths(r.value)}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* Overview Cards */}
      <div className="statsGrid">
        <div className="statCard">
          <div className="statValue">{formatCurrency(data.totalSpending)}</div>
          <div className="statLabel">Total Spending</div>
        </div>
        <div className="statCard">
          <div className="statValue">{data.totalOrders}</div>
          <div className="statLabel">Total Orders</div>
        </div>
        <div className="statCard">
          <div className="statValue">{formatCurrency(data.avgOrderValue)}</div>
          <div className="statLabel">Avg. Order Value</div>
        </div>
      </div>

      <div className="analyticsGrid">
        {/* Spending by Platform */}
        <div className="card">
          <h2 className="cardTitle">Spending by Platform</h2>
          {(!data.spendingByPlatform || data.spendingByPlatform.length === 0) ? (
            <div className="emptyState"><p>No data yet</p></div>
          ) : (
            <div className="barChart">
              {data.spendingByPlatform.map((p) => (
                <div key={p.platformId} className="barRow">
                  <div className="barLabel">{p.platform}</div>
                  <div className="barTrack">
                    <div
                      className="barFill"
                      style={{
                        width: `${(p.total / maxPlatformTotal) * 100}%`,
                        backgroundColor: p.color,
                      }}
                    />
                  </div>
                  <div className="barValue">{formatCurrency(p.total)}</div>
                  <div className="barCount">{p.count}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Status Breakdown */}
        <div className="card">
          <h2 className="cardTitle">Order Status</h2>
          {(!data.statusBreakdown || data.statusBreakdown.length === 0) ? (
            <div className="emptyState"><p>No data yet</p></div>
          ) : (
            <div className="statusChart">
              {/* Visual bar */}
              <div className="statusBar">
                {data.statusBreakdown.map((s) => (
                  <div
                    key={s.status}
                    className={`statusBarSegment statusBar${s.status}`}
                    style={{ flex: s.count }}
                    title={`${s.status}: ${s.count} (${Math.round((s.count / totalStatusCount) * 100)}%)`}
                  />
                ))}
              </div>
              <div className="statusLegend">
                {data.statusBreakdown.map((s) => (
                  <div key={s.status} className="statusLegendItem">
                    <div className={`statusDot statusDot${s.status}`} />
                    <span className="statusName">{s.status}</span>
                    <span className="statusCount">{s.count}</span>
                    <span className="statusPct">{Math.round((s.count / totalStatusCount) * 100)}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Source Breakdown */}
          {data.sourceBreakdown && data.sourceBreakdown.length > 0 && (
            <>
              <h2 className="cardTitle" style={{ marginTop: 'var(--space-lg)' }}>Data Sources</h2>
              <div className="sourceChart">
                {data.sourceBreakdown.map((s) => (
                  <div key={s.source} className="sourceRow">
                    <span className={`badge badge${s.source.charAt(0).toUpperCase() + s.source.slice(1)}`}>
                      {s.source}
                    </span>
                    <span className="sourceCount">{s.count} orders</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Monthly Trend */}
      <div className="card" style={{ marginTop: 'var(--space-md)' }}>
        <h2 className="cardTitle">Monthly Spending Trend</h2>
        {(!data.monthlySpending || data.monthlySpending.length === 0) ? (
          <div className="emptyState"><p>No monthly data yet</p></div>
        ) : (
          <div className="trendChart">
            {[...data.monthlySpending].reverse().map((m) => {
              const pct = (m.total / maxMonthlyTotal) * 100;
              return (
                <div key={m.month} className="trendBar">
                  <div className="trendBarFill" style={{ height: `${Math.max(pct, 2)}%` }}>
                    <span className="trendBarValue">
                      {m.total >= 1000 ? `${(m.total / 1000).toFixed(1)}k` : m.total}
                    </span>
                  </div>
                  <div className="trendBarLabel">
                    {new Date(m.month).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
