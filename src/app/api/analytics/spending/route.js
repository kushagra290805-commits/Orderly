export const dynamic = 'force-dynamic';

const { NextResponse } = require('next/server');
const prisma = require('@/lib/db');

const PLATFORM_COLORS = [
  '#6366f1',
  '#f59e0b',
  '#22c55e',
  '#8b5cf6',
  '#ec4899',
  '#0ea5e9',
  '#ef4444',
  '#64748b',
];

function platformColor(name) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return PLATFORM_COLORS[hash % PLATFORM_COLORS.length];
}

export async function GET(request) {
  try {
    const userId = request.headers.get('x-user-id');
    const { searchParams } = new URL(request.url);
    const months = parseInt(searchParams.get('months')) || 12;

    const since = new Date();
    since.setMonth(since.getMonth() - months);

    // One query per order: effective placed date (earliest event, else createdAt),
    // total line-item value, and the distinct event sources for that order.
    const rows = await prisma.$queryRaw`
      SELECT
        o.id AS "id",
        o.platform AS "platform",
        o."currentStatus" AS "currentStatus",
        o."createdAt" AS "createdAt",
        COALESCE(ev."placedAt", o."createdAt") AS "placedAt",
        COALESCE(oi."total", 0)::float AS "total",
        ev."sources" AS "sources"
      FROM "orders" o
      LEFT JOIN LATERAL (
        SELECT
          MIN(e."eventDate") AS "placedAt",
          STRING_AGG(DISTINCT e.source, ',') AS "sources"
        FROM "order_events" e
        WHERE e."orderId" = o.id
      ) ev ON true
      LEFT JOIN LATERAL (
        SELECT SUM(oi2."unitPrice" * COALESCE(oi2."quantity", 1)) AS "total"
        FROM "order_items" oi2
        WHERE oi2."orderId" = o.id
      ) oi ON true
      WHERE o."userId" = ${userId}
    `;

    const sinceTs = since.getTime();
    const inWindow = rows.filter(
      (r) => new Date(r.placedAt).getTime() >= sinceTs,
    );

    const totalSpending = inWindow.reduce((sum, r) => sum + (Number(r.total) || 0), 0);
    const totalOrders = inWindow.length;
    const avgOrderValue = totalOrders > 0 ? totalSpending / totalOrders : 0;

    // Spending by platform
    const byPlatform = new Map();
    for (const r of inWindow) {
      const name = r.platform || 'Unknown';
      if (!byPlatform.has(name)) byPlatform.set(name, { total: 0, count: 0 });
      const entry = byPlatform.get(name);
      entry.total += Number(r.total) || 0;
      entry.count += 1;
    }
    const spendingByPlatform = [...byPlatform.entries()]
      .map(([platform, v]) => ({
        platform,
        platformId: platform,
        color: platformColor(platform),
        total: v.total,
        count: v.count,
      }))
      .sort((a, b) => b.total - a.total);

    // Monthly spending trend
    const byMonth = new Map();
    for (const r of inWindow) {
      const d = new Date(r.placedAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (!byMonth.has(key)) byMonth.set(key, { total: 0, count: 0 });
      const entry = byMonth.get(key);
      entry.total += Number(r.total) || 0;
      entry.count += 1;
    }
    const monthlySpending = [...byMonth.entries()]
      .map(([month, v]) => ({ month, total: v.total, count: v.count }))
      .sort((a, b) => (a.month < b.month ? 1 : -1));

    // Status breakdown (group orders by derived status)
    const byStatus = new Map();
    for (const r of inWindow) {
      const status = r.currentStatus || 'Unknown';
      byStatus.set(status, (byStatus.get(status) || 0) + 1);
    }
    const statusBreakdown = [...byStatus.entries()]
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count);

    // Source breakdown (an order can appear under multiple sources)
    const bySource = new Map();
    for (const r of inWindow) {
      const sources = (r.sources || '').split(',').filter(Boolean);
      for (const source of sources) {
        bySource.set(source, (bySource.get(source) || 0) + 1);
      }
    }
    const sourceBreakdown = [...bySource.entries()]
      .map(([source, count]) => ({ source, count }))
      .sort((a, b) => b.count - a.count);

    return NextResponse.json({
      totalSpending,
      totalOrders,
      avgOrderValue,
      spendingByPlatform,
      monthlySpending,
      statusBreakdown,
      sourceBreakdown,
    });
  } catch (error) {
    console.error('Analytics error:', error);
    return NextResponse.json({ error: 'Failed to fetch analytics' }, { status: 500 });
  }
}
