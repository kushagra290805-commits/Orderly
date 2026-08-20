'use client';

import { useState, useRef, useCallback } from 'react';

export default function UploadReceiptPage() {
  const [files, setFiles] = useState([]);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState([]);
  const [activeResult, setActiveResult] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const fileInputRef = useRef(null);

  const handleDragOver = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    const dropped = Array.from(e.dataTransfer.files).filter(
      (f) => f.type.startsWith('image/') || f.type === 'application/pdf'
    );
    setFiles((prev) => [...prev, ...dropped]);
  }, []);

  function handleFileSelect(e) {
    const selected = Array.from(e.target.files);
    setFiles((prev) => [...prev, ...selected]);
  }

  function removeFile(index) {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  }

  async function processFiles() {
    if (files.length === 0) return;
    setProcessing(true);
    setProgress(0);
    setResults([]);

    try {
      // Dynamically import Tesseract.js (client-side)
      const Tesseract = await import('tesseract.js');

      const processed = [];

      for (let i = 0; i < files.length; i++) {
        setProgress(Math.round(((i + 1) / files.length) * 100));

        const result = await Tesseract.recognize(files[i], 'eng', {
          logger: (m) => {
            if (m.status === 'recognizing text') {
              setProgress(Math.round((i / files.length) * 100 + (m.progress * 100 / files.length)));
            }
          },
        });

        const text = result.data.text;
        const extracted = extractFromText(text);

        processed.push({
          fileName: files[i].name,
          text,
          extracted,
        });
      }

      setResults(processed);
    } catch (err) {
      console.error('OCR error:', err);
      setResults([{ fileName: 'Error', text: '', extracted: null, error: err.message }]);
    } finally {
      setProcessing(false);
    }
  }

  function extractFromText(text) {
    if (!text) return null;

    // Detect platform
    const platformKeywords = {
      Amazon: ['amazon'],
      Flipkart: ['flipkart'],
      Meesho: ['meesho'],
      Myntra: ['myntra'],
      Snapdeal: ['snapdeal'],
      Ajio: ['ajio'],
      Nykaa: ['nykaa'],
      CRED: ['cred'],
    };

    let detectedPlatform = null;
    const textLower = text.toLowerCase();
    for (const [platform, keywords] of Object.entries(platformKeywords)) {
      if (keywords.some((k) => textLower.includes(k))) {
        detectedPlatform = platform;
        break;
      }
    }

    // Extract order number
    const orderPatterns = [
      /Order\s*(?:ID|No|Number|#)[:\s]*([A-Z0-9-]{6,25})/i,
      /(\d{3}-\d{7}-\d{7})/,
      /(OD\d{12,18})/,
      /Invoice\s*(?:No|Number)[:\s]*(\w{4,20})/i,
    ];
    let orderNumber = null;
    for (const p of orderPatterns) {
      const m = text.match(p);
      if (m) { orderNumber = m[1] || m[0]; break; }
    }

    // Extract date
    const datePatterns = [
      /(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/,
      /(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4})/i,
      /(\d{4}-\d{2}-\d{2})/,
    ];
    let orderDate = null;
    for (const p of datePatterns) {
      const m = text.match(p);
      if (m) { orderDate = m[1]; break; }
    }

    // Extract total
    const totalPatterns = [
      /(?:Grand Total|Order Total|Total Amount|Total Payable|Net Amount|Amount Paid)[:\s]*\s*[₹RsINR\.]*\s*([\d,]+\.?\d*)/i,
      /(?:Total)[:\s]*\s*[₹RsINR\.]*\s*([\d,]+\.?\d{2})/i,
    ];
    let totalAmount = null;
    for (const p of totalPatterns) {
      const m = text.match(p);
      if (m) { totalAmount = parseFloat(m[1].replace(/,/g, '')); break; }
    }

    // Extract items
    const items = [];
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      const priceMatch = line.match(/[₹RsINR]\s*([\d,]+\.?\d*)/);
      if (priceMatch && line.length > 5 && line.length < 200) {
        if (/total|grand|payable|discount|shipping|tax|gst|subtotal/i.test(line)) continue;
        const price = parseFloat(priceMatch[1].replace(/,/g, ''));
        if (price < 10) continue;
        const name = line.replace(/[₹RsINR]\s*[\d,]+\.?\d*/g, '').replace(/\s{2,}/g, ' ').trim();
        if (name.length > 2) {
          items.push({ productName: name, price, quantity: 1 });
        }
      }
    }

    return { platform: detectedPlatform, orderNumber, orderDate, totalAmount, items };
  }

  async function handleSave() {
    const result = results[activeResult];
    if (!result?.extracted) return;

    setSaving(true);
    setSaveMessage('');

    try {
      // Get platform ID
      const platformsRes = await fetch('/api/platforms');
      const platformsData = await platformsRes.json();
      const platform = platformsData.platforms.find(
        (p) => p.name === result.extracted.platform
      );
      if (!platform) {
        setSaveMessage('Could not determine platform. Please add this order manually.');
        setSaving(false);
        return;
      }

      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platformId: platform.id,
          orderNumber: result.extracted.orderNumber || `OCR-${Date.now()}`,
          orderDate: result.extracted.orderDate || new Date().toISOString(),
          totalAmount: result.extracted.totalAmount || 0,
          status: 'delivered',
          source: 'ocr',
          items: result.extracted.items,
        }),
      });

      const data = await res.json();
      if (res.ok || res.status === 409) {
        setSaveMessage(res.ok ? '✅ Order saved successfully!' : 'ℹ️ This order already exists.');
      } else {
        setSaveMessage('❌ ' + (data.error || 'Failed to save'));
      }
    } catch {
      setSaveMessage('❌ Something went wrong');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="uploadPage">
      <h1 className="pageTitle">📷 Upload Receipt / Invoice</h1>
      <p className="pageSubtitle">
        Upload screenshots or PDFs of your order receipts. We&apos;ll extract the details
        using OCR — you can review and edit before saving.
      </p>

      {/* Upload Zone */}
      <div
        className="uploadZone"
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        <div className="uploadZoneIcon">📁</div>
        <div className="uploadZoneText">
          <p>Drag &amp; drop receipt images or PDFs here</p>
          <p className="uploadZoneSub">or click to browse • PNG, JPG, PDF supported</p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,.pdf"
          multiple
          onChange={handleFileSelect}
          style={{ display: 'none' }}
        />
      </div>

      {/* File List */}
      {files.length > 0 && (
        <div className="fileList">
          <h3 className="sectionSubtitle">{files.length} file(s) selected</h3>
          {files.map((f, i) => (
            <div key={i} className="fileItem">
              <span className="fileIcon">{f.type.includes('pdf') ? '📄' : '🖼️'}</span>
              <span className="fileName">{f.name}</span>
              <span className="fileSize">{(f.size / 1024).toFixed(1)} KB</span>
              <button className="fileRemove" onClick={() => removeFile(i)}>✕</button>
            </div>
          ))}
          <button
            className="btn btnPrimary btnLg"
            onClick={processFiles}
            disabled={processing}
            style={{ marginTop: 'var(--space-md)' }}
          >
            {processing
              ? `🔍 Processing... ${progress}%`
              : `🔍 Extract Text from ${files.length} File(s)`}
          </button>
          {processing && (
            <div className="progressBar">
              <div className="progressFill" style={{ width: `${progress}%` }} />
            </div>
          )}
        </div>
      )}

      {/* Results */}
      {results.length > 0 && (
        <div className="resultsSection">
          <h2 className="sectionTitle">Extracted Data — Review &amp; Save</h2>

          {/* Tabs for multiple results */}
          {results.length > 1 && (
            <div className="resultTabs">
              {results.map((r, i) => (
                <button
                  key={i}
                  className={`resultTab ${activeResult === i ? 'resultTabActive' : ''}`}
                  onClick={() => { setActiveResult(i); setSaveMessage(''); }}
                >
                  {r.fileName}
                </button>
              ))}
            </div>
          )}

          {results.map((result, idx) => idx !== activeResult ? null : (
            <div key={idx}>
              {result.error ? (
                <div className="formError">OCR failed: {result.error}</div>
              ) : !result.extracted ? (
                <div className="formError">Could not extract any order data from this image.</div>
              ) : (
                <div className="extractedData">
                  <div className="extractedField">
                    <span className="extractedLabel">Platform</span>
                    <span className="extractedValue">
                      {result.extracted.platform || 'Unknown — select manually'}
                    </span>
                  </div>
                  <div className="extractedField">
                    <span className="extractedLabel">Order Number</span>
                    <span className="extractedValue">
                      {result.extracted.orderNumber || 'Not detected'}
                    </span>
                  </div>
                  <div className="extractedField">
                    <span className="extractedLabel">Date</span>
                    <span className="extractedValue">
                      {result.extracted.orderDate || 'Not detected'}
                    </span>
                  </div>
                  <div className="extractedField">
                    <span className="extractedLabel">Total Amount</span>
                    <span className="extractedValue">
                      {result.extracted.totalAmount ? `₹${result.extracted.totalAmount.toLocaleString('en-IN')}` : 'Not detected'}
                    </span>
                  </div>

                  {result.extracted.items.length > 0 && (
                    <div className="extractedItems">
                      <span className="extractedLabel">Items Detected</span>
                      <div className="extractedItemsList">
                        {result.extracted.items.map((item, i) => (
                          <div key={i} className="extractedItemRow">
                            <span className="extractedItemName">{item.productName}</span>
                            <span className="extractedItemPrice">₹{item.price.toLocaleString('en-IN')}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Raw OCR text (collapsible) */}
                  <details className="rawTextSection">
                    <summary>View raw extracted text</summary>
                    <pre className="rawText">{result.text}</pre>
                  </details>

                  {saveMessage && (
                    <div className={saveMessage.includes('✅') ? 'formSuccess' : saveMessage.includes('ℹ️') ? 'formError' : 'formError'}>
                      {saveMessage}
                    </div>
                  )}

                  <div className="extractedActions">
                    <button
                      className="btn btnPrimary btnLg"
                      onClick={handleSave}
                      disabled={saving || !result.extracted.platform}
                    >
                      {saving ? '⏳ Saving...' : '💾 Save Order'}
                    </button>
                    {!result.extracted.platform && (
                      <span className="saveHint">
                        Platform not detected — add this order manually instead.
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
