'use client';

import { useState, useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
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

const STATUS_OPTIONS = [
  'Ordered',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Return Initiated',
  'Refunded',
  'Payment Failed',
  'Cancelled',
];

const inputStyle = {
  width: '100%',
  padding: 'var(--space-sm) var(--space-md)',
  borderRadius: 'var(--radius-md)',
  border: '1px solid var(--color-border-light)',
  background: 'var(--color-bg)',
  color: 'var(--color-text)',
  fontSize: '0.9375rem',
};

function buildDraft(order) {
  return {
    platform: order.platform || '',
    deliveryAddress: order.deliveryAddress || '',
    currentStatus: order.currentStatus || '',
    items: (order.items || []).map((it) => ({
      id: it.id,
      itemName: it.itemName || '',
      quantity: it.quantity ?? 1,
      unitPrice: it.unitPrice != null ? Number(it.unitPrice) : '',
    })),
  };
}

function EditMark({ show }) {
  if (!show) return null;
  return (
    <span title="Manually edited" style={{ color: '#f59e0b', marginLeft: 6, fontWeight: 700 }}>
      &#9998;
    </span>
  );
}

export default function OrderDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const tempIdRef = useRef(0);

  useEffect(() => {
    if (id) fetchOrder();
  }, [id]);

  async function fetchOrder() {
    try {
      const res = await fetch(`/api/orders/${id}`);
      if (res.ok) {
        const data = await res.json();
        setOrder(data.order);
      } else {
        setError('Order not found');
      }
    } catch {
      setError('Failed to load order');
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete() {
    if (!confirm('Delete this order permanently?')) return;
    try {
      await fetch(`/api/orders/${id}`, { method: 'DELETE' });
      router.push('/orders');
    } catch (err) {
      console.error(err);
    }
  }

  function startEdit() {
    setDraft(buildDraft(order));
    setError('');
    setEditing(true);
  }

  function cancelEdit() {
    setEditing(false);
    setDraft(null);
  }

  function updateField(key, value) {
    setDraft((d) => ({ ...d, [key]: value }));
  }

  function updateItem(itemId, key, value) {
    setDraft((d) => ({
      ...d,
      items: d.items.map((it) => (it.id === itemId ? { ...it, [key]: value } : it)),
    }));
  }

  function addItem() {
    tempIdRef.current += 1;
    const tempId = `__new_${tempIdRef.current}`;
    setDraft((d) => ({
      ...d,
      items: [...d.items, { id: tempId, itemName: '', quantity: 1, unitPrice: '' }],
    }));
  }

  function removeItem(itemId) {
    setDraft((d) => ({
      ...d,
      items: d.items.filter((it) => it.id !== itemId),
    }));
  }

  async function handleSave() {
    setSaving(true);
    setError('');
    try {
      const payload = {
        platform: draft.platform,
        deliveryAddress: draft.deliveryAddress,
        currentStatus: draft.currentStatus,
        items: draft.items.map((it) => ({
          id: it.id,
          itemName: it.itemName,
          quantity: it.quantity === '' ? null : Number(it.quantity),
          unitPrice: it.unitPrice === '' ? null : Number(it.unitPrice),
        })),
      };
      const res = await fetch(`/api/orders/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        setOrder(data.order);
        setEditing(false);
        setDraft(null);
      } else {
        setError('Failed to save changes');
      }
    } catch {
      setError('Failed to save changes');
    } finally {
      setSaving(false);
    }
  }

  function formatDate(date) {
    return new Date(date).toLocaleDateString('en-IN', {
      day: 'numeric', month: 'long', year: 'numeric',
    });
  }

  function formatCurrency(amount) {
    return `₹${parseFloat(amount || 0).toLocaleString('en-IN')}`;
  }

  if (loading) return <div className="loading"><div className="spinner" /></div>;
  if (error && !order) return <div className="emptyState"><h2>{error}</h2></div>;

  const color = STATUS_COLORS[order.currentStatus] || '#6366f1';
  const items = order.items || [];
  const events = order.events || [];
  const total = items.reduce(
    (sum, it) => sum + (Number(it.unitPrice) || 0) * (it.quantity || 1),
    0,
  );
  const manualEdits = order.manualEdits || [];
  const draftItems = draft ? draft.items : [];
  const draftTotal = draftItems.reduce(
    (sum, it) => sum + (Number(it.unitPrice) || 0) * (Number(it.quantity) || 1),
    0,
  );

  return (
    <div style={{ maxWidth: 700, margin: '0 auto' }}>
      <Link href="/orders" className="btn btnGhost btnSm" style={{ marginBottom: 'var(--space-md)' }}>
        ← Back to Orders
      </Link>

      <div className="card" style={{ borderColor: color + '40' }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 'var(--space-md)' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {editing ? (
              <div style={{ marginBottom: 'var(--space-sm)' }}>
                <label style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }}>Platform</label>
                <input
                  style={inputStyle}
                  value={draft.platform}
                  onChange={(e) => updateField('platform', e.target.value)}
                />
              </div>
            ) : (
              <div className="platformBadge" style={{ background: color + '15', color, marginBottom: 'var(--space-sm)' }}>
                <div className="platformDot" style={{ backgroundColor: color }} />
                {order.platform || 'Unknown'}
                <EditMark show={manualEdits.includes('platform')} />
              </div>
            )}

            <h1 style={{ fontSize: '1.375rem', fontWeight: 700, marginBottom: 'var(--space-xs)' }}>
              Order #{order.orderNumber}
            </h1>
            {editing && (
              <div style={{ color: 'var(--color-text-muted)', fontSize: '0.8125rem', marginBottom: 'var(--space-xs)' }}>
                Order ID is read-only and cannot be changed.
              </div>
            )}
            <div style={{ color: 'var(--color-text-secondary)', fontSize: '0.9375rem' }}>
              Placed on {formatDate(placedDate(order))}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-sm)' }}>
            {editing ? (
              <div style={{ minWidth: 160 }}>
                <label style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }}>Status</label>
                <select
                  style={inputStyle}
                  value={draft.currentStatus}
                  onChange={(e) => updateField('currentStatus', e.target.value)}
                >
                  <option value="">No status</option>
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            ) : order.currentStatus ? (
              <span className="badge" style={{ background: color + '15', color }}>
                {order.currentStatus}
                <EditMark show={manualEdits.includes('currentStatus')} />
              </span>
            ) : (
              <span className="orderNum">No status</span>
            )}
          </div>
        </div>

        {editing ? (
          <div style={{ marginTop: 'var(--space-md)' }}>
            <label style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }}>Delivery address</label>
            <textarea
              rows={2}
              style={{ ...inputStyle, resize: 'vertical' }}
              value={draft.deliveryAddress}
              onChange={(e) => updateField('deliveryAddress', e.target.value)}
            />
          </div>
        ) : order.deliveryAddress ? (
          <div style={{
            marginTop: 'var(--space-md)',
            padding: 'var(--space-sm) var(--space-md)',
            background: 'var(--color-bg)',
            borderRadius: 'var(--radius-md)',
            fontSize: '0.875rem',
          }}>
            <span style={{ fontWeight: 600 }}>📍 Delivering to: </span>
            <span style={{ color: 'var(--color-text-secondary)' }}>{order.deliveryAddress}</span>
            <EditMark show={manualEdits.includes('deliveryAddress')} />
          </div>
        ) : null}

        {/* Divider */}
        <div style={{ height: 1, background: 'var(--color-border-light)', margin: 'var(--space-lg) 0' }} />

        {/* Items */}
        <h3 style={{ fontWeight: 600, marginBottom: 'var(--space-md)', fontSize: '1rem' }}>
          Items ({editing ? draftItems.length : items.length})
        </h3>

        {editing ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
            {draftItems.map((item) => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 'var(--space-sm)',
                  padding: 'var(--space-md)',
                  background: 'var(--color-bg)',
                  borderRadius: 'var(--radius-md)',
                }}
              >
                <input
                  style={inputStyle}
                  placeholder="Item name"
                  value={item.itemName}
                  onChange={(e) => updateItem(item.id, 'itemName', e.target.value)}
                />
                <div style={{ display: 'flex', gap: 'var(--space-sm)' }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }}>Quantity</label>
                    <input
                      type="number"
                      min="1"
                      style={inputStyle}
                      value={item.quantity}
                      onChange={(e) => updateItem(item.id, 'quantity', e.target.value === '' ? '' : Number(e.target.value))}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }}>Unit price (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      style={inputStyle}
                      value={item.unitPrice}
                      onChange={(e) => updateItem(item.id, 'unitPrice', e.target.value === '' ? '' : Number(e.target.value))}
                    />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                    <button className="btn btnGhost btnSm" onClick={() => removeItem(item.id)}>
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            ))}
            <button className="btn btnGhost btnSm" onClick={addItem} style={{ alignSelf: 'flex-start' }}>
              + Add item
            </button>
          </div>
        ) : items.length === 0 ? (
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9375rem' }}>No item details available.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
            {items.map((item) => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: 'var(--space-md)',
                  background: 'var(--color-bg)',
                  borderRadius: 'var(--radius-md)',
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 500, marginBottom: 2 }}>
                    {item.itemName}
                    <EditMark show={item.manuallyEdited} />
                  </div>
                  <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }}>
                    Qty: {item.quantity ?? 1}
                  </div>
                </div>
                <div style={{ fontWeight: 600, flexShrink: 0, marginLeft: 'var(--space-md)' }}>
                  {formatCurrency(item.unitPrice)}
                  {(item.quantity || 1) > 1 && (
                    <span style={{ fontWeight: 400, color: 'var(--color-text-muted)', fontSize: '0.8125rem' }}>
                      {' '}({formatCurrency(Number(item.unitPrice || 0) * (item.quantity || 1))} total)
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Divider */}
        <div style={{ height: 1, background: 'var(--color-border-light)', margin: 'var(--space-lg) 0' }} />

        {/* Total */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 'var(--space-md)' }}>
          <span style={{ fontSize: '1.125rem', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
            Total
          </span>
          <span style={{ fontSize: '1.5rem', fontWeight: 700, color }}>
            {formatCurrency(editing ? draftTotal : total)}
          </span>
        </div>

        {/* Divider */}
        <div style={{ height: 1, background: 'var(--color-border-light)', margin: 'var(--space-lg) 0' }} />

        {/* Timeline */}
        <h3 style={{ fontWeight: 600, marginBottom: 'var(--space-md)', fontSize: '1rem' }}>
          Timeline ({events.length})
        </h3>

        {events.length === 0 ? (
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9375rem' }}>No status events recorded.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
            {[...events].reverse().map((ev) => {
              const evColor = STATUS_COLORS[ev.status] || '#6366f1';
              return (
                <details
                  key={ev.id}
                  style={{
                    border: `1px solid var(--color-border-light)`,
                    borderLeft: `4px solid ${evColor}`,
                    borderRadius: 'var(--radius-md)',
                    padding: 'var(--space-sm) var(--space-md)',
                    background: 'var(--color-bg)',
                  }}
                >
                  <summary style={{ cursor: 'pointer', fontWeight: 600, display: 'flex', justifyContent: 'space-between', gap: 'var(--space-md)' }}>
                    <span style={{ color: evColor }}>{ev.status}</span>
                    <span style={{ fontWeight: 400, color: 'var(--color-text-muted)', fontSize: '0.8125rem' }}>
                      {ev.eventDate ? formatDate(ev.eventDate) : '—'}
                    </span>
                  </summary>
                  <div style={{ marginTop: 'var(--space-sm)', fontSize: '0.8125rem', color: 'var(--color-text-secondary)' }}>
                    <div>Source: {ev.source}</div>
                    {ev.sourceRef && <div style={{ wordBreak: 'break-all' }}>Ref: {ev.sourceRef}</div>}
                    {ev.rawExtract && (
                      <pre style={{
                        marginTop: 'var(--space-sm)',
                        padding: 'var(--space-sm)',
                        background: 'var(--color-border-light)',
                        borderRadius: 'var(--radius-sm)',
                        overflow: 'auto',
                        fontSize: '0.75rem',
                      }}>
                        {JSON.stringify(ev.rawExtract, null, 2)}
                      </pre>
                    )}
                  </div>
                </details>
              );
            })}
          </div>
        )}

        {/* Actions */}
        <div style={{
          marginTop: 'var(--space-lg)',
          display: 'flex',
          gap: 'var(--space-sm)',
          justifyContent: 'flex-end',
        }}>
          {error && <span style={{ color: '#dc2626', fontSize: '0.875rem', alignSelf: 'center' }}>{error}</span>}
          {editing ? (
            <>
              <button className="btn btnGhost btnSm" onClick={cancelEdit} disabled={saving}>
                Cancel
              </button>
              <button className="btn btnSm" onClick={handleSave} disabled={saving}>
                {saving ? 'Saving…' : 'Save changes'}
              </button>
            </>
          ) : (
            <>
              <button className="btn btnSm" onClick={startEdit}>
                ✎ Edit
              </button>
              <button className="btn btnDanger btnSm" onClick={handleDelete}>
                🗑️ Delete Order
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function placedDate(order) {
  const dated = (order.events || []).filter((e) => e.eventDate);
  return dated.length ? dated[0].eventDate : order.createdAt;
}
