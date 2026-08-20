'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

export default function AddOrderPage() {
  const [platforms, setPlatforms] = useState([]);
  const [form, setForm] = useState({
    platformId: '',
    orderNumber: '',
    orderDate: '',
    status: 'delivered',
    items: [{ productName: '', price: '', quantity: '1' }],
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    fetch('/api/platforms')
      .then((r) => r.json())
      .then((d) => setPlatforms(d.platforms || []))
      .catch(console.error);
  }, []);

  function updateField(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function updateItem(index, field, value) {
    setForm((f) => {
      const items = [...f.items];
      items[index] = { ...items[index], [field]: value };
      return { ...f, items };
    });
  }

  function addItem() {
    setForm((f) => ({ ...f, items: [...f.items, { productName: '', price: '', quantity: '1' }] }));
  }

  function removeItem(index) {
    if (form.items.length <= 1) return;
    setForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== index) }));
  }

  function getTotal() {
    return form.items.reduce((sum, item) => sum + (parseFloat(item.price) || 0) * (parseInt(item.quantity) || 1), 0);
  }

  // Auto-suggest platform from order number
  function handleOrderNumberChange(value) {
    updateField('orderNumber', value);

    if (value.match(/^\d{3}-\d{7}-\d{7}$/)) {
      const amazon = platforms.find((p) => p.name === 'Amazon');
      if (amazon) updateField('platformId', amazon.id);
    } else if (value.match(/^OD\d{12,18}$/)) {
      const flipkart = platforms.find((p) => p.name === 'Flipkart');
      if (flipkart) updateField('platformId', flipkart.id);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    const items = form.items
      .filter((i) => i.productName.trim() && parseFloat(i.price) > 0)
      .map((i) => ({
        productName: i.productName,
        price: parseFloat(i.price),
        quantity: parseInt(i.quantity) || 1,
      }));

    if (items.length === 0) {
      setError('Add at least one item with a name and price.');
      setLoading(false);
      return;
    }

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platformId: form.platformId,
          orderNumber: form.orderNumber || `MANUAL-${Date.now()}`,
          orderDate: form.orderDate || new Date().toISOString(),
          status: form.status,
          source: 'manual',
          totalAmount: getTotal(),
          items,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setSuccess('✅ Order saved!');
        setForm({
          platformId: '',
          orderNumber: '',
          orderDate: '',
          status: 'delivered',
          items: [{ productName: '', price: '', quantity: '1' }],
        });
      } else {
        setError(data.error || 'Failed to save');
      }
    } catch {
      setError('Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="addOrderPage">
      <Link href="/orders" className="btn btnGhost btnSm" style={{ marginBottom: 'var(--space-sm)', display: 'inline-block' }}>
        ← Back to Orders
      </Link>
      <h1 className="pageTitle">✏️ Add Order Manually</h1>
      <p className="pageSubtitle">
        Use this form to manually add an order. For automatic extraction,
        <Link href="/connect-email"> connect your email</Link> or
        <Link href="/upload-receipt"> upload a receipt</Link>.
      </p>

      <form onSubmit={handleSubmit}>
        {error && <div className="formError">{error}</div>}
        {success && <div className="formSuccess">{success}</div>}

        <div className="card">
          <h2 className="cardTitle">Order Details</h2>

          <div className="formRow">
            <div className="formGroup">
              <label className="formLabel">Platform *</label>
              <select
                className="formSelect"
                value={form.platformId}
                onChange={(e) => updateField('platformId', e.target.value)}
                required
              >
                <option value="">Select platform</option>
                {platforms.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div className="formGroup">
              <label className="formLabel">Order Number</label>
              <input
                type="text"
                className="formInput"
                value={form.orderNumber}
                onChange={(e) => handleOrderNumberChange(e.target.value)}
                placeholder="e.g., 404-1234567-8901234"
              />
              <p className="formHint">Platform auto-detected for Amazon &amp; Flipkart order IDs</p>
            </div>
          </div>

          <div className="formRow">
            <div className="formGroup">
              <label className="formLabel">Order Date</label>
              <input
                type="date"
                className="formInput"
                value={form.orderDate}
                onChange={(e) => updateField('orderDate', e.target.value)}
              />
            </div>
            <div className="formGroup">
              <label className="formLabel">Status</label>
              <select
                className="formSelect"
                value={form.status}
                onChange={(e) => updateField('status', e.target.value)}
              >
                <option value="delivered">Delivered</option>
                <option value="shipped">Shipped</option>
                <option value="processing">Processing</option>
                <option value="cancelled">Cancelled</option>
                <option value="returned">Returned</option>
              </select>
            </div>
          </div>
        </div>

        {/* Items */}
        <div className="card" style={{ marginTop: 'var(--space-md)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 className="cardTitle" style={{ marginBottom: 0 }}>Items</h2>
            <button type="button" className="btn btnSecondary btnSm" onClick={addItem}>+ Add Item</button>
          </div>

          <div className="itemsList">
            {form.items.map((item, i) => (
              <div key={i} className="itemRow">
                <div className="itemField itemNameField">
                  <label className="formLabel">Product Name</label>
                  <input
                    type="text"
                    className="formInput"
                    value={item.productName}
                    onChange={(e) => updateItem(i, 'productName', e.target.value)}
                    placeholder="Product name"
                    required={i === 0}
                  />
                </div>
                <div className="itemField itemQtyField">
                  <label className="formLabel">Qty</label>
                  <input
                    type="number"
                    className="formInput"
                    value={item.quantity}
                    onChange={(e) => updateItem(i, 'quantity', e.target.value)}
                    min="1"
                  />
                </div>
                <div className="itemField itemPriceField">
                  <label className="formLabel">Price (₹)</label>
                  <input
                    type="number"
                    className="formInput"
                    value={item.price}
                    onChange={(e) => updateItem(i, 'price', e.target.value)}
                    placeholder="0"
                    min="0"
                    step="0.01"
                    required={i === 0}
                  />
                </div>
                <div className="itemField itemRemoveField">
                  {form.items.length > 1 && (
                    <button type="button" className="btn btnGhost btnSm" onClick={() => removeItem(i)} style={{ marginTop: 22 }}>✕</button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="totalRow">
            <span className="totalLabel">Total</span>
            <span className="totalValue">₹{getTotal().toLocaleString('en-IN')}</span>
          </div>
        </div>

        <button type="submit" className="btn btnPrimary btnLg" disabled={loading} style={{ marginTop: 'var(--space-md)' }}>
          {loading ? '⏳ Saving...' : '💾 Save Order'}
        </button>
      </form>
    </div>
  );
}
