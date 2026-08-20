'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

const STATUSES = [
  'Ordered',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Return Initiated',
  'Refunded',
  'Payment Failed',
  'Cancelled',
];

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

function orderSource(order) {
  const sources = [...new Set((order.events || []).map((e) => e.source).filter(Boolean))];
  return sources.length ? sources.join(', ') : '—';
}

export default function OrdersPage() {
  const [orders, setOrders] = useState([]);
  const [platforms, setPlatforms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    platform: '',
    status: '',
    source: '',
    search: '',
  });
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [deleting, setDeleting] = useState(null);

  useEffect(() => {
    fetchOrders();
  }, [filters, pagination.page]);

  async function fetchOrders() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', pagination.page);
      params.set('limit', '20');
      if (filters.platform) params.set('platform', filters.platform);
      if (filters.status) params.set('status', filters.status);
      if (filters.source) params.set('source', filters.source);
      if (filters.search) params.set('search', filters.search);

      const res = await fetch(`/api/orders?${params}`);
      const data = await res.json();
      setOrders(data.orders || []);
      setPlatforms(data.platforms || []);
      setPagination({
        page: data.pagination?.page || 1,
        totalPages: data.pagination?.totalPages || 1,
        total: data.pagination?.total || 0,
      });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(e, orderId) {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm('Delete this order?')) return;

    setDeleting(orderId);
    try {
      await fetch(`/api/orders/${orderId}`, { method: 'DELETE' });
      setOrders(orders.filter((o) => o.id !== orderId));
      setPagination((p) => ({ ...p, total: p.total - 1 }));
    } catch (err) {
      console.error(err);
    } finally {
      setDeleting(null);
    }
  }

  function formatDate(date) {
    return new Date(date).toLocaleDateString('en-IN', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
  }

  function formatCurrency(amount) {
    return `₹${parseFloat(amount || 0).toLocaleString('en-IN')}`;
  }

  return (
    <div className="ordersPage">
      <div className="ordersHeader">
        <div>
          <h1 className="pageTitle">📦 All Orders</h1>
          <p className="pageSubtitle">{pagination.total} orders found</p>
        </div>
        <div className="ordersHeaderActions">
          <Link href="/connect-email" className="btn btnPrimary btnSm">✉️ Sync Email</Link>
          <Link href="/upload-receipt" className="btn btnSuccess btnSm">📷 Upload Receipt</Link>
        </div>
      </div>

      {/* Filters */}
      <div className="filtersBar">
        <input
          type="text"
          className="formInput searchInput"
          placeholder="🔍 Search products..."
          value={filters.search}
          onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
        />
        <select
          className="formSelect"
          value={filters.platform}
          onChange={(e) => setFilters((f) => ({ ...f, platform: e.target.value }))}
        >
          <option value="">All Platforms</option>
          {platforms.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
        <select
          className="formSelect"
          value={filters.status}
          onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
        >
          <option value="">All Status</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select
          className="formSelect"
          value={filters.source}
          onChange={(e) => setFilters((f) => ({ ...f, source: e.target.value }))}
        >
          <option value="">All Sources</option>
          <option value="email">📧 Email</option>
          <option value="ocr">📷 OCR</option>
          <option value="manual">✏️ Manual</option>
        </select>
      </div>

      {/* Orders Table */}
      {loading ? (
        <div className="loading"><div className="spinner" /></div>
      ) : orders.length === 0 ? (
        <div className="card emptyState">
          <div className="emptyStateIcon">📭</div>
          <h3 className="emptyStateTitle">No orders found</h3>
          <p className="emptyStateText">
            {filters.platform || filters.search
              ? 'Try adjusting your filters.'
              : 'Connect your email or upload a receipt to start.'}
          </p>
        </div>
      ) : (
        <div className="card ordersTableCard">
          <div className="ordersTableWrapper">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Platform</th>
                  <th>Items</th>
                  <th>Order #</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Source</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => {
                  const color = STATUS_COLORS[order.currentStatus] || '#6366f1';
                  const source = orderSource(order);
                  return (
                    <tr key={order.id}>
                      <td>
                        <Link href={`/orders/${order.id}`} className="orderLink">
                          {formatDate(placedDate(order))}
                        </Link>
                      </td>
                      <td>
                        <div className="platformBadge" style={{ background: color + '15', color }}>
                          <div className="platformDot" style={{ backgroundColor: color }} />
                          {order.platform || 'Unknown'}
                        </div>
                      </td>
                      <td>
                        <span className="itemPreview">
                          {order.items?.[0]?.itemName || '—'}
                          {order.items?.length > 1 && ` (+${order.items.length - 1})`}
                        </span>
                      </td>
                      <td><span className="orderNum">{order.orderNumber}</span></td>
                      <td><strong>{formatCurrency(orderTotal(order))}</strong></td>
                      <td>
                        {order.currentStatus ? (
                          <span className="badge" style={{ background: color + '15', color }}>
                            {order.currentStatus}
                          </span>
                        ) : (
                          <span className="orderNum">—</span>
                        )}
                      </td>
                      <td><span className="orderNum">{source}</span></td>
                      <td>
                        <button
                          className="btn btnGhost btnSm deleteBtn"
                          onClick={(e) => handleDelete(e, order.id)}
                          disabled={deleting === order.id}
                          title="Delete"
                        >
                          {deleting === order.id ? '⏳' : '🗑️'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="pagination">
              <button
                className="btn btnSecondary btnSm"
                disabled={pagination.page <= 1}
                onClick={() => setPagination((p) => ({ ...p, page: p.page - 1 }))}
              >
                ← Previous
              </button>
              <span className="paginationInfo">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                className="btn btnSecondary btnSm"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPagination((p) => ({ ...p, page: p.page + 1 }))}
              >
                Next →
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
