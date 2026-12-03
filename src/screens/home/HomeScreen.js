import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Animated, Easing, Image } from 'react-native';
import { C, R, shadow, toneOf, grad } from '../../theme';
import {
  CATEGORIES, SERVICES, REPAIR_SERVICES, ALL_SERVICES, COMMITMENTS, SERVICE_TYPES, TIPS, CAT_SHORT, HOTLINE, catLabel, catIcon, getService, formatVND, normalize, tierOf,
} from '../../constants/data';
import { useApp, customerStatusMeta, amountRemaining, countValidVouchers } from '../../context';
import { useScreenActive } from '../../navigation/ScreenActiveContext';
import {
  Tap, IconBtn, IconBox, Card, SectionTitle, ServiceCard, Sheet, Btn, StatusChip, Media, Badge, ui, HScroll, AppIcon,
} from '../../components';

// Dịch vụ nổi bật: 6 dịch vụ đầu của danh mục backend (danh mục nạp sau khi mở app nên lấy lúc vẽ màn hình).
const popularServices = () => SERVICES.slice(0, 6);
const COMMIT_ICON = ['clock', 'award', 'handshake', 'smile'];

const PARTNER_ROWS = [
  [
    { name: 'NANOMAX', sub: 'Âm thanh chuyên nghiệp', weight: '900' },
    { name: 'Panasonic', weight: '900' },
    { name: 'SONY', weight: '900', letterSpacing: 1.5 },
    { name: 'Teka', weight: '900', italic: true },
    { name: 'beko', weight: '900', underline: true },
    { name: 'FUJI SMART', badge: 'F', weight: '700' },
    { name: 'CHUNGHO', badge: 'C', weight: '800' },
    { name: 'Makano', sub: 'CAO CẤP', weight: '800' },
  ],
  [
    { name: 'JBL', badge: 'JBL', weight: '900' },
    { name: 'BOSS', badge: 'B', weight: '800' },
    { name: 'HAWOO', badge: 'H', weight: '800' },
    { name: 'coway', weight: '900', size: 17 },
    { name: 'SKYWORTH', weight: '900', letterSpacing: 0.6 },
    { name: 'Boston', sub: 'ACOUSTICS', badge: 'b', weight: '700' },
    { name: 'LG', badge: 'LG', weight: '900' },
    { name: 'Samsung', weight: '900' },
  ],
  [
    { name: 'Comfee', weight: '900', italic: true, size: 17 },
    { name: 'Nagakawa', weight: '900', size: 16 },
    { name: 'SUMICO', badge: 'S', weight: '900', letterSpacing: 0.8 },
    { name: 'Electrolux', badge: 'E', weight: '800', size: 15 },
    { name: 'Daikin', weight: '900', italic: true, size: 16 },
    { name: 'Toshiba', weight: '900', size: 15 },
    { name: 'Casper', weight: '800', letterSpacing: 1 },
  ],
];

function PartnerBrandItem({ item }) {
  return (
    <View style={st.partnerItem}>
      {item.badge ? (
        <View style={[st.partnerBadge, { backgroundColor: C.surface }]}>
          <Text style={st.partnerBadgeText}>{item.badge}</Text>
        </View>
      ) : null}
      <View style={{ justifyContent: 'center' }}>
        <Text
          style={[
            st.partnerLogoText,
            {
              color: C.ink2,
              fontWeight: item.weight || '800',
              fontSize: item.size || 15,
              fontStyle: item.italic ? 'italic' : 'normal',
              letterSpacing: item.letterSpacing || 0,
              textDecorationLine: item.underline ? 'underline' : 'none',
            },
          ]}
        >
          {item.name}
        </Text>
        {item.sub ? <Text style={st.partnerSubText}>{item.sub}</Text> : null}
      </View>
    </View>
  );
}

function PartnerMarqueeRow({ items, direction = 'right', duration = 22000 }) {
  const anim = useRef(new Animated.Value(0)).current;
  const screenActive = useScreenActive();
  const ROW_WIDTH = items.length * 132;

  useEffect(() => {
    if (!screenActive) return undefined;
    anim.setValue(0);
    const loop = Animated.loop(
      Animated.timing(anim, {
        toValue: 1,
        duration,
        easing: Easing.linear,
        useNativeDriver: false,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [anim, duration, screenActive]);

  const translateX = anim.interpolate({
    inputRange: [0, 1],
    outputRange: direction === 'right' ? [-ROW_WIDTH, 0] : [0, -ROW_WIDTH],
  });

  const repeated = [...items, ...items, ...items];

  return (
    <View style={st.marqueeRowClip}>
      <Animated.View style={[st.marqueeTrack, { transform: [{ translateX }] }]}>
        {repeated.map((it, idx) => (
          <PartnerBrandItem key={`${it.name}-${idx}`} item={it} />
        ))}
      </Animated.View>
    </View>
  );
}

export default function HomeScreen() {
  const { s, a, d, nav, ui: u } = useApp();
  // Vừa đăng nhập, chưa có dữ liệu đầu tiên: hiện khung chờ thay vì "0 điểm / Thêm địa chỉ" (dễ tưởng mất dữ liệu).
  const loadingFirst = s.customerSynced === false;
  const [commit, setCommit] = useState(null);
  const [tip, setTip] = useState(null);
  // Mẹo -> dịch vụ liên quan trong danh mục backend (tìm theo từ khóa trong tên, không viết cứng mã dịch vụ).
  const tipService = tip ? ALL_SERVICES.find((x) => normalize(x.name).includes(tip.keyword)) : null;
  const firstName = (s.user.name || d.address?.name || '').trim().split(' ').pop();
  const active = d.activeOrders[0];
  const activeSvc = active ? getService(active.items?.[0]?.id) : null;

  const openType = (id) => (id === 'bao-hanh' ? nav.warranty() : nav.services(id));

  return (
    <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 28 }}>
      {/* ---------------- Header ---------------- */}
      <View style={st.header}>
        <View style={st.headerOrbTop} pointerEvents="none" />
        <View style={st.headerOrbBottom} pointerEvents="none" />
        <View style={st.headRow}>
          <View style={{ flex: 1, marginRight: 8, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Image source={require('../../../assets/app-icon.png')} style={st.homeBrandLogo} resizeMode="cover" accessibilityLabel="Biểu trưng Thợ Minh Đức" />
            <View style={{ flex: 1 }}>
              <Text style={st.hello} numberOfLines={1}>
                {firstName ? `Xin chào, ${firstName}` : 'Xin chào Quý khách'}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                <Text style={st.brand} numberOfLines={1}>Thợ Minh Đức</Text>
                <View style={st.officialTag}>
                  <AppIcon name="shield-check" size={9.5} color="#FDE68A" strokeWidth={2.6} />
                  <Text style={st.officialText}>CHÍNH HÃNG</Text>
                </View>
              </View>
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <IconBtn icon="bell" dark badge={d.unread} onPress={() => nav.push('notifications')} label="Thông báo" />
            <IconBtn icon="shopping-cart" dark badge={d.cartCount} onPress={() => nav.push('cart')} label="Giỏ hàng" />
          </View>
        </View>
        <Tap style={st.addr} onPress={() => nav.push(d.address ? 'addresses' : 'address-form')}>
          <View style={st.addrIconWrap}>
            <AppIcon name="map-pin" size={14} color="#FDE68A" strokeWidth={2.3} />
          </View>
          <View style={{ flex: 1, marginLeft: 9 }}>
            <Text style={st.addrLabel}>Địa chỉ phục vụ</Text>
            {loadingFirst
              ? <View style={st.skelAddr} accessibilityLabel="Đang tải địa chỉ" />
              : <Text style={st.addrText} numberOfLines={1}>{d.address ? d.address.full : 'Thêm địa chỉ của bạn'}</Text>}
          </View>
          <AppIcon name="chevron-right" size={17} color="rgba(255,255,255,0.75)" strokeWidth={2.2} />
        </Tap>
        <Tap style={st.search} onPress={() => nav.push('search')}>
          <AppIcon name="search" size={18} color={C.primary} strokeWidth={2.2} />
          <Text style={st.searchText} numberOfLines={1}>Tìm dịch vụ: vệ sinh máy lạnh, sạc gas…</Text>
          <View style={st.searchPill}>
            <Text style={st.searchPillText}>Tìm</Text>
          </View>
        </Tap>
      </View>

      {/* ---------------- Quick stats ---------------- */}
      <View style={st.stats}>
        {[
          { value: s.points, label: 'Điểm tích luỹ', icon: 'award', color: '#D97706', bg: '#FEF3C7', onPress: () => nav.push('rewards') },
          { value: d.activeOrders.length, label: 'Đang xử lý', icon: 'clock', color: C.primary, bg: C.primarySoft, onPress: () => nav.activity('active') },
          {
            value: countValidVouchers(s.myVouchers, s.publicVouchers),
            label: 'Mã giảm giá',
            icon: 'ticket',
            color: C.green,
            bg: C.greenSoft,
            onPress: () => nav.push('rewards'),
          },
        ].map((x, i) => (
          <Tap key={x.label} style={[st.stat, i > 0 && st.statBorder]} onPress={x.onPress}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <View style={[st.statIconDot, { backgroundColor: x.bg }]}>
                <AppIcon name={x.icon} size={12} color={x.color} strokeWidth={2.3} />
              </View>
              {loadingFirst
                ? <View style={st.skelStat} accessibilityLabel={`Đang tải ${x.label}`} />
                : <Text style={st.statValue}>{x.value}</Text>}
            </View>
            <Text style={st.statLabel}>{x.label}</Text>
          </Tap>
        ))}
      </View>

      <View style={{ paddingHorizontal: 16 }}>
        {/* ---------------- Đơn đang xử lý ---------------- */}
        {active ? (() => {
          const activeMeta = customerStatusMeta(active);
          const miniIdx = active.status === 'done'
            ? 3
            : ['diagnosing', 'quoted', 'repairing', 'pending_payment', 'partially_paid', 'out_of_warranty'].includes(active.status)
              ? (active.status === 'quoted' && !active.travelStartedAt && !active.arrivedAt && !active.checkIn ? 0 : 2)
              : active.status === 'onway'
                ? 1
                : 0;
          const MINI_STEPS = ['Tiếp nhận', 'Di chuyển', 'Thực hiện', 'Hoàn tất'];
          return (
            <Card style={[st.activeCard, { borderLeftWidth: 3.5, borderLeftColor: activeMeta.fg }]} onPress={() => nav.push('order', { code: active.code })}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Media item={activeSvc} height={52} width={52} radius={14} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <Text style={st.activeCode}>{active.code}</Text>
                    <StatusChip status={active.status} meta={activeMeta} />
                  </View>
                  <Text style={st.activeName} numberOfLines={1}>{activeSvc?.name || active.items?.[0]?.name || 'Dịch vụ kỹ thuật'}</Text>
                  <Text style={ui.meta} numberOfLines={1}>
                    {active.status === 'quoted'
                      ? (active.quote?.isExternalFinalization ? 'Thợ đã gửi chi phí cuối chờ xác nhận' : 'Có báo giá chờ bạn duyệt')
                      : active.status === 'pending_payment' && active.kind !== 'warranty' && active.kind !== 'followup' && amountRemaining(active) > 0
                        ? `Cần thanh toán ${formatVND(amountRemaining(active))}`
                        : `${active.dateLabel} · ${active.slot}`}
                  </Text>
                </View>
                {active.status === 'quoted' ? (
                  <Btn
                    title={active.quote?.isExternalFinalization ? 'Xác nhận' : 'Duyệt'}
                    small
                    variant="primary"
                    onPress={() => nav.push('order', { code: active.code })}
                  />
                ) : active.status === 'pending_payment' && active.kind !== 'warranty' && active.kind !== 'followup' && amountRemaining(active) > 0 ? (
                  <Btn
                    title="Thanh toán"
                    small
                    variant="primary"
                    onPress={() => nav.push('order', { code: active.code })}
                  />
                ) : (
                  <AppIcon name="chevron-right" size={18} color={C.faint} strokeWidth={2.2} />
                )}
              </View>
              <View style={st.miniStepper}>
                {MINI_STEPS.map((lbl, i) => {
                  const done = i <= miniIdx;
                  const isCur = i === miniIdx;
                  return (
                    <View key={lbl} style={{ flex: 1, alignItems: 'center' }}>
                      <View style={[st.miniStepBar, done && { backgroundColor: C.primary }, isCur && { backgroundColor: '#F59E0B' }]} />
                      <Text style={[st.miniStepText, done && { color: C.ink2, fontWeight: '700' }, isCur && { color: C.primary, fontWeight: '800' }]} numberOfLines={1}>
                        {lbl}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </Card>
          );
        })() : null}

        {/* ---------------- Loại dịch vụ ---------------- */}
        <View style={st.types}>
          {SERVICE_TYPES.map((t) => (
            <Tap key={t.id} style={st.type} onPress={() => openType(t.id)}>
              <View style={st.typeIcon}><AppIcon icon={t.icon} size={23} color={C.primary} strokeWidth={2} /></View>
              <Text style={st.typeLabel}>{t.label}</Text>
            </Tap>
          ))}
        </View>

        {/* ---------------- Danh mục thiết bị ---------------- */}
        <SectionTitle title="Danh mục dịch vụ" action="Tất cả" onAction={() => nav.services('bao-duong')} />
        <View style={st.catsCard}>
          <View style={st.cats}>
            {CATEGORIES.map((c) => {
              const tone = toneOf(c.id);
              const targetTab = SERVICES.some((x) => x.category === c.id)
                ? 'bao-duong'
                : (REPAIR_SERVICES.some((x) => x.category === c.id) ? 'sua-chua' : 'tron-doi');
              return (
                <Tap key={c.id} style={st.cat} onPress={() => nav.services(targetTab, c.id)}>
                  <View style={[st.catIcon, { backgroundColor: tone.bg }]}><AppIcon icon={c.icon} size={23} color={tone.fg} strokeWidth={2} /></View>
                  <Text style={st.catLabel} numberOfLines={1}>{CAT_SHORT[c.id]}</Text>
                </Tap>
              );
            })}
            <Tap style={st.cat} onPress={() => nav.push('search')}>
              <View style={[st.catIcon, { backgroundColor: C.surface }]}><AppIcon name="search" size={21} color={C.ink2} strokeWidth={2} /></View>
              <Text style={st.catLabel}>Tìm thêm</Text>
            </Tap>
          </View>
        </View>

        {/* ---------------- Ưu đãi ---------------- */}
        <SectionTitle title="Ưu đãi cho bạn" action="Quyền lợi" onAction={() => nav.push('rewards')} style={{ marginTop: 14 }} />
      </View>
      <HScroll contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}>
        {[
          // Mã ưu đãi công khai thật từ backend (GET /customer/vouchers/catalog); chưa có thì không hiện thẻ mã.
          ...(s.publicVouchers || []).slice(0, 2).map((v) => ({ bg: C.navy, gradStyle: grad.navyCard, fg: '#fff', tag: `MÃ ${v.code}`, title: v.label, body: v.min ? `Cho đơn từ ${formatVND(v.min)}` : 'Nhập mã ở bước đặt lịch', icon: 'ticket', onPress: () => nav.push('rewards') })),
          ...(SERVICES[0] ? [{ bg: C.primary, gradStyle: grad.primaryBtn, fg: '#fff', tag: 'NỔI BẬT', title: `${SERVICES[0].name} ${formatVND(SERVICES[0].price)}`, body: SERVICES[0].warrantyDays > 0 ? `Bảo hành ${SERVICES[0].warrantyDays} ngày` : (SERVICES[0].warrantyDays === 0 || SERVICES[0].warrantyDays === null ? 'Đặt lịch tận nhà · Báo giá minh bạch' : `Bảo hành ${tierOf(s.lifetimePoints || 0).cur.warrantyDays || 60} ngày`), icon: SERVICES[0].icon || 'wrench', onPress: () => nav.push('detail', { id: SERVICES[0].id }) }] : []),
          { bg: C.navy2, gradStyle: grad.navyCard, fg: '#fff', tag: 'TIẾT KIỆM', title: 'Bảo dưỡng định kỳ', body: 'Nhắc lịch tự động, ưu đãi dài lâu', icon: 'infinity', onPress: () => nav.services('tron-doi') },
        ].map((b) => (
          <Tap key={b.tag} style={[st.promo, { backgroundColor: b.bg }, b.gradStyle]} onPress={b.onPress}>
            <View style={st.promoIcon}><AppIcon icon={b.icon} size={36} color="rgba(255,255,255,0.28)" strokeWidth={1.8} /></View>
            <Text style={[st.promoTag, { color: b.fg, borderColor: b.fg }]}>{b.tag}</Text>
            <Text style={[st.promoTitle, { color: b.fg }]} numberOfLines={2}>{b.title}</Text>
            <Text style={[st.promoBody, { color: b.fg }]} numberOfLines={1}>{b.body}</Text>
          </Tap>
        ))}
      </HScroll>

      {/* ---------------- Dịch vụ phổ biến ---------------- */}
      <View style={{ paddingHorizontal: 16 }}>
        <SectionTitle title="Được đặt nhiều nhất" action="Xem tất cả" onAction={() => nav.services('bao-duong')} />
      </View>
      <HScroll contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 4 }}>
        {popularServices().map((it) => <ServiceCard key={it.id} item={it} style={{ width: 168 }} />)}
      </HScroll>

      <View style={{ paddingHorizontal: 16 }}>
        {/* ---------------- Cam kết ---------------- */}
        <SectionTitle title="Cam kết chất lượng dịch vụ" />
        <View style={st.commitGrid}>
          {COMMITMENTS.map((c, i) => (
            <Tap key={c.title} style={st.commit} onPress={() => setCommit(c)}>
              <AppIcon icon={COMMIT_ICON[i]} size={24} color={C.primary} strokeWidth={2.1} />
              <Text style={st.commitTitle}>{c.title}</Text>
              <Text style={st.commitSub} numberOfLines={2}>{c.sub}</Text>
            </Tap>
          ))}
        </View>

        {/* ---------------- Mẹo hay ---------------- */}
        <SectionTitle title="Cẩm nang thiết bị" />
      </View>
      <HScroll contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}>
        {TIPS.map((t) => (
          <Tap key={t.id} style={st.tip} onPress={() => setTip(t)}>
            <View style={[st.tipMedia, { backgroundColor: toneOf(t.category).bg }]}><AppIcon icon={t.icon} size={34} color={toneOf(t.category).fg} strokeWidth={1.9} /></View>
            <View style={{ padding: 12 }}>
              <Text style={st.tipTitle} numberOfLines={2}>{t.title}</Text>
              <Text style={ui.meta}>Cẩm nang thiết bị</Text>
            </View>
          </Tap>
        ))}
      </HScroll>

      <View style={{ paddingHorizontal: 16 }}>
        {/* ---------------- Đối tác ---------------- */}
        <View style={st.partnerHead}>
          <View style={st.partnerAccentBar} />
          <Text style={st.partnerHeadTitle}>Đối tác</Text>
        </View>
        <View style={st.partnerBoard}>
          <PartnerMarqueeRow items={PARTNER_ROWS[0]} direction="right" duration={24000} />
          <PartnerMarqueeRow items={PARTNER_ROWS[1]} direction="left" duration={22000} />
          <PartnerMarqueeRow items={PARTNER_ROWS[2]} direction="right" duration={25000} />
        </View>

        {/* ---------------- Tổng đài ---------------- */}
        <Tap style={st.hotline} onPress={u.call}>
          <IconBox icon="headphones" color="#fff" size={46} bg="rgba(255,255,255,0.15)" radius={14} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 12 }}>Cần hỗ trợ? Gọi miễn phí</Text>
            <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800', marginTop: 2 }}>{HOTLINE}</Text>
          </View>
          <Badge text="7:30 – 22:00" fg={C.primary} bg="#fff" />
        </Tap>
      </View>

      {/* ---------------- Sheets ---------------- */}
      <Sheet visible={!!commit} onClose={() => setCommit(null)} title={commit?.title || ''}>
        <Text style={st.sheetSub}>{commit?.sub}</Text>
        <Text style={st.sheetBody}>{commit?.detail}</Text>
      </Sheet>
      <Sheet
        visible={!!tip}
        onClose={() => setTip(null)}
        title="Mẹo hay"
        footer={tip ? (
          tipService
            ? <Btn title={`Đặt ${tipService.name}`} onPress={() => { const id = tipService.id; setTip(null); nav.push('detail', { id }); }} />
            : <Btn title="Xem dịch vụ" onPress={() => { setTip(null); nav.services(); }} />
        ) : null}
      >
        <Text style={[st.cardTitle, { fontSize: 18, lineHeight: 24 }]}>{tip?.title}</Text>
        <Text style={st.sheetBody}>{tip?.body}</Text>
      </Sheet>
    </ScrollView>
  );
}

export const st = StyleSheet.create({
  header: { backgroundColor: C.navy, ...grad.navyHero, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 46, borderBottomLeftRadius: 26, borderBottomRightRadius: 26, overflow: 'hidden', position: 'relative' },
  headerOrbTop: { position: 'absolute', top: -48, right: -36, width: 160, height: 160, borderRadius: 80, backgroundColor: 'rgba(255,255,255,0.06)' },
  headerOrbBottom: { position: 'absolute', bottom: -56, left: -40, width: 140, height: 140, borderRadius: 70, backgroundColor: 'rgba(56,189,248,0.08)' },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  homeBrandLogo: { width: 42, height: 42, borderRadius: 12, backgroundColor: '#fff' },
  hello: { color: 'rgba(255,255,255,0.78)', fontSize: 12, fontWeight: '500' },
  brand: { color: '#fff', fontSize: 16.5, fontWeight: '900', letterSpacing: -0.2 },
  officialTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(253,230,138,0.35)',
  },
  officialText: { color: '#FEF3C7', fontSize: 9, fontWeight: '900', letterSpacing: 0.4 },
  addr: { flexDirection: 'row', alignItems: 'center', marginTop: 14, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 12, paddingHorizontal: 11, paddingVertical: 9, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  addrIconWrap: { width: 28, height: 28, borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  addrLabel: { color: 'rgba(255,255,255,0.68)', fontSize: 10.5, fontWeight: '600' },
  addrText: { color: '#fff', fontSize: 13.5, fontWeight: '700', marginTop: 1 },
  search: { marginTop: 12, height: 46, borderRadius: 14, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 6, gap: 9, ...shadow.sm },
  searchText: { color: C.faint, fontSize: 13.5, flex: 1 },
  searchPill: { backgroundColor: C.primarySoft, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  searchPillText: { color: C.primary, fontSize: 12, fontWeight: '800' },
  stats: { flexDirection: 'row', backgroundColor: '#fff', marginHorizontal: 16, marginTop: -28, borderRadius: 16, paddingVertical: 12, borderWidth: 1, borderColor: 'rgba(226,232,240,0.8)', ...shadow.md },
  stat: { flex: 1, alignItems: 'center' },
  statBorder: { borderLeftWidth: 1, borderLeftColor: C.line },
  statIconDot: { width: 22, height: 22, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  statValue: { fontSize: 16.5, fontWeight: '900', color: C.ink, fontVariant: ['tabular-nums'] },
  skelStat: { width: 34, height: 18, borderRadius: 6, backgroundColor: C.line, marginBottom: 3 },
  skelAddr: { width: '70%', height: 14, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.35)', marginTop: 4 },
  statLabel: { fontSize: 11, color: C.muted, marginTop: 4, fontWeight: '600', textAlign: 'center' },
  activeCard: { marginTop: 14, borderColor: C.line, backgroundColor: C.card, padding: 14 },
  activeCode: { fontSize: 12, fontWeight: '800', color: C.ink2 },
  activeName: { fontSize: 14, fontWeight: '700', color: C.ink, marginTop: 4 },
  miniStepper: { flexDirection: 'row', gap: 6, marginTop: 12, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  miniStepBar: { width: '100%', height: 3.5, borderRadius: 2, backgroundColor: C.line },
  miniStepText: { fontSize: 10, color: C.muted, marginTop: 4, fontWeight: '600', textAlign: 'center' },
  types: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 18 },
  type: { alignItems: 'center', width: '23.5%' },
  typeIcon: { width: 52, height: 52, borderRadius: 16, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', ...shadow.sm, borderWidth: 1, borderColor: 'rgba(226,232,240,0.9)' },
  typeLabel: { fontSize: 12, fontWeight: '700', color: C.ink2, marginTop: 7, textAlign: 'center' },
  catsCard: { backgroundColor: C.card, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 6, borderWidth: 1, borderColor: 'rgba(226,232,240,0.85)', ...shadow.sm },
  cats: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  cat: { width: '25%', alignItems: 'center' },
  catIcon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  catLabel: { fontSize: 11.5, color: C.ink2, marginTop: 6, fontWeight: '600', textAlign: 'center' },
  cardTitle: { fontSize: 15, fontWeight: '800', color: C.ink },
  body: { fontSize: 13, color: C.ink2, lineHeight: 19 },
  promo: { width: 250, height: 138, borderRadius: 20, padding: 16, overflow: 'hidden', justifyContent: 'flex-end' },
  promoIcon: { position: 'absolute', right: 14, top: 12 },
  promoTag: { alignSelf: 'flex-start', fontSize: 10, fontWeight: '800', borderWidth: 1, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, marginBottom: 8, opacity: 0.9 },
  promoTitle: { fontSize: 18, fontWeight: '900', letterSpacing: -0.3 },
  promoBody: { fontSize: 12, marginTop: 4, opacity: 0.85, fontWeight: '500' },
  commitGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  commit: { width: '48.5%', backgroundColor: C.card, borderRadius: R.lg, padding: 14, ...shadow.sm, borderWidth: 1, borderColor: C.line },
  commitTitle: { fontSize: 15, fontWeight: '800', color: C.ink, marginTop: 8 },
  commitSub: { fontSize: 12, color: C.muted, marginTop: 4, lineHeight: 17 },
  tip: { width: 220, backgroundColor: C.card, borderRadius: R.lg, overflow: 'hidden', ...shadow.sm, borderWidth: 1, borderColor: C.line },
  tipMedia: { height: 92, alignItems: 'center', justifyContent: 'center' },
  tipTitle: { fontSize: 14, fontWeight: '700', color: C.ink, lineHeight: 19 },
  partnerHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 24, marginBottom: 12 },
  partnerAccentBar: { width: 4, height: 20, borderRadius: 2, backgroundColor: C.primary },
  partnerHeadTitle: { fontSize: 18, fontWeight: '800', color: C.ink, letterSpacing: -0.3 },
  partnerBoard: {
    backgroundColor: C.card,
    borderRadius: 18,
    paddingVertical: 14,
    gap: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: C.line,
    ...shadow.sm,
  },
  marqueeRowClip: {
    width: '100%',
    overflow: 'hidden',
    height: 36,
    justifyContent: 'center',
  },
  marqueeTrack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  partnerItem: {
    width: 132,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  partnerBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 5,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: C.line,
  },
  partnerBadgeText: {
    color: C.ink2,
    fontSize: 10,
    fontWeight: '900',
  },
  partnerLogoText: {
    lineHeight: 18,
  },
  partnerSubText: {
    fontSize: 7.5,
    fontWeight: '700',
    color: C.muted,
    letterSpacing: 0.4,
    marginTop: -1,
  },
  hotline: { marginTop: 24, backgroundColor: C.navy, ...grad.navyCard, borderRadius: 20, padding: 16, flexDirection: 'row', alignItems: 'center', ...shadow.md },
  sheetSub: { fontSize: 14, color: C.primary, fontWeight: '700', marginBottom: 10 },
  sheetBody: { fontSize: 15, color: C.ink2, lineHeight: 23 },
});

