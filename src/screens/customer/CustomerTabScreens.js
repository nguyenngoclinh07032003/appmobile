import React, { useMemo, useState } from 'react';
import { RefreshControl, View, Text, ScrollView, StyleSheet } from 'react-native';
import { C, R, shadow, toneOf, grad } from '../../theme';
import {
  CATEGORIES, SERVICES, REPAIR_SERVICES, LIFETIME_SERVICES, ALL_SERVICES, SERVICE_TYPES, CAT_SHORT,
  formatVND, getService, catLabel, tierOf, HOTLINE,
} from '../../constants/data';
import { useApp, warrantyInfo, fmtDate, isActiveOrder, orderTotal, formatOrderTotal, customerStatusMeta, isPaid, countValidVouchers } from '../../context';
import {
  Tap, Btn, IconBtn, Card, PageHead, Pills, Chip, Segmented, ServiceGrid, EmptyState, Field, Badge,
  StatusChip, Progress, Media, ListRow, ui, HScroll, AppIcon, WarrantyBookingSheet, ActivityTimeFilterSheet,
} from '../../components';
import {
  vnDateKey,
  ACTIVITY_TIME_PRESETS,
  DEFAULT_ACTIVITY_TIME_FILTER,
  describeTimeFilter,
  filterAndSortOrders,
  formatDmyFromYmd,
  formatShortDmFromYmd,
  getTimePresetBounds,
  isTimeFilterActive,
  normalizeVnPhone,
} from '../../utils';

// =========================================================== DỊCH VỤ
export function ServicesScreen() {
  const { s, d, nav, svc, setSvc } = useApp();
  const maintCats = useMemo(
    () => CATEGORIES.filter((c) => SERVICES.some((x) => x.category === c.id)),
    [s.catalogVersion],
  );
  const activeMaintCat = maintCats.some((c) => c.id === svc.category)
    ? svc.category
    : (maintCats[0]?.id || svc.category);
  const kindAll = svc.tab === 'sua-chua' ? REPAIR_SERVICES : svc.tab === 'tron-doi' ? LIFETIME_SERVICES : null;
  const kindCats = kindAll ? CATEGORIES.filter((c) => kindAll.some((x) => x.category === c.id)) : [];
  const list = useMemo(() => {
    let l = SERVICES.filter((x) => x.category === activeMaintCat);
    if (kindAll) l = svc.kindCat === 'all' ? kindAll : kindAll.filter((x) => x.category === svc.kindCat);
    if (svc.sort === 'asc') l = [...l].sort((x, y) => x.price - y.price);
    if (svc.sort === 'desc') l = [...l].sort((x, y) => y.price - x.price);
    return l;
  }, [svc, activeMaintCat, kindAll, s.catalogVersion]);
  const type = SERVICE_TYPES.find((t) => t.id === svc.tab);

  return (
    <View style={{ flex: 1 }}>
      <PageHead
        title="Dịch vụ"
        sub="Thợ đến tận nhà · Báo giá minh bạch"
        right={(
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <IconBtn icon="search" onPress={() => nav.push('search')} label="Tìm kiếm" />
            <IconBtn icon="shopping-cart" badge={d.cartCount} onPress={() => nav.push('cart')} label="Giỏ hàng" />
          </View>
        )}
      />
      <View style={{ backgroundColor: '#fff', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.line }}>
        <Pills items={SERVICE_TYPES} value={svc.tab} onChange={(id) => setSvc((p) => ({ ...p, tab: id, kindCat: 'all' }))} />
      </View>

      {svc.tab === 'bao-hanh' ? <WarrantyView /> : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 28 }} showsVerticalScrollIndicator={false}>
          {svc.tab === 'bao-duong' ? (
            <HScroll contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 14, gap: 10 }}>
              {/* Chỉ danh mục có dịch vụ bảo dưỡng (danh mục backend có thể chỉ có dịch vụ sửa chữa) */}
              {maintCats.map((c) => {
                const on = activeMaintCat === c.id;
                const tone = toneOf(c.id);
                return (
                  <Tap key={c.id} onPress={() => setSvc((p) => ({ ...p, category: c.id }))} style={[sx.catTile, on && { borderColor: tone.fg, backgroundColor: tone.bg }]}>
                    <AppIcon icon={c.icon} size={24} color={on ? tone.fg : C.ink2} strokeWidth={2} />
                    {/* Cho phép xuống dòng sau dấu "/" (vd. "Máy nước nóng/Bồn nước") để chữ không bị cắt giữa từ */}
                    <Text style={[sx.catTileText, on && { color: tone.fg }]} numberOfLines={2}>{String(CAT_SHORT[c.id] || c.label || '').replace(/\s*\/\s*/g, '/\u200B')}</Text>
                  </Tap>
                );
              })}
            </HScroll>
          ) : (
            <View>
              <View style={sx.notice}>
                <AppIcon icon={type?.icon || 'info'} size={18} color={C.primary} strokeWidth={2.2} />
                <Text style={sx.noticeText}>Giá hiển thị là giá tham khảo. Thợ khảo sát thực tế và chỉ làm khi bạn đồng ý báo giá.</Text>
              </View>
              <Pills
                style={{ marginTop: 12 }}
                value={svc.kindCat}
                onChange={(id) => setSvc((p) => ({ ...p, kindCat: id }))}
                items={[{ id: 'all', label: 'Tất cả' }, ...kindCats.map((c) => ({ id: c.id, label: CAT_SHORT[c.id], icon: c.icon }))]}
              />
            </View>
          )}

          <View style={sx.toolbar}>
            <Text style={sx.count}>{list.length} dịch vụ{svc.tab === 'bao-duong' ? ` · ${catLabel(activeMaintCat)}` : ` · ${type?.label}${svc.kindCat !== 'all' ? ` ${CAT_SHORT[svc.kindCat]?.toLowerCase() || ''}` : ''}`}</Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {[{ id: 'popular', label: 'Phổ biến' }, { id: 'asc', label: 'Giá ↑' }, { id: 'desc', label: 'Giá ↓' }].map((o) => (
                <Tap key={o.id} onPress={() => setSvc((p) => ({ ...p, sort: o.id }))} style={[sx.sort, svc.sort === o.id && sx.sortOn]}>
                  <Text style={[sx.sortText, svc.sort === o.id && { color: C.primary }]}>{o.label}</Text>
                </Tap>
              ))}
            </View>
          </View>
          <ServiceGrid data={list} style={{ paddingHorizontal: 16 }} />
        </ScrollView>
      )}
    </View>
  );
}

function WarrantyView() {
  const { s, a, nav, ui: u, warrantyQuery, setWarrantyQuery, warrantyNonce } = useApp();
  const [result, setResult] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  // Đơn còn hạn bảo hành (kể cả đã gửi yêu cầu, chờ kích hoạt D+1 hoặc đã chốt ca ngày cuối 18h)
  const eligible = s.orders.filter((o) => { const w = warrantyInfo(o, s.orders, s.lifetimePoints); return w.ok || w.openCode || w.isCutoff || w.notStarted; });

  const { minWarrantyDays, maxWarrantyDays } = useMemo(() => {
    const days = ALL_SERVICES
      .map((x) => x?.warrantyDays)
      .filter((d) => typeof d === 'number' && d > 0);
    if (!days.length) return { minWarrantyDays: null, maxWarrantyDays: null };
    return {
      minWarrantyDays: Math.min(...days),
      maxWarrantyDays: Math.max(...days),
    };
  }, [s.catalogVersion]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.resolve(a.syncFromBackend?.(null, true, { includeProfile: true }));
    } catch (_e) {
      // giữ dữ liệu hiện có
    } finally {
      setRefreshing(false);
    }
  };

  const lookup = (q = warrantyQuery) => {
    const raw = String(q || '').replace(/\s/g, '');
    const t = raw.toUpperCase();
    if (!t) { setResult({ error: 'Nhập số điện thoại hoặc mã đơn hàng.' }); return; }
    const normQueryPhone = normalizeVnPhone(raw);
    const isPhoneQuery = /^\+?\d+$/.test(raw) && normQueryPhone.length >= 9;
    // Số điện thoại của chính tài khoản (hồ sơ hoặc sổ địa chỉ) → hiện mọi đơn của tài khoản này
    const isMine = isPhoneQuery && (
      (s.user.phone && normalizeVnPhone(s.user.phone) === normQueryPhone) ||
      s.addresses.some((ad) => ad.phone && normalizeVnPhone(ad.phone) === normQueryPhone)
    );
    const found = s.orders.filter((o) => (
      o.kind !== 'warranty' &&
      o.kind !== 'followup' &&
      (isMine || o.code === t || (isPhoneQuery && o.address?.phone && normalizeVnPhone(o.address.phone) === normQueryPhone))
    ));
    if (!found.length) { setResult({ error: 'Không tìm thấy đơn khớp. Kiểm tra lại số điện thoại hoặc mã đơn ở mục Hoạt động.' }); return; }
    setResult({ codes: found.map((o) => o.code) });
  };
  React.useEffect(() => {
    if (warrantyQuery) lookup(warrantyQuery); else setResult(null);
  }, [warrantyNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const [bookingOrderCode, setBookingOrderCode] = useState(null);
  const bookingOrder = bookingOrderCode
    ? s.orders.find((o) => o.code === bookingOrderCode) || null
    : null;
  const request = (o) => {
    if (!o) return;
    setBookingOrderCode(o.code);
    a.ensureOrderHydrated?.(o.code)?.catch(() => {});
    a.checkWarrantyEligibility?.(o.code).catch(() => {});
  };

  const liveResultOrders = result?.codes
    ? result.codes.map((c) => s.orders.find((o) => o.code === c)).filter(Boolean)
    : null;

  const OrderLine = ({ o }) => {
    const info = warrantyInfo(o, s.orders, s.lifetimePoints);
    const svc0 = getService((o.items || [])[0]?.id);
    const svcTitle = svc0?.name || (o.items || [])[0]?.name || 'Dịch vụ kỹ thuật';
    const isNotStarted = Boolean(info.notStarted || info.reason === 'WARRANTY_NOT_STARTED');
    const displayStartMs = info.startsAt || o.warrantyStartAt || o.doneAt;
    return (
      <Card style={{ marginTop: 10 }}>
        <Tap style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }} onPress={() => nav.push('order', { code: o.code })}>
          <Media item={svc0} height={48} width={48} radius={12} />
          <View style={{ flex: 1 }}>
            <Text style={sx.oName} numberOfLines={1}>{svcTitle}</Text>
            <Text style={ui.meta}>{o.code} · {fmtDate(o.createdAt)}</Text>
          </View>
          <StatusChip status={o.status} />
        </Tap>
        <View style={[sx.wInfo, { backgroundColor: C.surface, borderLeftWidth: 3, borderLeftColor: info.ok ? C.green : info.notStarted ? C.primary : info.pending ? C.gold : C.muted, flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
          <AppIcon name={info.ok ? 'shield-check' : info.notStarted ? 'clock' : 'info'} size={16} color={info.ok ? C.green : info.notStarted ? C.primary : info.pending ? C.gold : C.muted} strokeWidth={2.2} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: info.ok ? C.greenInk : info.notStarted ? C.ink : info.pending ? C.goldInk : C.ink2, fontWeight: '700', fontSize: 13 }}>
              {info.text}
            </Text>
            {o.status === 'done' && info.totalDays > 0 && !info.noWarranty && info.until ? (
              <Text style={[ui.meta, { marginTop: 2 }]}>
                Hiệu lực: {displayStartMs ? fmtDate(displayStartMs) : '—'} → {fmtDate(info.until)}
              </Text>
            ) : null}
          </View>
        </View>
        {(info.ok || info.isCutoff) ? <Btn title="Yêu cầu bảo hành" icon="shield-check" small variant="soft" style={{ marginTop: 10 }} onPress={() => request(o)} /> : null}
        {isNotStarted && !info.openCode ? <Btn title="Yêu cầu bảo hành (Chờ kích hoạt)" icon="clock" small variant="outline" style={{ marginTop: 10 }} onPress={() => request(o)} /> : null}
        {info.openCode ? <Btn title={`Xem đơn bảo hành ${info.openCode}`} icon="eye" small variant="outline" style={{ marginTop: 10 }} onPress={() => nav.push('order', { code: info.openCode })} /> : null}
      </Card>
    );
  };

  const curTier = tierOf(s.lifetimePoints || 0).cur;
  const heroPolicyText = minWarrantyDays && maxWarrantyDays
    ? `Áp dụng theo từng dịch vụ (${minWarrantyDays === maxWarrantyDays ? `${minWarrantyDays} ngày` : `${minWarrantyDays} – ${maxWarrantyDays} ngày`}), tính từ ngày nghiệm thu hoàn thành.`
    : 'Áp dụng theo chính sách từng dịch vụ đặt trên ứng dụng, tính từ ngày nghiệm thu hoàn thành.';
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: 16, paddingBottom: 28 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.primary} />}
    >
      <View style={sx.wHero}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: 'rgba(255,255,255,0.85)', fontWeight: '800', fontSize: 12 }}>BẢO HÀNH ĐIỆN TỬ · HẠNG {curTier.label.toUpperCase()}</Text>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 19, marginTop: 4 }}>Tra cứu & yêu cầu bảo hành điện tử</Text>
          <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 13, marginTop: 6, lineHeight: 18 }}>
            {heroPolicyText}
          </Text>
        </View>
        <View style={{ marginLeft: 10 }}>
          <AppIcon name="shield-check" size={44} color="#fff" strokeWidth={1.8} />
        </View>
      </View>
      <Card style={{ marginTop: 14 }}>
        <Field
          label="Số điện thoại hoặc mã đơn"
          value={warrantyQuery}
          onChangeText={(txt) => {
            setWarrantyQuery(txt);
            if (!String(txt || '').trim()) setResult(null);
          }}
          placeholder="VD: 0901234567 hoặc REQ-123456"
          autoCapitalize="characters"
          onSubmitEditing={() => lookup()}
          style={{ marginTop: -8 }}
        />
        {result?.error ? <Text style={ui.fieldErr}>{result.error}</Text> : null}
        <Btn title="Tra cứu" icon="search" style={{ marginTop: 14 }} onPress={() => lookup()} />
      </Card>
      {liveResultOrders ? (
        <View>
          <Text style={sx.groupTitle}>Kết quả ({liveResultOrders.length})</Text>
          {liveResultOrders.map((o) => <OrderLine key={o.code} o={o} />)}
        </View>
      ) : null}
      {!liveResultOrders && eligible.length ? (
        <View>
          <Text style={sx.groupTitle}>Đơn còn bảo hành của bạn</Text>
          {eligible.map((o) => <OrderLine key={o.code} o={o} />)}
        </View>
      ) : null}
      {!liveResultOrders && !eligible.length ? (
        <Text style={[ui.meta, { textAlign: 'center', marginTop: 18, lineHeight: 18 }]}>
          Chưa có đơn nào đang trong thời gian bảo hành.{'\n'}Đơn hoàn thành sẽ tự động xuất hiện ở đây.
        </Text>
      ) : null}
      <WarrantyBookingSheet
        visible={!!bookingOrder}
        onClose={() => setBookingOrderCode(null)}
        order={bookingOrder}
        winfo={bookingOrder ? warrantyInfo(bookingOrder, s.orders, s.lifetimePoints) : null}
        onSubmit={async (payload) => {
          try {
            const newCode = await a.requestWarranty(bookingOrder.code, payload);
            if (newCode) {
              setBookingOrderCode(null);
              nav.push('order', { code: newCode });
            }
            return newCode;
          } catch (e) {
            u.alert('Chưa gửi được', 'Không gửi được yêu cầu bảo hành. Vui lòng thử lại.', '⚠️');
            return null;
          }
        }}
      />
    </ScrollView>
  );
}

// =========================================================== HOẠT ĐỘNG
export function ActivityScreen() {
  const { s, d, nav, ui: u, actFilter, setActFilter } = useApp();
  const [timeFilter, setTimeFilter] = useState(DEFAULT_ACTIVITY_TIME_FILTER);
  const [showTimeSheet, setShowTimeSheet] = useState(false);

  const nowYmd = vnDateKey();
  const orders = s.orders || [];
  const baseGroups = {
    active: orders.filter(isActiveOrder),
    done: orders.filter((o) => o.status === 'done'),
    cancelled: orders.filter((o) => o.status === 'cancelled'),
  };
  const groups = {
    active: filterAndSortOrders(baseGroups.active, timeFilter, nowYmd),
    done: filterAndSortOrders(baseGroups.done, timeFilter, nowYmd),
    cancelled: filterAndSortOrders(baseGroups.cancelled, timeFilter, nowYmd),
  };
  const list = groups[actFilter] || [];
  const filterActive = isTimeFilterActive(timeFilter);
  const hasFilterOrSort = filterActive || timeFilter.sort !== 'newest';

  const customRangeLabel = (() => {
    if (timeFilter.preset !== 'custom') return 'Chọn ngày';
    const { from, to } = getTimePresetBounds('custom', nowYmd, timeFilter.customFrom, timeFilter.customTo);
    if (!from) return 'Chọn ngày';
    if (!to || from === to) return formatDmyFromYmd(from);
    return `${formatShortDmFromYmd(from)} – ${formatShortDmFromYmd(to)}`;
  })();

  const reorder = (o) => {
    const valid = (o.items || []).filter((it) => {
      const sv = getService(it.id);
      return sv && !sv.hidden;
    }).map(({ id, qty }) => ({ id, qty }));
    if (!valid.length) {
      u.alert('Dịch vụ ngừng cung cấp', 'Các dịch vụ trong đơn này hiện không còn phục vụ.', 'ℹ️');
      return;
    }
    nav.push('checkout', { items: valid });
  };

  return (
    <View style={{ flex: 1 }}>
      <PageHead
        title="Hoạt động"
        sub="Theo dõi đơn đặt thợ của bạn"
        right={(
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <IconBtn
              icon="calendar"
              onPress={() => setShowTimeSheet(true)}
              label="Bộ lọc thời gian"
              iconColor={hasFilterOrSort ? C.primary : C.ink}
              style={hasFilterOrSort ? { backgroundColor: C.primarySoft } : undefined}
            />
            <IconBtn icon="bell" badge={d.unread} onPress={() => nav.push('notifications')} label="Thông báo" />
          </View>
        )}
      />
      <View style={{ backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: C.line }}>
        <View style={sx.actTabBar}>
          {[
            { id: 'active', label: 'Đang xử lý', count: groups.active.length },
            { id: 'done', label: 'Hoàn thành', count: groups.done.length },
            { id: 'cancelled', label: 'Đã huỷ', count: groups.cancelled.length },
          ].map((tab) => {
            const on = actFilter === tab.id;
            return (
              <Tap key={tab.id} style={sx.actTabItem} onPress={() => setActFilter(tab.id)} activeOpacity={0.7}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Text style={[sx.actTabText, on && sx.actTabTextOn]} numberOfLines={1}>
                    {tab.label}
                  </Text>
                  {tab.count > 0 ? (
                    <View style={[sx.actTabCount, on && sx.actTabCountOn]}>
                      <Text style={[sx.actTabCountText, on && sx.actTabCountTextOn]}>{tab.count}</Text>
                    </View>
                  ) : null}
                </View>
                {on ? <View style={sx.actTabIndicator} /> : null}
              </Tap>
            );
          })}
        </View>
        <HScroll style={{ paddingVertical: 10 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
          {ACTIVITY_TIME_PRESETS.map((p) => (
            <Chip
              key={p.id}
              label={p.label}
              on={timeFilter.preset === p.id}
              onPress={() => {
                if (p.id === 'all') {
                  setTimeFilter((prev) => ({
                    ...prev,
                    preset: 'all',
                    customFrom: null,
                    customTo: null,
                    slotPeriod: 'all',
                  }));
                } else {
                  setTimeFilter((prev) => ({
                    ...prev,
                    preset: p.id,
                    customFrom: null,
                    customTo: null,
                  }));
                }
              }}
            />
          ))}
          <Chip
            icon="calendar"
            label={customRangeLabel}
            on={timeFilter.preset === 'custom'}
            onPress={() => setShowTimeSheet(true)}
          />
          <Chip
            icon="clock"
            label={timeFilter.sort === 'oldest' ? 'Cũ nhất ↑' : 'Mới nhất ↓'}
            on={timeFilter.sort === 'oldest'}
            onPress={() => setTimeFilter((prev) => ({
              ...prev,
              sort: prev.sort === 'newest' ? 'oldest' : 'newest',
            }))}
          />
        </HScroll>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 28 }} showsVerticalScrollIndicator={false}>
        {filterActive ? (
          <View style={sx.filterSummary}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
              <AppIcon name="calendar" size={14} color={C.primary} strokeWidth={2.2} />
              <Text style={sx.filterSummaryText} numberOfLines={1}>
                {describeTimeFilter(timeFilter, nowYmd)} · {list.length} đơn
              </Text>
            </View>
            <Tap onPress={() => setTimeFilter(DEFAULT_ACTIVITY_TIME_FILTER)} hitSlop={6}>
              <Text style={sx.filterClearText}>Xoá lọc</Text>
            </Tap>
          </View>
        ) : null}
        {list.length === 0 ? (
          filterActive ? (
            <EmptyState
              icon="calendar"
              title="Không có đơn trong thời gian này"
              body={`Không tìm thấy đơn nào khớp với "${describeTimeFilter(timeFilter, nowYmd)}". Thử chọn khoảng thời gian khác hoặc xoá bộ lọc.`}
              action="Xoá bộ lọc thời gian"
              onAction={() => setTimeFilter(DEFAULT_ACTIVITY_TIME_FILTER)}
            />
          ) : (
            <EmptyState
              icon={actFilter === 'active' ? 'calendar-clock' : actFilter === 'done' ? 'check-circle-2' : 'archive'}
              title={actFilter === 'active' ? 'Không có đơn đang xử lý' : actFilter === 'done' ? 'Chưa có đơn hoàn thành' : 'Không có đơn bị huỷ'}
              body="Đặt dịch vụ để thợ Minh Đức đến tận nhà. Đơn của bạn sẽ hiện tại đây."
              action="Đặt dịch vụ ngay"
              onAction={() => nav.services('bao-duong')}
            />
          )
        ) : list.map((o) => {
          const svc0 = getService((o.items || [])[0]?.id);
          const svcTitle = svc0?.name || (o.items || [])[0]?.name || 'Dịch vụ kỹ thuật';
          const meta = customerStatusMeta(o);
          return (
            <Card key={o.code} style={{ marginBottom: 12, padding: 0, overflow: 'hidden' }} onPress={() => nav.push('order', { code: o.code })}>
              <View style={[sx.oHead, { backgroundColor: C.card, borderBottomWidth: 1, borderBottomColor: C.line }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: meta.fg }} />
                  {o.kind === 'warranty' ? <AppIcon name="shield-check" size={14} color={C.primary} strokeWidth={2.2} /> : null}
                  <Text style={[sx.oCode, { color: C.ink }]}>{o.code}</Text>
                </View>
                <Badge text={meta.label} fg={meta.fg} bg={meta.bg} />
              </View>
              <View style={{ padding: 14 }}>
                <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                  <Media item={svc0} height={56} width={56} radius={14} />
                  <View style={{ flex: 1 }}>
                    <Text style={sx.oName} numberOfLines={2}>{svcTitle}</Text>
                    {(o.items || []).length > 1 ? <Text style={ui.meta}>+{(o.items || []).length - 1} dịch vụ khác</Text> : null}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 }}>
                      <AppIcon name="calendar" size={13} color={C.muted} strokeWidth={2.1} />
                      <Text style={[ui.meta, { marginTop: 0 }]}>{o.dateLabel} · {o.slot}</Text>
                    </View>
                    {o.tech?.name ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 }}>
                        <AppIcon name="hard-hat" size={13} color={C.primary} strokeWidth={2.1} />
                        <Text style={{ fontSize: 12, color: C.ink2, fontWeight: '600' }} numberOfLines={1}>
                          KTV: {o.tech.name}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
                {isActiveOrder(o) ? (() => {
                  const miniIdx = o.status === 'done'
                    ? 3
                    : ['diagnosing', 'quoted', 'repairing', 'pending_payment', 'partially_paid', 'out_of_warranty'].includes(o.status)
                      ? (o.status === 'quoted' && !o.travelStartedAt && !o.arrivedAt && !o.checkIn ? 0 : 2)
                      : o.status === 'onway'
                        ? 1
                        : 0;
                  const MINI_STEPS = ['Tiếp nhận', 'Di chuyển', 'Thực hiện', 'Hoàn tất'];
                  return (
                    <View style={sx.miniStepper}>
                      {MINI_STEPS.map((lbl, idx) => {
                        const done = idx <= miniIdx;
                        const isCur = idx === miniIdx;
                        return (
                          <View key={lbl} style={{ flex: 1, alignItems: 'center' }}>
                            <View style={[sx.miniStepBar, done && { backgroundColor: C.primary }, isCur && { backgroundColor: '#F59E0B' }]} />
                            <Text style={[sx.miniStepText, done && { color: C.ink2, fontWeight: '700' }, isCur && { color: C.primary, fontWeight: '800' }]} numberOfLines={1}>
                              {lbl}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  );
                })() : null}
                <View style={sx.oFoot}>
                  <View style={{ flexShrink: 0 }}>
                    <Text style={[ui.meta, { marginTop: 0 }]}>Tổng thanh toán</Text>
                    <Text style={[ui.price, { fontSize: 16, marginTop: 2 }]}>{(o.kind === 'warranty' || o.kind === 'followup') ? 'Miễn phí' : (o.status === 'cancelled' ? formatVND(orderTotal(o)) : formatOrderTotal(o))}</Text>
                    {o.status === 'done' && isPaid(o) && o.kind !== 'warranty' && o.kind !== 'followup' ? <Text style={[ui.meta, { color: C.green, fontWeight: '700' }]}>Đã thanh toán</Text> : null}
                    {o.status === 'done' && !isPaid(o) && o.kind !== 'warranty' && o.kind !== 'followup' ? <Text style={[ui.meta, { color: C.goldInk, fontWeight: '700' }]}>Chờ xác nhận TT</Text> : null}
                  </View>
                  <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', flex: 1 }}>
                    {o.status === 'quoted' ? (
                      <Btn
                        title={o.quote?.isExternalFinalization ? 'Xác nhận hoá đơn' : 'Duyệt báo giá'}
                        icon="receipt-text"
                        small
                        variant="primary"
                        onPress={() => nav.push('order', { code: o.code })}
                      />
                    ) : null}
                    {o.status === 'pending_payment' && o.kind !== 'warranty' && o.kind !== 'followup' ? (
                      <Btn title="Thanh toán" icon="credit-card" small variant="primary" onPress={() => nav.push('order', { code: o.code })} />
                    ) : null}
                    {o.status === 'done' && !o.rating && o.kind !== 'warranty' && o.kind !== 'followup' ? <Btn title="Đánh giá" icon="star" small variant="primary" onPress={() => nav.push('rate', { code: o.code })} /> : null}
                    {['done', 'cancelled'].includes(o.status) && o.kind !== 'warranty' && o.kind !== 'followup' ? <Btn title="Đặt lại" icon="rotate-ccw" small variant={o.status === 'done' && !o.rating ? 'outline' : 'soft'} onPress={() => reorder(o)} /> : null}
                    {isActiveOrder(o) && !['quoted', 'pending_payment'].includes(o.status) ? <Btn title="Theo dõi" icon="eye" small variant="soft" onPress={() => nav.push('order', { code: o.code })} /> : null}
                  </View>
                </View>
              </View>
            </Card>
          );
        })}
      </ScrollView>
      <ActivityTimeFilterSheet
        visible={showTimeSheet}
        onClose={() => setShowTimeSheet(false)}
        value={timeFilter}
        onApply={setTimeFilter}
        orders={baseGroups[actFilter] || []}
        nowYmd={nowYmd}
      />
    </View>
  );
}

// =========================================================== CÁ NHÂN
export function PersonalScreen() {
  const { s, a, d, nav, ui: u } = useApp();
  const name = s.user.name || d.address?.name || 'Khách';
  const phone = s.user.phone || d.address?.phone || 'Chưa có số điện thoại';
  const { cur, next } = tierOf(s.lifetimePoints);
  const progress = next ? (s.lifetimePoints - cur.min) / (next.min - cur.min) : 1;

  const Group = ({ title, children }) => (
    <View style={{ marginTop: 22 }}>
      <Text style={sx.groupLabel}>{title}</Text>
      <View style={sx.menuCard}>{children}</View>
    </View>
  );

  return (
    <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 32 }}>
      <View style={sx.profile}>
        <View style={sx.profileOrbTop} pointerEvents="none" />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={sx.avatar}><Text style={sx.avatarText}>{name.trim().charAt(0).toUpperCase()}</Text></View>
          <View style={{ flex: 1 }}>
            <Text style={sx.pName} numberOfLines={1}>{name}</Text>
            <Text style={sx.pPhone}>{phone}</Text>
            <Tap style={sx.tier} onPress={() => nav.push('rewards', { tierId: cur.id })}>
              <AppIcon name="crown" size={12} color="#FEF3C7" strokeWidth={2.3} />
              <Text style={sx.tierText}>Hạng {cur.label} ›</Text>
            </Tap>
          </View>
        </View>
        <Tap style={sx.tierBox} onPress={() => nav.push('rewards')}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8 }}>
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12.5, flex: 1 }} numberOfLines={1}>
              {next ? `Còn ${next.min - s.lifetimePoints} điểm để lên hạng ${next.label}` : 'Bạn đang ở hạng cao nhất'}
            </Text>
            <Text style={{ color: '#FDE68A', fontWeight: '800', fontSize: 12.5 }}>Quyền lợi ›</Text>
          </View>
          <Progress value={progress} color="#F59E0B" style={{ backgroundColor: 'rgba(255,255,255,0.2)', height: 6 }} />
        </Tap>
      </View>

      <View style={sx.pStats}>
        {[
          {
            v: s.orders.length,
            l: 'Đơn hàng',
            icon: 'clipboard-list',
            color: C.primary,
            bg: C.primarySoft,
            onPress: () => nav.activity(
              d.activeOrders.length
                ? 'active'
                : s.orders.some((o) => o.status === 'done')
                  ? 'done'
                  : s.orders.some((o) => o.status === 'cancelled')
                    ? 'cancelled'
                    : 'active',
            ),
          },
          { v: s.points, l: 'Điểm tích luỹ', icon: 'award', color: '#D97706', bg: '#FEF3C7', onPress: () => nav.push('rewards') },
          {
            v: countValidVouchers(s.myVouchers, s.publicVouchers),
            l: 'Mã giảm giá',
            icon: 'ticket',
            color: C.green,
            bg: C.greenSoft,
            onPress: () => nav.push('rewards'),
          },
        ].map((x, i) => (
          <Tap key={x.l} style={[{ flex: 1, alignItems: 'center' }, i > 0 && { borderLeftWidth: 1, borderLeftColor: C.line }]} onPress={x.onPress}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <View style={[sx.pStatIcon, { backgroundColor: x.bg }]}>
                <AppIcon name={x.icon} size={12} color={x.color} strokeWidth={2.3} />
              </View>
              <Text style={{ fontSize: 17.5, fontWeight: '900', color: C.ink, fontVariant: ['tabular-nums'] }}>{x.v}</Text>
            </View>
            <Text style={[ui.meta, { fontWeight: '600', marginTop: 4 }]}>{x.l}</Text>
          </Tap>
        ))}
      </View>

      <View style={{ paddingHorizontal: 16 }}>
        <Group title="Tài khoản">
          <ListRow icon="circle-user-round" label="Sửa thông tin cá nhân" onPress={() => nav.push('profile')} />
          <ListRow icon="map-pin" label="Sổ địa chỉ" value={s.addresses.length ? `${s.addresses.length}` : ''} onPress={() => nav.push('addresses')} />
          <ListRow icon="ticket" label="Quyền lợi của tôi" value={s.points ? `${s.points} điểm` : ''} onPress={() => nav.push('rewards')} />
          <ListRow icon="trophy" label="Hạng thành viên" value={cur.label} onPress={() => nav.push('rewards', { tierId: cur.id })} last />
        </Group>
        <Group title="Hỗ trợ khách hàng">
          <ListRow icon="shield-check" label="Tra cứu bảo hành" onPress={() => nav.warranty(s.user.phone || '')} />
          <ListRow icon={a.isSoundMuted?.() ? 'bell-off' : 'bell'} label="Âm thanh thông báo" value={a.isSoundMuted?.() ? 'Tắt' : 'Bật'} onPress={() => a.toggleSound?.()} />
          <ListRow icon="headphones" label="Trợ giúp" onPress={() => nav.push('help')} />
          <ListRow icon="message-circle-more" label="Liên hệ hỗ trợ" value={HOTLINE} onPress={u.call} last />
        </Group>
        <Group title="Khác">
          <ListRow icon="scale" label="Điều khoản ứng dụng" onPress={() => nav.push('terms')} last />
        </Group>
        <Btn
          title="Đăng xuất"
          icon="log-out"
          variant="dangerSoft"
          style={{ marginTop: 24 }}
          onPress={() => u.confirm('Thông báo', 'Bạn có muốn đăng xuất?', a.logout, 'Đồng ý', false)}
        />
      </View>


    </ScrollView>
  );
}

const sx = StyleSheet.create({
  // Ô danh mục: icon cố định phía trên, tên căn giữa tối đa 2 dòng -> các ô thẳng hàng dù tên dài ngắn khác nhau.
  catTile: { width: 100, height: 88, borderRadius: R.lg, backgroundColor: '#fff', borderWidth: 1.5, borderColor: C.line, alignItems: 'center', justifyContent: 'flex-start', paddingTop: 14, paddingHorizontal: 5, gap: 6 },
  catTileText: { width: '100%', height: 30, fontSize: 11.5, lineHeight: 15, fontWeight: '700', color: C.ink2, textAlign: 'center' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginTop: 14, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderLeftWidth: 3.5, borderLeftColor: C.gold, borderRadius: R.md, padding: 12 },
  noticeText: { flex: 1, color: C.ink2, fontSize: 13, lineHeight: 18, fontWeight: '500' },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, marginTop: 16, marginBottom: 12 },
  count: { fontSize: 13, color: C.muted, fontWeight: '600', flex: 1 },
  sort: { paddingHorizontal: 10, height: 30, borderRadius: 9, justifyContent: 'center', backgroundColor: '#fff', borderWidth: 1, borderColor: C.line },
  sortOn: { borderColor: C.primary, backgroundColor: C.primarySoft },
  sortText: { fontSize: 12, fontWeight: '700', color: C.ink2 },
  wHero: { backgroundColor: C.navy, ...grad.navyHero, borderRadius: 20, padding: 18, flexDirection: 'row', alignItems: 'center', ...shadow.md },
  wInfo: { borderRadius: 10, padding: 10, marginTop: 12 },
  groupTitle: { fontSize: 15, fontWeight: '800', color: C.ink, marginTop: 20 },
  oHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 9 },
  oCode: { fontWeight: '800', fontSize: 13 },
  oName: { fontSize: 15, fontWeight: '800', color: C.ink, lineHeight: 20 },
  oFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.line },
  filterSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: C.primarySoft,
    borderWidth: 1,
    borderColor: C.primaryBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12,
  },
  filterSummaryText: { fontSize: 12.5, fontWeight: '700', color: C.primary, flex: 1 },
  filterClearText: { fontSize: 12.5, fontWeight: '800', color: C.primary },
  profile: { backgroundColor: C.navy, ...grad.navyHero, padding: 16, paddingTop: 20, paddingBottom: 46, borderBottomLeftRadius: 26, borderBottomRightRadius: 26, overflow: 'hidden', position: 'relative' },
  profileOrbTop: { position: 'absolute', top: -44, right: -34, width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(255,255,255,0.06)' },
  avatar: { width: 60, height: 60, borderRadius: 20, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'rgba(255,255,255,0.3)' },
  avatarText: { fontSize: 26, fontWeight: '900', color: C.primary },
  pName: { color: '#fff', fontSize: 19, fontWeight: '800' },
  pPhone: { color: 'rgba(255,255,255,0.75)', marginTop: 2, fontSize: 13 },
  tier: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginTop: 6, backgroundColor: 'rgba(245,158,11,0.22)', borderWidth: 1, borderColor: 'rgba(253,230,138,0.4)' },
  tierText: { color: '#FEF3C7', fontSize: 11.5, fontWeight: '800' },
  tierBox: { marginTop: 16, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  pStats: { flexDirection: 'row', backgroundColor: '#fff', marginHorizontal: 16, marginTop: -28, borderRadius: 16, paddingVertical: 13, borderWidth: 1, borderColor: 'rgba(226,232,240,0.8)', ...shadow.md },
  pStatIcon: { width: 22, height: 22, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  groupLabel: { fontSize: 15.5, fontWeight: '800', color: C.ink, marginBottom: 10, marginLeft: 2, letterSpacing: -0.2 },
  menuCard: { backgroundColor: C.card, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(226,232,240,0.85)', ...shadow.sm },
  actTabBar: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  actTabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, paddingHorizontal: 4, position: 'relative' },
  actTabText: { fontSize: 13, fontWeight: '600', color: C.muted, flexShrink: 1 },
  actTabTextOn: { color: C.navy, fontWeight: '800' },
  actTabCount: { minWidth: 18, height: 18, borderRadius: 9, backgroundColor: C.surface, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  actTabCountOn: { backgroundColor: C.primarySoft },
  actTabCountText: { fontSize: 11, fontWeight: '700', color: C.muted },
  actTabCountTextOn: { color: C.primary, fontWeight: '800' },
  actTabIndicator: { position: 'absolute', bottom: 0, left: 16, right: 16, height: 3, borderRadius: 2, backgroundColor: '#F59E0B' },
  miniStepper: { flexDirection: 'row', gap: 6, marginTop: 12, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  miniStepBar: { width: '100%', height: 3.5, borderRadius: 2, backgroundColor: C.line },
  miniStepText: { fontSize: 10, color: C.muted, marginTop: 4, fontWeight: '600', textAlign: 'center' },
});
