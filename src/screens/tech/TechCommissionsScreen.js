import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { C, R, shadow } from '../../theme';
import { formatVND } from '../../constants/data';
import { toVnParts } from '../../utils/vnTime';
import { useApp } from '../../context/AppContext';
import { hrmssApi } from '../../services/api';
import { mapBackendBill } from '../../services/syncService';
import {
  AppIcon, Badge, Card, EmptyState, Segmented, Tap, TopBar, ui,
} from '../../components';

const RANGE_TABS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'month', label: 'Tháng này' },
  { id: 'week', label: 'Tuần này' },
];

const PAGE_SIZE = 3;
const DEFAULT_LABOR_PERCENT = 70;
const DEFAULT_MATERIAL_PERCENT = 15;

const buildPageNumbers = (current, total) => {
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);
  if (current <= 3) return [1, 2, 3, 4, '…', total];
  if (current >= total - 2) return [1, '…', total - 3, total - 2, total - 1, total];
  return [1, '…', current - 1, current, current + 1, '…', total];
};

const fmtDt = (ts) => {
  if (!ts) return '—';
  const p = toVnParts(ts);
  if (!p) return '—';
  const hh = String(p.hour).padStart(2, '0');
  const mm = String(p.minute).padStart(2, '0');
  const dd = String(p.day).padStart(2, '0');
  const mo = String(p.month).padStart(2, '0');
  return `${hh}:${mm} · ${dd}/${mo}/${p.year}`;
};

const isInRange = (ts, range) => {
  if (range === 'all') return true;
  if (!ts) return false;
  const nowP = toVnParts(Date.now());
  const p = toVnParts(ts);
  if (!nowP || !p) return false;
  if (range === 'month') {
    return p.year === nowP.year && p.month === nowP.month;
  }
  if (range === 'week') {
    const diffMs = Date.now() - (typeof ts === 'number' ? ts : new Date(ts).getTime());
    return diffMs >= 0 && diffMs <= 7 * 24 * 60 * 60 * 1000;
  }
  return true;
};

const resolveOrderCommission = (order, billOverride) => {
  const bill = billOverride || order?.bill || null;
  const isFree = order?.kind === 'warranty' || order?.kind === 'followup';
  const orderTotal = isFree
    ? 0
    : (bill?.amountDue != null ? Number(bill.amountDue) : (Number(order?.finalTotal ?? order?.total) || 0));

  const comm = bill?.commission || null;
  if (comm && comm.amount != null && Number.isFinite(Number(comm.amount))) {
    return {
      amount: Math.max(0, Math.round(Number(comm.amount))),
      orderTotal,
      isEstimated: false,
      laborPercent: Number(comm.laborPercent) || 0,
      materialPercent: Number(comm.materialPercent) || 0,
    };
  }

  if (isFree || orderTotal <= 0) {
    return {
      amount: 0,
      orderTotal: Math.max(0, orderTotal),
      isEstimated: false,
      laborPercent: comm?.laborPercent || DEFAULT_LABOR_PERCENT,
      materialPercent: comm?.materialPercent || DEFAULT_MATERIAL_PERCENT,
    };
  }

  const laborPercent = Number(comm?.laborPercent) > 0 ? Number(comm.laborPercent) : DEFAULT_LABOR_PERCENT;
  const materialPercent = Number(comm?.materialPercent) > 0 ? Number(comm.materialPercent) : DEFAULT_MATERIAL_PERCENT;

  const mats = Array.isArray(order?.materials) ? order.materials : [];
  let warehouseMatTotal = 0;
  let externalMatTotal = 0;
  mats.forEach((m) => {
    const lineTotal = (Number(m?.price) || 0) * (Number(m?.qty) || 1);
    if (lineTotal <= 0) return;
    if (m?.isCustom) externalMatTotal += lineTotal;
    else warehouseMatTotal += lineTotal;
  });

  const laborTotal = Math.max(0, orderTotal - warehouseMatTotal - externalMatTotal);
  const estimated = Math.round(
    laborTotal * (laborPercent / 100) + warehouseMatTotal * (materialPercent / 100),
  );

  return {
    amount: Math.max(0, estimated),
    orderTotal,
    isEstimated: true,
    laborPercent,
    materialPercent,
  };
};

const serviceSummaryOf = (order) => {
  const items = Array.isArray(order?.items) ? order.items : [];
  if (items.length === 0) return order?.service || 'Dịch vụ sửa chữa';
  const names = items.map((it) => it?.name).filter(Boolean);
  if (names.length === 0) return order?.service || 'Dịch vụ sửa chữa';
  if (names.length === 1) return names[0];
  return `${names[0]} (+${names.length - 1} dịch vụ)`;
};

export function TechCommissionsScreen() {
  const { a, d, nav } = useApp();
  const [range, setRange] = useState('all');
  const [page, setPage] = useState(1);
  const [billMap, setBillMap] = useState({});
  const [loadingBills, setLoadingBills] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const fetchedIdsRef = useRef(new Set());
  const scrollRef = useRef(null);

  const doneJobs = useMemo(
    () => (d.myJobs || [])
      .filter((o) => o.status === 'done')
      .sort((x, y) => (Number(y.doneAt || y.createdAt || 0) - Number(x.doneAt || x.createdAt || 0))),
    [d.myJobs],
  );

  const fetchMissingBills = useCallback(async (forceAll = false) => {
    const targets = doneJobs.filter((o) => {
      const aid = o.dbAssignmentId;
      if (!aid) return false;
      if (!forceAll && (o.bill?.commission || fetchedIdsRef.current.has(String(aid)))) return false;
      return true;
    });
    if (targets.length === 0) return;

    setLoadingBills(true);
    try {
      const BATCH_SIZE = 5;
      const updates = {};
      for (let i = 0; i < targets.length; i += BATCH_SIZE) {
        const chunk = targets.slice(i, i + BATCH_SIZE);
        const results = await Promise.all(
          chunk.map(async (job) => {
            const aid = String(job.dbAssignmentId);
            fetchedIdsRef.current.add(aid);
            try {
              const res = await hrmssApi.getTechnicianJobBill(aid);
              if (res?.ok && res.data?.bill) {
                return [job.code, mapBackendBill(res.data)];
              }
            } catch (_e) {
              // Giữ fallback ước tính nếu không gọi được bill
            }
            return null;
          }),
        );
        results.forEach((entry) => {
          if (entry && entry[1]) updates[entry[0]] = entry[1];
        });
      }
      if (Object.keys(updates).length > 0) {
        setBillMap((prev) => ({ ...prev, ...updates }));
      }
    } finally {
      setLoadingBills(false);
    }
  }, [doneJobs]);

  useEffect(() => {
    fetchMissingBills(false);
  }, [fetchMissingBills]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.resolve(a.syncFromBackend?.());
      await fetchMissingBills(true);
    } catch (_e) {
      // Giữ dữ liệu hiện có
    } finally {
      setRefreshing(false);
    }
  }, [a, fetchMissingBills]);

  const rows = useMemo(() => (
    doneJobs
      .filter((o) => isInRange(o.doneAt || o.createdAt, range))
      .map((order) => {
        const info = resolveOrderCommission(order, billMap[order.code]);
        return { order, ...info };
      })
  ), [doneJobs, billMap, range]);

  const totalCommission = useMemo(
    () => rows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
    [rows],
  );

  const totalOrderValue = useMemo(
    () => rows.reduce((sum, r) => sum + (Number(r.orderTotal) || 0), 0),
    [rows],
  );

  const hasAnyEstimated = useMemo(
    () => rows.some((r) => r.isEstimated),
    [rows],
  );

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [range]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const pagedRows = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return rows.slice(start, start + PAGE_SIZE);
  }, [rows, currentPage]);

  const pageNumbers = useMemo(
    () => buildPageNumbers(currentPage, totalPages),
    [currentPage, totalPages],
  );

  const goToPage = (nextPage) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    if (clamped === currentPage) return;
    setPage(clamped);
    scrollRef.current?.scrollTo?.({ y: 0, animated: true });
  };

  const rangeLabel = RANGE_TABS.find((t) => t.id === range)?.label || 'Tất cả';
  const startItem = rows.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const endItem = Math.min(currentPage * PAGE_SIZE, rows.length);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <TopBar title="Hoa hồng từng đơn" sub="Tổng hợp thu nhập từ các đơn hoàn thành" />

      <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6 }}>
        <Segmented value={range} onChange={setRange} items={RANGE_TABS} />
      </View>

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={C.primary}
            colors={[C.primary]}
          />
        }
      >
        {/* Thẻ tổng hoa hồng căn giữa nổi bật */}
        <Card style={cs.heroCard}>
          <View style={cs.heroIconWrap}>
            <AppIcon name="wallet" size={24} color={C.primary} strokeWidth={2.2} />
          </View>
          <Text style={cs.heroLabel}>Tổng số tiền hoa hồng ({rangeLabel})</Text>
          <Text style={cs.heroTotal}>{formatVND(totalCommission)}</Text>

          {loadingBills ? (
            <View style={cs.syncRow}>
              <ActivityIndicator size="small" color={C.primary} />
              <Text style={cs.syncText}>Đang cập nhật dữ liệu hoa hồng…</Text>
            </View>
          ) : null}

          <View style={cs.heroDivider} />

          <View style={cs.heroStatsRow}>
            <View style={cs.heroStatBox}>
              <Text style={cs.heroStatLabel}>Đơn hoàn thành</Text>
              <Text style={cs.heroStatValue}>{rows.length} đơn</Text>
            </View>
            <View style={cs.heroStatSep} />
            <View style={cs.heroStatBox}>
              <Text style={cs.heroStatLabel}>Tổng giá trị đơn</Text>
              <Text style={cs.heroStatValue}>{formatVND(totalOrderValue)}</Text>
            </View>
          </View>

          {hasAnyEstimated ? (
            <Text style={cs.heroNote}>
              * Đơn gắn nhãn Tạm tính được tính theo 70% tiền công + 15% vật tư kho.
            </Text>
          ) : null}
        </Card>

        {/* Danh sách hoa hồng từng đơn */}
        <View style={cs.sectionHead}>
          <Text style={cs.sectionTitle}>Hoa hồng của từng đơn</Text>
          <Text style={ui.meta}>
            {rows.length > 0 ? `${startItem}–${endItem} / ${rows.length} đơn` : '0 đơn'}
          </Text>
        </View>

        {rows.length === 0 ? (
          <EmptyState
            icon="wallet"
            title="Chưa có đơn hoàn thành"
            body={
              range === 'all'
                ? 'Khi bạn hoàn thành đơn hàng, hoa hồng của từng đơn sẽ được hiển thị tại đây.'
                : `Không có đơn hoàn thành nào trong mục "${rangeLabel}".`
            }
          />
        ) : (
          <>
            <View style={{ gap: 10 }}>
              {pagedRows.map(({ order, amount, orderTotal, isEstimated, laborPercent, materialPercent }) => (
                <Tap
                  key={order.code}
                  onPress={() => nav.push('tech-job', { code: order.code })}
                  style={cs.orderCard}
                >
                  <View style={cs.orderTop}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <Text style={cs.orderCode}>{order.code}</Text>
                        {isEstimated ? (
                          <Badge text="Tạm tính" fg={C.goldInk} bg={C.goldSoft} />
                        ) : (
                          <Badge text="Đã chốt" fg={C.greenInk} bg={C.greenSoft} />
                        )}
                      </View>
                      <Text style={cs.orderService} numberOfLines={2}>
                        {serviceSummaryOf(order)}
                      </Text>
                      <Text style={cs.orderMeta}>Hoàn thành: {fmtDt(order.doneAt || order.createdAt)}</Text>
                    </View>
                    <AppIcon name="chevron-right" size={18} color={C.faint} />
                  </View>

                  <View style={cs.orderBottom}>
                    <View style={{ flex: 1 }}>
                      <Text style={cs.orderBillLabel}>Giá trị đơn: <Text style={cs.orderBillVal}>{formatVND(orderTotal)}</Text></Text>
                      {laborPercent > 0 || materialPercent > 0 ? (
                        <Text style={cs.orderRate}>
                          Tỷ lệ: {laborPercent}% công{materialPercent > 0 ? ` · ${materialPercent}% vật tư` : ''}
                        </Text>
                      ) : null}
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={cs.commLabel}>Hoa hồng</Text>
                      <Text style={[cs.commValue, amount === 0 && { color: C.muted }]}>
                        {amount > 0 ? `+${formatVND(amount)}` : formatVND(0)}
                      </Text>
                    </View>
                  </View>
                </Tap>
              ))}
            </View>

            {/* Thanh phân trang (3 đơn / trang) */}
            <View style={cs.pagerWrap}>
              <Tap
                disabled={currentPage <= 1}
                onPress={() => goToPage(currentPage - 1)}
                style={[cs.pagerNavBtn, currentPage <= 1 && cs.pagerBtnDisabled]}
              >
                <AppIcon name="chevron-left" size={16} color={currentPage <= 1 ? C.faint : C.ink} />
                <Text style={[cs.pagerNavText, currentPage <= 1 && cs.pagerTextDisabled]}>Trước</Text>
              </Tap>

              <View style={cs.pagerNums}>
                {pageNumbers.map((item, idx) => (
                  item === '…' ? (
                    <Text key={`dots-${idx}`} style={cs.pagerDots}>…</Text>
                  ) : (
                    <Tap
                      key={`page-${item}`}
                      onPress={() => goToPage(item)}
                      style={[cs.pagerNumBtn, item === currentPage && cs.pagerNumBtnActive]}
                    >
                      <Text style={[cs.pagerNumText, item === currentPage && cs.pagerNumTextActive]}>
                        {item}
                      </Text>
                    </Tap>
                  )
                ))}
              </View>

              <Tap
                disabled={currentPage >= totalPages}
                onPress={() => goToPage(currentPage + 1)}
                style={[cs.pagerNavBtn, currentPage >= totalPages && cs.pagerBtnDisabled]}
              >
                <Text style={[cs.pagerNavText, currentPage >= totalPages && cs.pagerTextDisabled]}>Sau</Text>
                <AppIcon name="chevron-right" size={16} color={currentPage >= totalPages ? C.faint : C.ink} />
              </Tap>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const cs = StyleSheet.create({
  heroCard: {
    alignItems: 'center',
    paddingVertical: 22,
    paddingHorizontal: 18,
    backgroundColor: C.card,
    borderColor: C.primaryBorder,
    borderWidth: 1.2,
    borderRadius: R.lg,
    marginBottom: 18,
    ...shadow.md,
  },
  heroIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 18,
    backgroundColor: C.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  heroLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: C.muted,
    textAlign: 'center',
  },
  heroTotal: {
    fontSize: 32,
    fontWeight: '900',
    color: C.primary,
    marginTop: 6,
    letterSpacing: -0.6,
    textAlign: 'center',
  },
  syncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  syncText: {
    fontSize: 12,
    color: C.muted,
    fontWeight: '600',
  },
  heroDivider: {
    width: '100%',
    height: 1,
    backgroundColor: C.line,
    marginVertical: 16,
  },
  heroStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
  },
  heroStatBox: {
    flex: 1,
    alignItems: 'center',
  },
  heroStatSep: {
    width: 1,
    height: 28,
    backgroundColor: C.line,
  },
  heroStatLabel: {
    fontSize: 11.5,
    color: C.muted,
    fontWeight: '600',
  },
  heroStatValue: {
    fontSize: 15,
    fontWeight: '800',
    color: C.ink,
    marginTop: 3,
  },
  heroNote: {
    fontSize: 11.5,
    color: C.muted,
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 16,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: C.ink,
  },
  orderCard: {
    backgroundColor: C.card,
    borderRadius: R.md,
    borderWidth: 1,
    borderColor: C.line,
    padding: 14,
    ...shadow.sm,
  },
  orderTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  orderCode: {
    fontSize: 14,
    fontWeight: '800',
    color: C.ink,
  },
  orderService: {
    fontSize: 13.5,
    fontWeight: '600',
    color: C.ink2,
    marginTop: 4,
    lineHeight: 19,
  },
  orderMeta: {
    fontSize: 12,
    color: C.muted,
    marginTop: 4,
  },
  orderBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: C.line,
    gap: 10,
  },
  orderBillLabel: {
    fontSize: 12.5,
    color: C.muted,
    fontWeight: '600',
  },
  orderBillVal: {
    color: C.ink2,
    fontWeight: '700',
  },
  orderRate: {
    fontSize: 11.5,
    color: C.faint,
    marginTop: 2,
  },
  commLabel: {
    fontSize: 11,
    color: C.muted,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  commValue: {
    fontSize: 16.5,
    fontWeight: '900',
    color: C.green,
    marginTop: 2,
  },
  pagerWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
    gap: 8,
  },
  pagerNavBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: R.sm,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
  },
  pagerBtnDisabled: {
    backgroundColor: C.surface,
    borderColor: C.line,
  },
  pagerNavText: {
    fontSize: 13,
    fontWeight: '700',
    color: C.ink,
  },
  pagerTextDisabled: {
    color: C.faint,
  },
  pagerNums: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    flex: 1,
  },
  pagerNumBtn: {
    minWidth: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
    paddingHorizontal: 6,
  },
  pagerNumBtnActive: {
    backgroundColor: C.primary,
    borderColor: C.primary,
  },
  pagerNumText: {
    fontSize: 13,
    fontWeight: '800',
    color: C.ink2,
  },
  pagerNumTextActive: {
    color: '#fff',
  },
  pagerDots: {
    fontSize: 13,
    fontWeight: '700',
    color: C.muted,
    paddingHorizontal: 2,
  },
});
