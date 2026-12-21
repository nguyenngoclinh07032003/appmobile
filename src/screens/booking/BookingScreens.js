import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Image, Platform, Alert } from 'react-native';
import { C, R, shadow } from '../../theme';
import {
  getService, formatVND, discountOf, isEstimate, isClean, durationText, featureFor, stepsFor, videoFor,
  COMMITMENTS, ALL_SERVICES, PAYMENTS, PAYMENT_METHODS, noteFor, voucherDiscount, normalize,
  catLabel, catIcon, MATERIALS, SITE_CONDITIONS, tierOf, comboDiscountFor, CATEGORIES,
  resolveServiceWarrantyDays,
} from '../../constants/data';
import {
  useApp, cartTotal, fmtDate, getValidVouchers,
  getNonWorkingDayInfo, findFirstWorkingDayIndex,
} from '../../context';
import { hrmssApi } from '../../services/api';
import {
  Tap, Btn, IconBtn, IconBox, Card, TopBar, SectionTitle, Media, Badge, Stars, Stepper, Sheet, Radio, Field,
  SelectRow, Segmented, Checkbox, EmptyState, ServiceCard, Price, Chip, ui, HScroll, AppIcon,
  TimeRangeSlider, minutesToSlotStr,
} from '../../components';
import { pickImage, validateVietnamesePhone, validateStreetAddress, validateContactName, sanitizeVnPhoneInput } from '../../utils';
import {
  getCheckInLocation,
  geocodeAddress,
  reverseGeocodeAddress,
  matchHanoiWardFromAddress,
  formatSuggestedStreet,
  formatReverseGeocodeSummary,
  distanceKm,
} from '../../utils/geo';
import { primaryImagePath, toServiceImageUrl } from '../../utils/serviceImage';
import {
  nextDays, minSelectableMinute, defaultSelectableMinute, MAX_DAY_MINUTE, LEAD_MINUTES, SLOT_STEP_MINUTES,
} from '../../utils/dateTime';
import { OTP_TTL_MINUTES, BASE_WARRANTY_DAYS } from '../../constants';
import {
  callAction, errorText, useBusy, NotFoundView,
} from '../shared/actionHelpers';

const COMMIT_ICON = ['clock', 'award', 'handshake', 'smile'];
// Điểm trung bình hiển thị 1 chữ số thập phân (4.666… → 4.7).
const fmtRating = (v) => (v == null || Number.isNaN(Number(v)) ? '' : Number(v).toFixed(1));
const checkoutWarrantyLabel = (lines = [], curTier = null) => {
  const knownDays = (lines || []).map((l) => resolveServiceWarrantyDays(l?.svc));
  const posDays = [...new Set(knownDays.filter((d) => typeof d === 'number' && d > 0))].sort((a, b) => a - b);
  if (posDays.length === 1 && knownDays.every((d) => d === posDays[0])) {
    return `Bảo hành ${posDays[0]} ngày theo dịch vụ`;
  }
  if (posDays.length >= 2 && knownDays.every((d) => typeof d === 'number' && d > 0)) {
    return `Bảo hành ${posDays[0]}–${posDays[posDays.length - 1]} ngày theo từng dịch vụ`;
  }
  if (posDays.length >= 1) {
    return `Bảo hành đến ${posDays[posDays.length - 1]} ngày cho dịch vụ áp dụng`;
  }
  if (knownDays.length > 0 && knownDays.every((d) => d === 0 || d === null)) {
    return 'Dịch vụ đã chọn không áp dụng bảo hành';
  }
  return `Bảo hành tiêu chuẩn ${curTier?.warrantyDays || BASE_WARRANTY_DAYS} ngày`;
};
// Id người dùng backend của tài khoản đang đăng nhập (auth.id dạng "be-<user_id>").
const authUserId = (auth) => {
  const raw = auth?.userId ?? auth?.user_id ?? auth?.id;
  return raw == null ? '' : String(raw).replace(/^be-/, '');
};

// CHI TIẾT DỊCH VỤ
export function DetailScreen({ params }) {
  const { s, a, d, nav } = useApp();
  const service = getService(params.id);
  const [more, setMore] = useState(false);
  const [showVideo, setShowVideo] = useState(false);
  const [showMatPrice, setShowMatPrice] = useState(false);
  useEffect(() => {
    if (!service?.dbId) return;
    // Tải nền: lỗi mạng không được làm vỡ màn hình (đã có dữ liệu dự phòng).
    callAction(a.loadServiceReviews, service.dbId).catch(() => {});
    callAction(a.loadServiceDetail, service.dbId).catch(() => {});
  }, [service?.dbId]);
  if (!service) return <NotFoundView title="Không tìm thấy dịch vụ" body="Dịch vụ này hiện không còn khả dụng." onBack={nav.back} />;
  const curTier = tierOf(s.lifetimePoints || 0).cur;
  const isLifetimeSvc = service.kind === 'lifetime';
  const catMaterials = MATERIALS.filter((m) => m.category === service.category || m.category === 'all');
  const discount = discountOf(service);
  const detail = (s.serviceDetails || {})[service.dbId] || null;
  const reviewData = (s.serviceReviews || {})[service.dbId] || null;
  const ratingAvg = reviewData?.summary?.rating_average ?? detail?.ratingAverage ?? null;
  const ratingCount = reviewData?.summary?.rating_count ?? detail?.ratingCount ?? 0;
  const myId = authUserId(s.auth);
  const reviews = (reviewData?.items || []).map((r) => ({
    name: r.customer_display_name || 'Khách hàng',
    stars: r.rating,
    date: r.created_at ? fmtDate(new Date(r.created_at).getTime()) : '',
    text: r.review_text || '',
    // Đánh dấu "Bạn" khi backend báo is_mine hoặc user id người viết khớp tài khoản đang đăng nhập.
    mine: r.is_mine === true || r.mine === true
      || (!!myId && [r.user_id, r.customer_user_id, r.reviewer_user_id].some((x) => x != null && String(x) === myId)),
  }));
  const related = ALL_SERVICES.filter((x) => x.category === service.category && x.id !== service.id).slice(0, 6);
  const video = videoFor(service);
  // Mô tả + các bước chuẩn lấy từ backend; chưa tải được thì dùng mô tả chung theo loại dịch vụ.
  const steps = detail?.steps?.length ? detail.steps.map((x) => ({ title: x.title, items: x.items || [] })) : stepsFor(service);
  const description = detail?.description || featureFor(service);
  const inCart = s.cart.find((c) => c.id === service.id)?.qty || 0;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
        <View>
          {/* Ảnh chính trong images[] của API chi tiết; chưa tải xong thì dùng ảnh đại diện của danh sách. */}
          <Media item={service} height={260} uri={toServiceImageUrl(primaryImagePath(detail?.images))} />
          <View style={bx.floatBar}>
            <IconBtn icon="chevron-left" onPress={nav.back} style={bx.floatBtn} label="Quay lại" />
            <IconBtn icon="shopping-cart" badge={d.cartCount} onPress={() => nav.push('cart')} style={bx.floatBtn} label="Giỏ hàng" />
          </View>
        </View>

        <View style={bx.sheet}>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: C.primarySoft, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 }}>
              <AppIcon icon={catIcon(service.category)} size={13} color={C.primary} strokeWidth={2.2} />
              <Text style={{ fontSize: 11, fontWeight: '800', color: C.primary }}>{catLabel(service.category)}</Text>
            </View>
            {isEstimate(service) ? <Badge text="Giá tham khảo" fg={C.goldInk} bg={C.goldSoft} /> : null}
          </View>
          <Text style={bx.name}>{service.name}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
            {ratingCount > 0 && ratingAvg != null ? <Stars value={Math.round(ratingAvg)} size={13} /> : null}
            <Text style={ui.meta}>
              {ratingCount ? `${fmtRating(ratingAvg)} · ${ratingCount.toLocaleString('vi-VN')} đánh giá` : 'Chưa có đánh giá'}
            </Text>
          </View>
          <View style={bx.priceRow}>
            <Text style={bx.price}>{formatVND(service.price)}</Text>
            {discount > 0 ? <View style={bx.off}><Text style={bx.offText}>-{discount}%</Text></View> : null}
          </View>

          <View style={bx.trust}>
            {(() => {
              const svcWarrantyDays = resolveServiceWarrantyDays(service, detail);
              const warrantyItem =
                typeof svcWarrantyDays === 'number' && svcWarrantyDays > 0
                  ? { i: 'shield-check', t: 'Bảo hành', v: `${svcWarrantyDays} ngày` }
                  : isLifetimeSvc
                    ? { i: 'sparkles', t: 'Gói dịch vụ', v: 'Định kỳ trọn gói' }
                    : svcWarrantyDays === 0 || svcWarrantyDays === null
                      ? { i: 'shield-check', t: 'Bảo hành', v: 'Không áp dụng' }
                      : { i: 'shield-check', t: 'Bảo hành', v: `${curTier.warrantyDays || BASE_WARRANTY_DAYS} ngày` };
              return [
                warrantyItem,
                { i: 'timer', t: 'Thời gian', v: isClean(service) ? durationText(service.id) : 'Theo khảo sát' },
                { i: 'navigation', t: 'Phí đi lại', v: 'Miễn phí' },
              ];
            })().map((x) => (
              <View key={x.t} style={bx.trustItem}>
                <AppIcon icon={x.i} size={20} color={C.primary} strokeWidth={2.1} />
                <Text style={bx.trustT}>{x.t}</Text>
                <Text style={bx.trustV}>{x.v}</Text>
              </View>
            ))}
          </View>
          {/* Ưu đãi Combo nhiều thiết bị */}
          <View style={{ marginTop: 12, padding: 12, borderRadius: R.md, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderLeftWidth: 3.5, borderLeftColor: C.primary, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <AppIcon name="flame" size={20} color={C.primary} strokeWidth={2.2} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: C.ink, fontSize: 13 }}>Ưu đãi gộp nhiều máy chuẩn Minh Đức</Text>
              <Text style={{ color: C.ink2, fontSize: 12, marginTop: 2 }}>Đặt 2 máy giảm thêm 5% (tối đa 50K) · Đặt từ 3 máy giảm thêm 10% (tối đa 120K)</Text>
            </View>
            <Btn title="Đặt 2 máy" small variant="soft" style={{ flexShrink: 0 }} onPress={() => nav.push('checkout', { items: [{ id: service.id, qty: 2 }] })} />
          </View>
        </View>

        <View style={{ paddingHorizontal: 16 }}>
          <Card style={{ marginTop: 12 }} onPress={() => setShowMatPrice(true)}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <IconBox icon="settings" size={42} bg={C.primarySoft} radius={13} />
              <View style={{ flex: 1 }}>
                <Text style={bx.h}>Bảng giá vật tư & linh kiện niêm yết Minh Đức</Text>
                <Text style={ui.meta}>
                  Công khai {catMaterials.length} hạng mục chính hãng · Chỉ thực hiện khi bạn duyệt
                  {curTier.partDiscountPercent ? ` · Hạng ${curTier.label} giảm thêm ${curTier.partDiscountPercent}%` : ''}
                </Text>
              </View>
              <Text style={ui.link}>Tra cứu ›</Text>
            </View>
          </Card>
          <Card style={{ marginTop: 12 }}>
            <Text style={bx.h}>Mô tả dịch vụ</Text>
            <Text style={bx.p} numberOfLines={more ? undefined : 4}>{description}</Text>
            <Tap onPress={() => setMore(!more)}><Text style={[ui.link, { marginTop: 8 }]}>{more ? 'Thu gọn ▲' : 'Xem thêm ▼'}</Text></Tap>
          </Card>

          <Card style={{ marginTop: 12 }}>
            <Text style={bx.h}>Cam kết dịch vụ</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 }}>
              {COMMITMENTS.map((c, i) => (
                <View key={c.title} style={bx.commit}>
                  <View style={{ paddingTop: 2 }}><AppIcon icon={COMMIT_ICON[i]} size={18} color={C.primary} strokeWidth={2.1} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={bx.commitT}>{c.title}</Text>
                    <Text style={bx.commitS} numberOfLines={2}>{c.sub}</Text>
                  </View>
                </View>
              ))}
            </View>
          </Card>

          <Card style={{ marginTop: 12 }}>
            <Text style={bx.h}>Quy trình thực hiện</Text>
            {video ? (
              <Tap style={bx.video} onPress={() => setShowVideo(true)}>
                <View style={bx.play}><AppIcon name="play" size={18} color={C.primary} fill={C.primary} strokeWidth={2} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>{video.title}</Text>
                  <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 12, marginTop: 2 }}>{video.sub}</Text>
                </View>
                <Badge text="Xem ›" fg="#fff" bg={C.primary} />
              </Tap>
            ) : null}
            {steps.map((st, i, arr) => (
              <View key={st.title} style={{ flexDirection: 'row' }}>
                <View style={{ width: 30, alignItems: 'center' }}>
                  <View style={bx.dot}><Text style={bx.dotText}>{i + 1}</Text></View>
                  {i < arr.length - 1 ? <View style={bx.rail} /> : null}
                </View>
                <View style={{ flex: 1, paddingLeft: 8, paddingBottom: 14 }}>
                  <Text style={bx.stepT}>{st.title.replace(/^Bước\s+\d+:\s*/, '')}</Text>
                  {st.items.map((it) => <Text key={it} style={bx.stepI}>• {it}</Text>)}
                </View>
              </View>
            ))}
          </Card>

          <Card style={{ marginTop: 12 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={bx.h}>Đánh giá khách hàng</Text>
              {ratingCount ? <Text style={[ui.meta, { fontWeight: '700' }]}>★ {fmtRating(ratingAvg)}/5</Text> : null}
            </View>
            {reviews.length === 0 ? <Text style={bx.p}>Chưa có nhận xét. Hãy là người đầu tiên đánh giá sau khi dùng dịch vụ!</Text> : reviews.slice(0, 5).map((r, i) => (
              <View key={`${r.name}-${i}`} style={bx.review}>
                <View style={bx.rAvatar}><Text style={{ color: C.primary, fontWeight: '800' }}>{r.name.charAt(0)}</Text></View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={bx.rName}>{r.name}</Text>
                    {r.mine ? <Badge text="Bạn" /> : null}
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                    <Stars value={r.stars || 5} size={11} />
                    <Text style={ui.meta}>{r.date}</Text>
                  </View>
                  {r.text ? <Text style={[bx.p, { marginTop: 4 }]}>{r.text}</Text> : null}
                </View>
              </View>
            ))}
          </Card>

          {related.length ? <SectionTitle title="Dịch vụ liên quan" /> : null}
        </View>
        {related.length ? (
          <HScroll contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 4 }}>
            {related.map((it) => <ServiceCard key={it.id} item={it} style={{ width: 160 }} />)}
          </HScroll>
        ) : null}
      </ScrollView>

      <View style={bx.dock}>
        <Tap style={bx.dockCart} onPress={() => a.addToCart(service.id)}>
          <AppIcon name="shopping-cart" size={18} color={C.primary} strokeWidth={2.2} />
          <Text style={bx.dockCartText}>{inCart ? `Trong giỏ: ${inCart}` : 'Thêm giỏ'}</Text>
        </Tap>
        <Btn title={`Đặt ngay · ${formatVND(service.price)}`} style={{ flex: 1 }} onPress={() => nav.push('checkout', { items: [{ id: service.id, qty: 1 }] })} />
      </View>

      <Sheet
        visible={showVideo}
        onClose={() => setShowVideo(false)}
        title={video?.title || 'Quy trình thực hiện'}
        footer={(
          <Btn
            title={`Đặt dịch vụ này · ${formatVND(service.price)}`}
            onPress={() => { setShowVideo(false); nav.push('checkout', { items: [{ id: service.id, qty: 1 }] }); }}
          />
        )}
      >
        <View style={{ backgroundColor: C.navy, borderRadius: 16, padding: 16, marginBottom: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={bx.play}><Text style={{ color: C.primary, fontSize: 18, marginLeft: 3 }}>▶</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#93C5FD', fontWeight: '800', fontSize: 11 }}>TIÊU CHUẨN KỸ THUẬT THỢ MINH ĐỨC</Text>
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15, marginTop: 2 }}>{service.name}</Text>
              <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 12, marginTop: 2 }}>⏱ Thời gian dự kiến: {video?.duration || '45 – 60 phút'}</Text>
            </View>
          </View>
        </View>
        {video?.tools?.length ? (
          <View style={{ marginBottom: 14 }}>
            <Text style={{ fontWeight: '800', color: C.ink, fontSize: 14, marginBottom: 8 }}>🧰 Dụng cụ & thiết bị chuyên dụng</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {video.tools.map((t) => (
                <Badge key={t} text={`✓ ${t}`} fg={C.primary} bg={C.primarySoft} />
              ))}
            </View>
          </View>
        ) : null}
        <Text style={{ fontWeight: '800', color: C.ink, fontSize: 14, marginBottom: 10 }}>📋 Các bước thực hiện chuẩn tại nhà ({steps.length} bước)</Text>
        {steps.map((st, i) => (
          <View key={st.title} style={{ backgroundColor: '#F8FAFC', borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: '#E2E8F0' }}>
            <Text style={{ fontWeight: '800', color: C.navy, fontSize: 13.5 }}>Bước {i + 1}: {st.title.replace(/^Bước\s+\d+:\s*/, '')}</Text>
            {st.items.map((it) => (
              <Text key={it} style={{ color: C.ink2, fontSize: 13, marginTop: 4, lineHeight: 18 }}>• {it}</Text>
            ))}
          </View>
        ))}
      </Sheet>

      <Sheet
        visible={showMatPrice}
        onClose={() => setShowMatPrice(false)}
        title={`Bảng giá vật tư · ${catLabel(service.category)}`}
        footer={<Btn title="Đã hiểu" onPress={() => setShowMatPrice(false)} />}
      >
        <View style={{ padding: 12, borderRadius: R.md, backgroundColor: C.primarySoft, marginBottom: 12 }}>
          <Text style={{ fontWeight: '800', color: C.primary, fontSize: 13 }}>🛡️ Cam kết minh bạch từ Thợ Minh Đức</Text>
          <Text style={{ color: C.ink2, fontSize: 12.5, marginTop: 4, lineHeight: 18 }}>
            • Giá dịch vụ bạn đặt đã bao gồm 100% công thợ và phí đi lại.{'\n'}
            • Vật tư/linh kiện dưới đây chỉ phát sinh khi thiết bị thực sự cần thay thế và phải được bạn bấm “Đồng ý báo giá” trên ứng dụng.
          </Text>
          {curTier.partDiscountPercent ? (
            <Badge
              text={`👑 Đặc quyền hạng ${curTier.label}: Tự động giảm ${curTier.partDiscountPercent}% vật tư`}
              fg={curTier.color}
              bg="#fff"
              style={{ marginTop: 8, alignSelf: 'flex-start' }}
            />
          ) : null}
        </View>
        {catMaterials.map((m) => (
          <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line }}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={{ fontWeight: '700', color: C.ink }}>{m.name}</Text>
              <Text style={ui.meta}>Đơn vị tính: {m.unit} · Bảo hành chính hãng</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontWeight: '800', color: C.primary, fontSize: 14 }}>
                {(m.unpricedInCatalog || !(Number(m.price) > 0))
                  ? 'Báo giá thực tế'
                  : `${formatVND(curTier.partDiscountPercent ? Math.round(m.price * (1 - curTier.partDiscountPercent / 100)) : m.price)}/${m.unit}`}
              </Text>
              {!m.unpricedInCatalog && Number(m.price) > 0 && curTier.partDiscountPercent ? (
                <Text style={{ fontSize: 11, color: C.faint, textDecorationLine: 'line-through' }}>{formatVND(m.price)}</Text>
              ) : null}
            </View>
          </View>
        ))}
      </Sheet>
    </View>
  );
}

// =========================================================== GIỎ HÀNG
export function CartScreen() {
  const { s, a, nav, ui: u } = useApp();
  const validCart = s.cart.filter((it) => Boolean(getService(it.id)));
  const total = cartTotal(validCart);
  const cats = new Set(validCart.map((c) => getService(c.id)?.category));
  const suggest = ALL_SERVICES.filter((x) => cats.has(x.category) && !validCart.some((c) => c.id === x.id)).slice(0, 6);
  return (
    <View style={{ flex: 1 }}>
      <TopBar
        title="Giỏ hàng"
        sub={validCart.length ? `${validCart.length} dịch vụ` : null}
        right={validCart.length ? <Tap onPress={() => u.confirm('Xoá toàn bộ giỏ hàng?', '', a.clearCart, 'Xoá hết', true)}><Text style={{ color: C.red, fontWeight: '700' }}>Xoá hết</Text></Tap> : null}
      />
      {validCart.length === 0 ? (
        <EmptyState icon="shopping-cart" title="Giỏ hàng đang trống" body="Thêm dịch vụ bạn cần, chọn giờ và thợ Minh Đức sẽ đến tận nhà." action="Khám phá dịch vụ" onAction={() => nav.services()} style={{ flex: 1 }} />
      ) : (
        <View style={{ flex: 1 }}>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 24 }}>
            {validCart.map((it) => {
              const svc = getService(it.id);
              if (!svc) return null;
              return (
                <Card key={it.id} style={{ flexDirection: 'row', gap: 12, marginBottom: 10, padding: 12 }}>
                  <Tap onPress={() => nav.push('detail', { id: svc.id })}><Media item={svc} height={76} width={76} radius={14} /></Tap>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <Text style={bx.lineName} numberOfLines={2}>{svc.name}</Text>
                      <Tap onPress={() => a.removeFromCart(svc.id)} hitSlop={8}><Text style={{ color: C.faint, fontSize: 16 }}>✕</Text></Tap>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                      <Price value={svc.price * it.qty} size={15} />
                      <Stepper value={it.qty} max={20} onChange={(q) => a.setCartQty(svc.id, q)} />
                    </View>
                  </View>
                </Card>
              );
            })}
            <Tap style={bx.addMore} onPress={() => nav.services()}>
              <Text style={{ color: C.primary, fontWeight: '700' }}>＋ Thêm dịch vụ khác</Text>
            </Tap>
            {suggest.length ? (
              <View>
                <SectionTitle title="Có thể bạn cũng cần" />
                <HScroll contentContainerStyle={{ gap: 12 }}>
                  {suggest.map((x) => <ServiceCard key={x.id} item={x} style={{ width: 160 }} />)}
                </HScroll>
              </View>
            ) : null}
          </ScrollView>
          <View style={bx.dockCol}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <Text style={{ color: C.muted, fontWeight: '600' }}>Tạm tính</Text>
              <Text style={[bx.price, { fontSize: 22 }]}>{formatVND(total)}</Text>
            </View>
            <Btn title="Chọn giờ & đặt lịch" onPress={() => nav.push('checkout', { items: validCart.map(({ id, qty }) => ({ id, qty })), fromCart: true })} />
          </View>
        </View>
      )}
    </View>
  );
}

// =========================================================== THANH TOÁN
export function CheckoutScreen({ params }) {
  const {
    s, a, d, nav, ui: u, pendingVoucher, setPendingVoucher,
  } = useApp();
  const [items, setItems] = useState(params.items || []);
  const [note, setNote] = useState(() => noteFor((params.items || []).map((it) => ({ service: getService(it.id) }))));
  const [attachments, setAttachments] = useState([]);
  const [payment, setPayment] = useState(PAYMENTS[0]);
  const [showPay, setShowPay] = useState(false);
  const [showVoucher, setShowVoucher] = useState(false);
  const [voucherInput, setVoucherInput] = useState('');
  const [voucher, setVoucher] = useState(null);
  const [showEmailOtp, setShowEmailOtp] = useState(false);
  const [emailOtpInput, setEmailOtpInput] = useState('');
  const [emailOtpErr, setEmailOtpErr] = useState('');
  // Chỉ lưu cờ "đã gửi mã" — tuyệt đối không giữ mã OTP trả về từ API ở client.
  const [otpSent, setOtpSent] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);

  const days = useMemo(() => nextDays(7), []);
  const holidayOpts = useMemo(
    () => ({ holidays: s.holidays || [], sundaysClosed: s.sundaysClosed !== false }),
    [s.holidays, s.sundaysClosed],
  );
  const firstWorkingIdx = useMemo(
    () => findFirstWorkingDayIndex(days, holidayOpts, {
      isTodayOutOfSlots: minSelectableMinute(0) > MAX_DAY_MINUTE,
    }),
    [days, holidayOpts],
  );
  const fallbackNextWorkingIdx = useMemo(() => {
    const idx = days.findIndex((dd, i) => i > 0 && !getNonWorkingDayInfo(dd.key, holidayOpts).blocked);
    if (idx >= 0) return idx;
    return firstWorkingIdx >= 0 ? firstWorkingIdx : 1;
  }, [days, holidayOpts, firstWorkingIdx]);
  const getMinSelectable = (dIdx) => minSelectableMinute(dIdx);

  const [dayIdx, setDayIdx] = useState(() => (firstWorkingIdx >= 0 ? firstWorkingIdx : 1));
  const [timeMinutes, setTimeMinutes] = useState(() => {
    const startIdx = firstWorkingIdx >= 0 ? firstWorkingIdx : 1;
    return defaultSelectableMinute(startIdx);
  });
  const [slot, setSlot] = useState(() => {
    const startIdx = firstWorkingIdx >= 0 ? firstWorkingIdx : 1;
    return minutesToSlotStr(defaultSelectableMinute(startIdx));
  });

  const minAvailable = getMinSelectable(dayIdx);
  const isTodayOutOfSlots = dayIdx === 0 && minAvailable > MAX_DAY_MINUTE;
  const attachBusyRef = useRef(false);

  // Tự chuyển khỏi ngày nghỉ / Chủ nhật nếu cấu hình ngày lễ đồng bộ xong sau khi mở màn hình.
  useEffect(() => {
    const curDay = days[dayIdx];
    const blockedInfo = curDay ? getNonWorkingDayInfo(curDay.key, holidayOpts) : null;
    if (blockedInfo?.blocked && firstWorkingIdx >= 0 && firstWorkingIdx !== dayIdx) {
      handleDaySelect(firstWorkingIdx);
    }
  }, [holidayOpts, firstWorkingIdx]); // eslint-disable-line react-hooks/exhaustive-deps

  // Giữ slot & timeMinutes đồng bộ với minAvailable khi đồng hồ nhảy qua mốc 15 phút hoặc cuối ngày.
  useEffect(() => {
    if (dayIdx !== 0) return;
    if (minAvailable > MAX_DAY_MINUTE) {
      if (slot) setSlot('');
      return;
    }
    if (timeMinutes < minAvailable) {
      setTimeMinutes(minAvailable);
      setSlot(minutesToSlotStr(minAvailable));
    }
  }, [dayIdx, minAvailable]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDaySelect = (i) => {
    const targetDay = days[i];
    const off = targetDay ? getNonWorkingDayInfo(targetDay.key, holidayOpts) : null;
    if (off?.blocked) {
      u.toast(`${off.label}: Trung tâm không phục vụ vào ngày này.`, 'calendar-clock');
      return;
    }
    setDayIdx(i);
    const newMin = getMinSelectable(i);
    if (i === 0 && newMin > MAX_DAY_MINUTE) {
      setSlot('');
      return;
    }
    const clamped = Math.min(Math.max(timeMinutes, newMin), MAX_DAY_MINUTE);
    setTimeMinutes(clamped);
    setSlot(minutesToSlotStr(clamped));
  };

  const handleTimeChange = (newMins, newSlotStr) => {
    setTimeMinutes(newMins);
    setSlot(newSlotStr);
  };

  const lines = items.map((it) => ({ ...it, svc: getService(it.id) })).filter((x) => x.svc);

  // Sheet thêm dịch vụ khác trực tiếp vào đơn đặt lịch
  const [showAddServiceSheet, setShowAddServiceSheet] = useState(false);
  const [svcSearch, setSvcSearch] = useState('');
  const [selectedSvcCat, setSelectedSvcCat] = useState('all');

  const availableServices = (ALL_SERVICES || []).filter((svc) => {
    if (selectedSvcCat !== 'all' && svc.category !== selectedSvcCat) return false;
    if (svcSearch.trim()) {
      const q = normalize(svcSearch.trim());
      return normalize(svc.name || '').includes(q) || normalize(catLabel(svc.category)).includes(q);
    }
    return true;
  });

  const [siteConditionId, setSiteConditionId] = useState(SITE_CONDITIONS[0].id);
  const selectedSite = SITE_CONDITIONS.find((sc) => sc.id === siteConditionId) || SITE_CONDITIONS[0];
  const curTier = tierOf(s.lifetimePoints || 0).cur;

  const addAttachment = async () => {
    if (attachBusyRef.current) return;
    if (attachments.length >= 5) { u.alert('Giới hạn ảnh', 'Bạn chỉ đính kèm tối đa 5 ảnh cho yêu cầu.', '📷'); return; }
    attachBusyRef.current = true;
    try {
      const uri = await pickImage();
      if (uri === null) {
        u.alert(
          Platform.OS === 'web' ? 'Không thể chọn ảnh' : 'Cần quyền truy cập ảnh',
          Platform.OS === 'web'
            ? 'Trình duyệt không hỗ trợ chọn ảnh.'
            : 'Vui lòng cấp quyền truy cập thư viện ảnh trong Cài đặt thiết bị để đính kèm ảnh.',
          '📷',
        );
        return;
      }
      if (!uri) return;
      setAttachments((p) => (p.length >= 5 ? p : [...p, { id: `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, uri, at: Date.now() }]));
    } finally {
      attachBusyRef.current = false;
    }
  };

  const goods = lines.reduce((sum, x) => sum + (x.svc.oldPrice || x.svc.price) * x.qty, 0);
  const productDiscount = lines.reduce((sum, x) => sum + ((x.svc.oldPrice || x.svc.price) - x.svc.price) * x.qty, 0);
  const combo = comboDiscountFor(lines);
  const subtotal = Math.max(0, goods - productDiscount - combo.amount);
  const vDiscount = voucherDiscount(voucher, subtotal);
  const total = Math.max(0, subtotal - vDiscount);
  const nowTs = Date.now();
  const allVouchers = getValidVouchers(s.myVouchers, s.publicVouchers, nowTs);

  // Xem trước tiền từ server (POST /customer/requests/quote-preview): cùng công thức với lúc đặt thật.
  const [serverPreview, setServerPreview] = useState(null);
  const [previewIssue, setPreviewIssue] = useState(null);
  const previewSig = JSON.stringify({
    items: lines.map(({ id, qty }) => [id, qty]),
    v: voucher?.code || '',
    addr: d.address?.dbAddressId || '',
    day: days[dayIdx]?.key || '',
    slot,
    site: siteConditionId,
    pay: payment,
  });
  useEffect(() => {
    if (!lines.length || !a.previewOrderQuote || s.auth?.role !== 'customer') {
      setServerPreview(null);
      setPreviewIssue(null);
      return undefined;
    }
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const r = await a.previewOrderQuote({
          items: lines.map(({ id, qty }) => ({ id, qty })),
          voucher: voucher && vDiscount > 0 ? voucher : null,
          dateKey: days[dayIdx]?.key,
          slot,
          note,
          siteCondition: selectedSite,
          payment,
        });
        if (!alive) return;
        if (r?.ok && r.preview) {
          setServerPreview(r.preview);
          setPreviewIssue(null);
        } else if (r && !r.ok) {
          setServerPreview(null);
          setPreviewIssue(/^VOUCHER_/.test(String(r.code || '')) || r.code === 'NON_WORKING_DAY' ? r.message : null);
        } else {
          setServerPreview(null);
          setPreviewIssue(null);
        }
      } catch (_e) {
        if (alive) { setServerPreview(null); setPreviewIssue(null); }
      }
    }, 600);
    return () => { alive = false; clearTimeout(timer); };
  }, [previewSig]); // eslint-disable-line react-hooks/exhaustive-deps

  const pv = serverPreview;
  const shownGoods = pv?.goods != null ? pv.goods : goods;
  const shownProductDiscount = pv ? pv.productDiscount : productDiscount;
  const shownCombo = pv ? pv.comboDiscount : combo.amount;
  const shownComboLabel = (pv && pv.comboLabel) || combo.label;
  const shownVoucherDiscount = pv ? pv.voucherDiscount : vDiscount;
  const shownTotal = pv ? pv.total : total;

  // Tự áp dụng mã đã chọn từ màn "Quyền lợi của tôi"
  React.useEffect(() => {
    if (!pendingVoucher) return;
    const wanted = String(pendingVoucher).trim().toUpperCase();
    const v = allVouchers.find((x) => String(x.code || '').trim().toUpperCase() === wanted);
    const catalogLoaded = (s.publicVouchers || []).length > 0 || (s.myVouchers || []).length > 0;
    if (!v && s.auth && !catalogLoaded) return undefined;
    if (!v && !(s.myVouchers || []).length && (s.publicVouchers || []).length > 0) {
      // Chờ thêm tối đa 2.5s để ví voucher cá nhân tải xong trước khi xoá pendingVoucher.
      const t = setTimeout(() => setPendingVoucher(null), 2500);
      return () => clearTimeout(t);
    }
    setPendingVoucher(null);
    if (!v) return;
    if (v.min && subtotal < v.min) {
      u.alert('Chưa đủ điều kiện', `${v.code} áp dụng cho đơn từ ${formatVND(v.min)}. Đơn hiện tại ${formatVND(subtotal)}.`, '🎟️');
      return;
    }
    if (voucherDiscount(v, subtotal) <= 0) {
      u.alert('Chưa đủ điều kiện', `Mã ${v.code} chưa thể áp dụng với đơn hiện tại.`, '🎟️');
      return;
    }
    setVoucher(v);
    setVoucherInput(v.code);
    u.toast(`Đã áp dụng ${v.code}`, '🎟️');
  }, [pendingVoucher, s.myVouchers, s.publicVouchers]); // eslint-disable-line react-hooks/exhaustive-deps

  const applyVoucher = (codeOrVoucher) => {
    const isObj = codeOrVoucher && typeof codeOrVoucher === 'object';
    const rawCode = isObj ? codeOrVoucher.code : codeOrVoucher;
    const upper = String(rawCode || '').trim().toUpperCase();
    const v = isObj
      ? (allVouchers.find((x) => (codeOrVoucher.customerVoucherId
          ? x.customerVoucherId === codeOrVoucher.customerVoucherId
          : String(x.code || '').trim().toUpperCase() === upper && !x.customerVoucherId))
        || allVouchers.find((x) => String(x.code || '').trim().toUpperCase() === upper))
      : allVouchers.find((x) => String(x.code || '').trim().toUpperCase() === upper);
    if (!v) {
      setShowVoucher(false);
      u.alert('Mã không hợp lệ', 'Kiểm tra lại mã, hoặc chọn mã giảm giá trong ví / mã ưu đãi đang mở ở mục Quyền lợi.', '🎟️');
      return;
    }
    if (v.expiresAt && v.expiresAt <= Date.now()) {
      setShowVoucher(false);
      u.alert('Mã đã hết hạn', `Mã giảm giá ${v.code} đã hết hạn sử dụng.`, '🎟️');
      return;
    }
    if (v.min && subtotal < v.min) {
      setShowVoucher(false);
      u.alert('Chưa đủ điều kiện', `${v.code} áp dụng cho đơn từ ${formatVND(v.min)}. Đơn hiện tại ${formatVND(subtotal)}.`, '🎟️');
      return;
    }
    if (voucherDiscount(v, subtotal) <= 0) {
      setShowVoucher(false);
      u.alert('Chưa đủ điều kiện', `Mã ${v.code} chưa giảm thêm được cho đơn hiện tại.`, '🎟️');
      return;
    }
    setVoucher(v); setVoucherInput(v.code); setShowVoucher(false);
    u.toast(`Đã áp dụng ${v.code}`, '🎟️');
  };

  // Giảm dịch vụ/số lượng hoặc voucher quá hạn → tự bỏ mã và báo khách (không giữ mã không hợp lệ).
  useEffect(() => {
    if (!voucher) return;
    if (voucher.expiresAt && voucher.expiresAt <= Date.now()) {
      const dropped = voucher.code;
      setVoucher(null);
      setVoucherInput('');
      u.toast(`Mã ${dropped} đã hết hạn sử dụng`, 'ℹ️');
      return;
    }
    if (voucher.min && subtotal < voucher.min) {
      const dropped = voucher.code;
      setVoucher(null);
      setVoucherInput('');
      u.toast(`Đã bỏ mã ${dropped}: đơn chưa đạt tối thiểu ${formatVND(voucher.min)}`, '🎟️');
    }
  }, [subtotal, voucher]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSendEmailOtp = async () => {
    if (otpSending) return;
    setOtpSending(true);
    setEmailOtpErr('');
    try {
      const res = (await callAction(a.sendEmailOtp)) || {};
      if (res.ok) {
        if (res.alreadyVerified) {
          setShowEmailOtp(false);
        } else {
          setOtpSent(true);
        }
      } else {
        setEmailOtpErr(errorText(res, 'Không thể gửi mã xác thực.'));
      }
    } catch (e) {
      setEmailOtpErr(errorText(e, 'Không thể gửi mã xác thực. Vui lòng thử lại.'));
    } finally {
      setOtpSending(false);
    }
  };

  const handleVerifyEmailOtp = async () => {
    if (otpVerifying) return;
    if (emailOtpInput.length !== 6) { setEmailOtpErr('Vui lòng nhập đủ 6 chữ số của mã xác thực.'); return; }
    setOtpVerifying(true);
    setEmailOtpErr('');
    try {
      const res = (await callAction(a.verifyEmailOtp, emailOtpInput)) || {};
      if (res.ok) {
        setShowEmailOtp(false);
        setEmailOtpInput('');
        setOtpSent(false);
      } else {
        setEmailOtpErr(errorText(res, 'Mã xác thực không chính xác.'));
      }
    } catch (e) {
      setEmailOtpErr(errorText(e, 'Không xác thực được mã xác thực. Vui lòng thử lại.'));
    } finally {
      setOtpVerifying(false);
    }
  };

  const [placing, runPlacing] = useBusy();
  const confirm = () => runPlacing(async () => {
    if (s.auth?.role === 'customer' && !s.auth.emailVerified) {
      setShowEmailOtp(true);
      if (!otpSent) handleSendEmailOtp();
      return;
    }
    if (!d.address) {
      u.dialog({
        icon: '📍', title: 'Chưa có địa chỉ', message: 'Thêm địa chỉ để thợ biết nơi đến phục vụ bạn.',
        actions: [{ label: 'Để sau', variant: 'ghost' }, { label: 'Thêm địa chỉ', onPress: () => nav.push('address-form', { useNow: true }) }],
      });
      return;
    }
    const chosenDay = days[dayIdx];
    const blockedDay = chosenDay ? getNonWorkingDayInfo(chosenDay.key, holidayOpts) : null;
    if (blockedDay?.blocked) {
      u.alert(
        'Ngày không phục vụ',
        `${chosenDay.label} (${chosenDay.ddmm}) là ${blockedDay.label}. Vui lòng chọn ngày làm việc khác.`,
        'calendar-clock',
      );
      return;
    }
    const liveMin = getMinSelectable(dayIdx);
    const liveOut = dayIdx === 0 && liveMin > MAX_DAY_MINUTE;
    if (dayIdx === 0 && liveOut) {
      setSlot('');
      u.alert('Hết giờ phục vụ', 'Hôm nay thợ đã kết thúc nhận ca. Quý khách vui lòng chuyển sang Ngày mai.', '⏰');
      return;
    }
    if (dayIdx === 0 && timeMinutes < liveMin) {
      setTimeMinutes(liveMin);
      setSlot(minutesToSlotStr(liveMin));
      u.alert('Giờ hẹn quá gần', `Khung giờ vừa cập nhật theo thời gian hiện tại (tối thiểu sau ${LEAD_MINUTES} phút). Vui lòng kiểm tra lại giờ hẹn rồi bấm Đặt lịch.`, '⏰');
      return;
    }
    if (lines.length > 10) {
      u.alert('Giới hạn dịch vụ', 'Mỗi đơn hỗ trợ tối đa 10 dịch vụ. Vui lòng tách bớt sang đơn khác để thợ phục vụ tốt nhất.', '📋');
      return;
    }
    if (voucher?.expiresAt && voucher.expiresAt <= Date.now()) {
      const expCode = voucher.code;
      setVoucher(null);
      setVoucherInput('');
      u.alert('Mã giảm giá đã hết hạn', `Mã giảm giá ${expCode} vừa hết hạn. Vui lòng kiểm tra tổng thanh toán hoặc chọn mã khác trước khi đặt.`, '🎟️');
      return;
    }

    // Chỉ gửi voucher khi thực sự đủ điều kiện (có giảm giá với tạm tính hiện tại).
    const usableVoucher = voucher && vDiscount > 0 ? { ...voucher } : null;
    try {
      const code = await callAction(a.placeOrder, {
        items: lines.map(({ id, qty }) => ({ id, qty })),
        device: { category: lines[0]?.svc?.category || null },
        siteCondition: selectedSite,
        comboDiscount: combo.amount,
        comboLabel: combo.label,
        goods,
        productDiscount,
        voucher: usableVoucher,
        voucherDiscount: usableVoucher ? vDiscount : 0,
        total: usableVoucher ? total : subtotal,
        dateLabel: `${days[dayIdx].label} (${days[dayIdx].ddmm})`, dateKey: days[dayIdx].key, slot, payment, note, workerCode: '',
        attachments, fromCart: !!params.fromCart,
      });
      if (code && typeof code === 'object' && code.needsEmailVerify) {
        setShowEmailOtp(true);
        if (!otpSent) handleSendEmailOtp();
        return;
      }
      if (code && typeof code === 'object' && code.needsReschedule) {
        // Đưa khách về bước chọn giờ với mốc sớm nhất còn hợp lệ (theo giờ VN).
        const freshMin = getMinSelectable(dayIdx);
        if (dayIdx === 0 && freshMin > MAX_DAY_MINUTE) {
          handleDaySelect(fallbackNextWorkingIdx);
        } else {
          const nextMin = Math.min(Math.max(timeMinutes, freshMin), MAX_DAY_MINUTE);
          setTimeMinutes(nextMin);
          setSlot(minutesToSlotStr(nextMin));
        }
        return;
      }
      if (code) nav.replace('success', { code });
    } catch (e) {
      u.alert('Chưa đặt được lịch', errorText(e, 'Không gửi được yêu cầu đặt lịch. Vui lòng kiểm tra kết nối và thử lại.'), '⚠️');
    }
  });

  if (!lines.length) {
    return (
      <View style={{ flex: 1 }}>
        <TopBar title="Xác nhận đặt lịch" />
        <EmptyState icon="receipt-text" title="Chưa có dịch vụ" body="Hãy chọn ít nhất một dịch vụ." action="Chọn dịch vụ" onAction={() => nav.services()} style={{ flex: 1 }} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <TopBar title="Xác nhận đặt lịch" />
      <View style={bx.stepHeader}>
        {[
          { num: 1, label: 'Dịch vụ', done: true },
          { num: 2, label: 'Lịch hẹn', done: Boolean(d.address && slot) },
          { num: 3, label: 'Xác nhận', done: false, current: Boolean(d.address && slot) },
        ].map((st, idx) => {
          const isCur = st.current || (!st.done && idx === 1);
          return (
            <React.Fragment key={st.num}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={[bx.stepCircle, st.done && bx.stepCircleDone, isCur && bx.stepCircleCur]}>
                  {st.done ? (
                    <AppIcon name="check" size={11} color="#fff" strokeWidth={2.8} />
                  ) : (
                    <Text style={[bx.stepNum, isCur && { color: '#fff' }]}>{st.num}</Text>
                  )}
                </View>
                <Text style={[bx.stepLbl, (st.done || isCur) && { color: C.ink, fontWeight: '800' }]} numberOfLines={1}>
                  {st.label}
                </Text>
              </View>
              {idx < 2 ? <View style={[bx.stepConn, st.done && { backgroundColor: C.primary }]} /> : null}
            </React.Fragment>
          );
        })}
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        {/* Cảnh báo xác thực Email chống đơn ảo */}
        {s.auth?.role === 'customer' && !s.auth.emailVerified ? (
          <Card
            style={{
              marginBottom: 14,
              borderColor: C.line,
              borderLeftWidth: 3.5,
              borderLeftColor: C.gold,
              backgroundColor: C.card,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
            }}
            onPress={() => {
              setShowEmailOtp(true);
              if (!otpSent) handleSendEmailOtp();
            }}
          >
            <IconBox icon="mail" size={42} bg={C.goldSoft} color={C.goldInk} radius={13} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: C.goldInk, fontSize: 14 }}>
                Bắt buộc xác thực thư điện tử trước khi đặt lịch
              </Text>
              <Text style={{ color: C.ink2, fontSize: 12.5, marginTop: 2, lineHeight: 18 }}>
                Thư điện tử <Text style={{ fontWeight: '800', color: C.ink }}>{s.user?.email || s.auth?.email}</Text> chưa xác thực mã 6 chữ số.
              </Text>
            </View>
            <Badge text="Xác thực ›" fg={C.goldInk} bg={C.goldSoft} />
          </Card>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10, paddingHorizontal: 4 }}>
            <AppIcon name="check-circle-2" size={14} color={C.green} strokeWidth={2.3} />
            <Text style={{ fontSize: 12.5, fontWeight: '700', color: C.green }}>
              Thư điện tử đặt lịch đã xác thực ({s.user?.email || s.auth?.email})
            </Text>
          </View>
        )}

        {/* Địa chỉ */}
        {d.address ? (
          <Card style={{ flexDirection: 'row', gap: 12 }} onPress={() => nav.push('addresses', { select: true })}>
            <IconBox icon="map-pin" size={42} bg={C.redSoft} radius={13} />
            <View style={{ flex: 1 }}>
              <Text style={bx.addrName}>{d.address.gender === 'Nữ' ? 'Chị' : 'Anh'} {d.address.name} · {d.address.phone}</Text>
              <Text style={[bx.p, { marginTop: 2 }]} numberOfLines={2}>{d.address.full}</Text>
            </View>
            <Text style={ui.link}>Đổi</Text>
          </Card>
        ) : (
          <Tap style={bx.addAddr} onPress={() => nav.push('address-form', { useNow: true })}>
            <IconBox icon="map-pin" size={40} bg={C.primarySoft} radius={12} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.primary, fontWeight: '800', fontSize: 15 }}>Thêm địa chỉ nhận dịch vụ</Text>
              <Text style={ui.meta}>Bắt buộc để thợ đến đúng nhà</Text>
            </View>
            <AppIcon name="chevron-right" size={18} color={C.faint} />
          </Tap>
        )}

        {/* Lịch hẹn */}
        <Text style={bx.sec}>Thời gian thực hiện</Text>
        <HScroll contentContainerStyle={{ gap: 8 }}>
          {days.map((dd, i) => {
            const off = getNonWorkingDayInfo(dd.key, holidayOpts);
            const isSelected = !off.blocked && dayIdx === i;
            return (
              <Tap
                key={dd.key || dd.ddmm}
                onPress={() => handleDaySelect(i)}
                style={[
                  bx.day,
                  isSelected && bx.dayOn,
                  off.blocked && { backgroundColor: C.surface, borderColor: C.line, opacity: 0.55 },
                ]}
              >
                <Text style={[bx.dayLabel, isSelected && { color: 'rgba(255,255,255,0.8)' }, off.blocked && { color: C.muted }]}>
                  {dd.label}
                </Text>
                <Text style={[bx.dayDate, isSelected && { color: '#fff' }, off.blocked && { color: C.muted }]}>
                  {dd.ddmm}
                </Text>
                {off.blocked ? (
                  <Text
                    style={{ fontSize: 9.5, fontWeight: '800', color: off.reason === 'HOLIDAY' ? C.redInk : C.muted, marginTop: 1 }}
                    numberOfLines={1}
                  >
                    {off.shortLabel}
                  </Text>
                ) : null}
              </Tap>
            );
          })}
        </HScroll>
        <TimeRangeSlider
          value={timeMinutes}
          onChange={handleTimeChange}
          minMinutes={minAvailable}
          maxMinutes={MAX_DAY_MINUTE}
          step={SLOT_STEP_MINUTES}
          leadMinutes={LEAD_MINUTES}
          isToday={dayIdx === 0}
          onSelectTomorrow={() => handleDaySelect(fallbackNextWorkingIdx)}
        />

        {/* Dịch vụ */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16, marginBottom: 8 }}>
          <Text style={[bx.sec, { marginTop: 0, marginBottom: 0 }]}>Dịch vụ yêu cầu ({lines.length})</Text>
          <Tap onPress={() => setShowAddServiceSheet(true)}>
            <Text style={ui.link}>＋ Thêm dịch vụ</Text>
          </Tap>
        </View>
        {lines.map((x) => (
          <Card key={x.id} style={{ flexDirection: 'row', gap: 12, marginBottom: 10, padding: 12, alignItems: 'center' }}>
            <Media item={x.svc} height={56} width={56} radius={12} />
            <View style={{ flex: 1 }}>
              <Text style={bx.lineName} numberOfLines={2}>{x.svc.name}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
                <Text style={[ui.price, { fontSize: 14 }]}>{formatVND(x.svc.price * x.qty)}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {lines.length > 1 ? <Tap onPress={() => setItems((p) => p.filter((it) => it.id !== x.id))} hitSlop={6}><Text style={{ color: C.faint }}>✕</Text></Tap> : null}
                  <Stepper value={x.qty} max={20} onChange={(q) => setItems((p) => p.map((it) => (it.id === x.id ? { ...it, qty: q } : it)))} />
                </View>
              </View>
              {isEstimate(x.svc) ? <Text style={ui.estimate}>Giá tham khảo · chốt sau khảo sát</Text> : null}
            </View>
          </Card>
        ))}

        <Field label="Mô tả tình trạng thiết bị" multiline value={note} onChangeText={setNote} placeholder="VD: Máy lạnh chảy nước, kém lạnh…" />

        {/* Điều kiện vị trí thi công chuẩn Minh Đức */}
        <Text style={[bx.sec, { marginTop: 16, marginBottom: 8 }]}>Vị trí & điều kiện thi công</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {SITE_CONDITIONS.map((sc) => (
            <Chip
              key={sc.id}
              label={sc.label}
              on={siteConditionId === sc.id}
              onPress={() => setSiteConditionId(sc.id)}
            />
          ))}
        </View>
        <Text style={[ui.meta, { marginTop: 6 }]}>{selectedSite.note}</Text>

        <Text style={[bx.sec, { marginTop: 14 }]}>Hình ảnh hiện trạng (tùy chọn)</Text>
        <Text style={[ui.meta, { marginBottom: 8 }]}>Gửi ảnh lỗi hoặc vị trí lắp đặt để thợ chuẩn bị vật tư phù hợp (tối đa 5 ảnh).</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
          {attachments.map((att) => (
            <View key={att.id} style={bx.thumb}>
              <Image source={{ uri: att.uri }} style={{ width: '100%', height: '100%' }} />
              <Tap style={bx.thumbX} onPress={() => setAttachments((p) => p.filter((x) => x.id !== att.id))} hitSlop={6}>
                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>✕</Text>
              </Tap>
            </View>
          ))}
          {attachments.length < 5 ? (
            <Tap style={bx.thumbAdd} onPress={addAttachment}>
              <Text style={{ fontSize: 22, color: C.primary }}>+</Text>
              <Text style={{ fontSize: 11, color: C.primary, fontWeight: '700' }}>Thêm</Text>
            </Tap>
          ) : null}
        </View>

        <SelectRow
          label="Mã giảm giá"
          value={voucher ? `${voucher.code} · -${formatVND(vDiscount)}` : ''}
          placeholder={`Chọn hoặc nhập mã (${allVouchers.length} mã)`}
          onPress={() => setShowVoucher(true)}
        />
        {voucher && !vDiscount ? <Text style={ui.fieldErr}>Mã {voucher.code} chưa đủ điều kiện với đơn hiện tại.</Text> : null}
        {voucher && vDiscount > 0 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderLeftWidth: 3.5, borderLeftColor: C.green, borderRadius: R.md, paddingHorizontal: 12, paddingVertical: 8, marginTop: 4, marginBottom: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Badge text="MÃ ÁP DỤNG" fg={C.greenInk} bg={C.greenSoft} />
              <Text style={{ fontSize: 13, color: C.ink, fontWeight: '700' }}>
                {voucher.code} (-{formatVND(vDiscount)})
              </Text>
            </View>
            <Tap
              onPress={() => {
                const oldCode = voucher.code;
                setVoucher(null);
                setVoucherInput('');
                u.toast(`Đã huỷ mã ${oldCode}`, 'ℹ️');
              }}
              hitSlop={8}
              style={{ backgroundColor: C.redSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}
            >
              <Text style={{ color: C.redInk, fontWeight: '700', fontSize: 12 }}>✕ Huỷ mã</Text>
            </Tap>
          </View>
        ) : null}
        <SelectRow
          label="Phương thức thanh toán"
          value={payment}
          onPress={() => setShowPay(true)}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.surface, padding: 10, borderRadius: R.md, borderWidth: 1, borderColor: C.line, marginTop: -4, marginBottom: 8 }}>
          <Badge text="0đ TRẢ TRƯỚC" fg={C.greenInk} bg={C.greenSoft} />
          <Text style={{ fontSize: 11.5, color: C.ink2, fontWeight: '600', flex: 1, lineHeight: 16 }}>
            Chỉ thanh toán sau khi thợ hoàn tất và kiểm tra máy chạy êm ái.
          </Text>
        </View>

        <Card style={{ marginTop: 18 }}>
          <Text style={bx.h}>Chi tiết thanh toán</Text>
          <Row l="Tổng tiền dịch vụ" v={formatVND(shownGoods)} />
          <Row l="Phí đi lại" v="Miễn phí" green />
          {shownProductDiscount ? <Row l="Giảm giá dịch vụ" v={`-${formatVND(shownProductDiscount)}`} green /> : null}
          {shownCombo ? <Row l={`Ưu đãi ${shownComboLabel}`} v={`-${formatVND(shownCombo)}`} green /> : null}
          {shownVoucherDiscount && voucher ? <Row l={`Mã giảm giá ${voucher.code}`} v={`-${formatVND(shownVoucherDiscount)}`} green /> : null}
          <View style={bx.totalRow}>
            <Text style={{ fontWeight: '800', color: C.ink, fontSize: 15 }}>Tổng thanh toán</Text>
            <Text style={[bx.price, { fontSize: 20 }]}>{formatVND(shownTotal)}</Text>
          </View>
          {pv ? (
            <Text style={[ui.meta, { marginTop: 4, color: C.green, fontWeight: '700' }]}>
              ✓ Số tiền đã được hệ thống tính lại theo giá hiện hành{pv.warrantyDays > 0 ? ` · Bảo hành ${pv.warrantyDays} ngày` : ''}
            </Text>
          ) : null}
          {previewIssue ? (
            <Text style={[ui.fieldErr, { marginTop: 4 }]}>{previewIssue}</Text>
          ) : null}
          <View style={{ marginTop: 10, padding: 10, borderRadius: R.md, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Badge text={curTier.label} fg={curTier.color} bg={curTier.bg || C.primarySoft} />
            <Text style={{ flex: 1, fontSize: 12, fontWeight: '700', color: C.ink2, lineHeight: 17 }}>
              {checkoutWarrantyLabel(lines, curTier)}
              {curTier.partDiscountPercent ? ` · Giảm ${curTier.partDiscountPercent}% vật tư phát sinh` : ''}
            </Text>
          </View>
          <Text style={[ui.meta, { color: C.muted, marginTop: 8 }]}>Tích luỹ +{Math.max(1, Math.floor(shownTotal / 10000))} điểm khi hoàn tất</Text>
        </Card>
      </ScrollView>

      <View style={bx.dockCol}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <Text style={{ color: C.ink2, fontWeight: '700', flex: 1 }} numberOfLines={1}>
            {isTodayOutOfSlots ? `${days[dayIdx].label} · Hết ca nhận lịch` : `${days[dayIdx].label} · ${slot}`}
          </Text>
          <Text style={[bx.price, { fontSize: 20 }]}>{formatVND(shownTotal)}</Text>
        </View>
        <Btn
          title={placing ? 'Đang gửi yêu cầu…' : s.auth?.role === 'customer' && !s.auth.emailVerified ? 'Xác thực thư điện tử để đặt lịch' : 'Xác nhận đặt lịch'}
          disabled={placing || isTodayOutOfSlots}
          onPress={confirm}
        />
      </View>

      <Sheet
        visible={showEmailOtp}
        onClose={() => setShowEmailOtp(false)}
        title="Xác thực thư điện tử đặt dịch vụ"
        footer={(
          <Btn
            title={otpVerifying ? 'Đang kiểm tra...' : 'Xác nhận mã'}
            disabled={otpVerifying}
            onPress={handleVerifyEmailOtp}
          />
        )}
      >
        <Text style={{ color: C.ink2, lineHeight: 20, marginBottom: 12 }}>
          Để ngăn chặn đơn hàng ảo và gửi hóa đơn/phiếu bảo hành điện tử chính xác, vui lòng nhập mã xác thực 6 chữ số gửi tới địa chỉ thư điện tử:{' '}
          <Text style={{ fontWeight: '800', color: C.ink }}>{s.user?.email || s.auth?.email}</Text>
        </Text>
        <View
          style={{
            padding: 12,
            borderRadius: R.md,
            backgroundColor: C.primarySoft,
            borderWidth: 1,
            borderColor: C.primaryBorder,
            marginBottom: 12,
          }}
        >
          <Text style={{ fontSize: 12.5, color: C.navy, fontWeight: '700' }}>Kiểm tra hộp thư điện tử</Text>
          <Text style={{ fontSize: 12, color: C.primary, marginTop: 2 }}>
            Mã xác thực 6 chữ số {otpSent ? 'đã được gửi' : 'sẽ được gửi'} tới {s.user?.email || s.auth?.email} (hiệu lực {OTP_TTL_MINUTES} phút).
          </Text>
        </View>
        <Field
          label="Mã xác thực (6 chữ số)"
          value={emailOtpInput}
          onChangeText={(t) => { setEmailOtpInput(t.replace(/\D/g, '').slice(0, 6)); setEmailOtpErr(''); }}
          keyboardType="number-pad"
          placeholder="Nhập 6 chữ số (VD: 123456)"
          error={emailOtpErr}
        />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
          <Text style={ui.meta}>Mã có hiệu lực trong {OTP_TTL_MINUTES} phút</Text>
          <Tap onPress={handleSendEmailOtp} disabled={otpSending}>
            <Text style={ui.link}>{otpSending ? 'Đang gửi...' : 'Gửi lại mã xác thực'}</Text>
          </Tap>
        </View>
      </Sheet>

      <Sheet visible={showPay} onClose={() => setShowPay(false)} title="Phương thức thanh toán">
        <View style={{ marginBottom: 12 }}>
          <Text style={[ui.meta, { lineHeight: 18 }]}>
            Chọn hình thức thanh toán bạn mong muốn. Tiền chỉ được thu sau khi thợ hoàn thành sửa chữa & nghiệm thu máy chạy tốt.
          </Text>
        </View>

        <View style={{ gap: 10 }}>
          {PAYMENT_METHODS.map((pm) => {
            const on = payment === pm.label;
            return (
              <Tap
                key={pm.id}
                onPress={() => {
                  setPayment(pm.label);
                  setShowPay(false);
                  u.toast(`Đã chọn: ${pm.shortLabel || pm.label}`);
                }}
                style={{
                  flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12,
                  borderRadius: R.md, borderWidth: 1.5, borderColor: on ? C.primary : C.line,
                  backgroundColor: on ? C.primarySoft : C.card,
                }}
              >
                <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: on ? C.card : C.surface, alignItems: 'center', justifyContent: 'center' }}>
                  <AppIcon icon={pm.icon} size={22} color={on ? C.primary : C.ink2} strokeWidth={2.1} />
                </View>

                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <Text style={{ fontWeight: '800', fontSize: 13.5, color: on ? C.primary : C.ink }}>
                      {pm.label}
                    </Text>
                    {pm.badge ? (
                      <Badge text={pm.badge} fg={pm.badgeFg || '#fff'} bg={pm.badgeBg || C.primary} style={{ paddingHorizontal: 6, paddingVertical: 1 }} />
                    ) : null}
                  </View>
                  <Text style={[ui.meta, { fontSize: 11.5, marginTop: 3, lineHeight: 16 }]}>
                    {pm.desc}
                  </Text>
                  <Text style={{ fontSize: 11, color: C.green, fontWeight: '700', marginTop: 3 }}>
                    ✓ {pm.timing}
                  </Text>
                </View>

                <Radio on={on} />
              </Tap>
            );
          })}
        </View>

        <View style={{ marginTop: 14, padding: 10, borderRadius: R.md, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <AppIcon name="shield-check" size={18} color={C.green} strokeWidth={2.2} />
          <Text style={{ flex: 1, fontSize: 11.5, color: C.ink2, lineHeight: 16, fontWeight: '600' }}>
            Cam kết an tâm: 0đ trả trước. Khách hàng chỉ thanh toán khi đã nghiệm thu hài lòng và thợ ký biên bản hoàn tất.
          </Text>
        </View>
      </Sheet>
      <Sheet visible={showVoucher} onClose={() => setShowVoucher(false)} title="Mã giảm giá">
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Field value={voucherInput} onChangeText={setVoucherInput} placeholder="Nhập mã giảm giá" autoCapitalize="characters" style={{ flex: 1 }} />
          <Btn title="Áp dụng" onPress={() => applyVoucher(voucherInput)} style={{ minHeight: 52, paddingHorizontal: 18 }} />
        </View>
        <Text style={[bx.sec, { marginTop: 18 }]}>Mã có thể dùng</Text>
        {voucher ? (
          <Tap
            onPress={() => {
              const oldCode = voucher.code;
              setVoucher(null);
              setVoucherInput('');
              setShowVoucher(false);
              u.toast(`Đã huỷ mã ${oldCode}`, 'ℹ️');
            }}
            style={{
              flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
              padding: 12, borderRadius: R.md, borderWidth: 1, borderColor: C.redBorder,
              backgroundColor: C.redSoft, marginBottom: 10,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <AppIcon name="ban" size={16} color={C.redInk} strokeWidth={2.2} />
              <Text style={{ fontWeight: '700', color: C.redInk, fontSize: 13 }}>
                Không sử dụng mã giảm giá (Huỷ mã {voucher.code})
              </Text>
            </View>
            <Text style={{ color: C.redInk, fontWeight: '800', fontSize: 12.5 }}>✕ Bỏ chọn</Text>
          </Tap>
        ) : null}
        {allVouchers.map((v, idx) => {
          const ok = !v.min || subtotal >= v.min;
          const isSelected = Boolean(
            voucher && (v.customerVoucherId
              ? voucher.customerVoucherId === v.customerVoucherId
              : voucher.code === v.code && !voucher.customerVoucherId),
          );
          const vKey = v.customerVoucherId ? `w-${v.customerVoucherId}` : `p-${v.code}-${idx}`;
          return (
            <Tap
              key={vKey}
              style={[
                bx.voucher,
                !ok && { opacity: 0.5 },
                isSelected && { borderColor: C.primary, backgroundColor: C.primarySoft, borderWidth: 1.5 },
              ]}
              onPress={() => {
                if (isSelected) {
                  setVoucher(null);
                  setVoucherInput('');
                  setShowVoucher(false);
                  u.toast(`Đã huỷ mã ${v.code}`, 'ℹ️');
                } else {
                  applyVoucher(v);
                }
              }}
            >
              <View style={[bx.vLeft, v.wallet && { backgroundColor: C.navy }]}>
                <AppIcon icon={v.wallet ? 'gift' : 'ticket'} size={22} color={v.wallet ? '#fff' : C.primary} strokeWidth={2.1} />
              </View>
              <View style={{ flex: 1, padding: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ fontWeight: '800', color: C.ink }}>{v.code}</Text>
                  {isSelected ? <Badge text="Đang chọn" fg="#fff" bg={C.primary} style={{ paddingHorizontal: 5, paddingVertical: 1 }} /> : null}
                </View>
                <Text style={ui.meta}>{v.label}</Text>
                {v.wallet ? <Text style={[ui.meta, { color: C.primary, fontWeight: '700' }]}>Ví của bạn</Text> : null}
                {!ok ? <Text style={[ui.meta, { color: C.red }]}>Cần thêm {formatVND(v.min - subtotal)}</Text> : null}
              </View>
              <View style={{ paddingRight: 12 }}><Radio on={isSelected} /></View>
            </Tap>
          );
        })}
      </Sheet>

      {/* Sheet Thêm dịch vụ khác vào đơn đặt lịch */}
      <Sheet
        visible={showAddServiceSheet}
        onClose={() => setShowAddServiceSheet(false)}
        title="Thêm dịch vụ vào đơn"
        footer={(
          <Btn
            title={`Xong (${lines.length} dịch vụ · ${formatVND(total)})`}
            icon="✓"
            onPress={() => setShowAddServiceSheet(false)}
          />
        )}
      >
        <Text style={[ui.meta, { marginBottom: 10 }]}>
          Chọn thêm các dịch vụ vệ sinh, bảo dưỡng, nạp gas để thợ xử lý trọn gói cùng lúc (áp dụng ưu đãi gộp giảm tới 10%).
        </Text>

        {/* Tìm kiếm */}
        <Field
          value={svcSearch}
          onChangeText={setSvcSearch}
          placeholder="🔍 Tìm tên dịch vụ (VD: Sạc gas, Vệ sinh...)"
          style={{ marginBottom: 10 }}
        />

        {/* Phân loại danh mục */}
        <HScroll contentContainerStyle={{ gap: 6, marginBottom: 12 }}>
          <Chip
            label="Tất cả"
            on={selectedSvcCat === 'all'}
            onPress={() => setSelectedSvcCat('all')}
          />
          {CATEGORIES.map((c) => (
            <Chip
              key={c.id}
              icon={c.icon}
              label={c.label}
              on={selectedSvcCat === c.id}
              onPress={() => setSelectedSvcCat(c.id)}
            />
          ))}
        </HScroll>

        {/* Danh sách dịch vụ khả dụng */}
        <View style={{ gap: 10 }}>
          {availableServices.length === 0 ? (
            <Text style={[ui.meta, { textAlign: 'center', paddingVertical: 20 }]}>Không tìm thấy dịch vụ phù hợp.</Text>
          ) : (
            availableServices.map((svc) => {
              const existing = items.find((it) => it.id === svc.id);
              const curQty = existing?.qty || 0;
              return (
                <Card
                  key={svc.id}
                  style={{
                    flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12,
                    borderColor: curQty > 0 ? C.primary : C.line,
                    backgroundColor: curQty > 0 ? '#F6FAFF' : '#fff',
                  }}
                >
                  <Media item={svc} height={48} width={48} radius={10} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '800', fontSize: 13, color: C.ink }} numberOfLines={2}>
                      {svc.name}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                      <Text style={[ui.price, { fontSize: 13 }]}>{formatVND(svc.price)}</Text>
                      {svc.warranty ? (
                        <Badge text={svc.warranty} fg={C.primary} bg={C.primarySoft} style={{ paddingHorizontal: 5, paddingVertical: 1 }} />
                      ) : null}
                    </View>
                  </View>

                  {curQty > 0 ? (
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <Stepper
                        value={curQty}
                        min={0}
                        max={20}
                        onChange={(q) => {
                          if (q <= 0) {
                            if (lines.length <= 1) {
                              u.toast('Đơn cần ít nhất 1 dịch vụ', 'ℹ️');
                              return;
                            }
                            setItems((p) => (p.length <= 1 ? p : p.filter((it) => it.id !== svc.id)));
                          } else {
                            setItems((p) => p.map((it) => (it.id === svc.id ? { ...it, qty: q } : it)));
                          }
                        }}
                      />
                      <Text style={{ fontSize: 10.5, color: C.green, fontWeight: '700' }}>✓ Đã chọn ({curQty})</Text>
                    </View>
                  ) : (
                    <Btn
                      title="＋ Thêm"
                      variant="soft"
                      small
                      onPress={() => {
                        if (items.some((it) => it.id === svc.id)) return;
                        if (lines.length >= 10) {
                          u.toast('Mỗi đơn chọn tối đa 10 dịch vụ', '⚠️');
                          return;
                        }
                        setItems((p) => {
                          if (p.some((it) => it.id === svc.id) || p.length >= 10) return p;
                          return [...p, { id: svc.id, qty: 1 }];
                        });
                        u.toast(`Đã thêm ${svc.name}`, '✅');
                      }}
                    />
                  )}
                </Card>
              );
            })
          )}
        </View>
      </Sheet>
    </View>
  );
}

const Row = ({ l, v, green }) => (
  <View style={bx.billRow}>
    <Text style={{ color: C.muted, fontSize: 14 }}>{l}</Text>
    <Text style={{ color: green ? C.green : C.ink, fontWeight: '700', fontSize: 14 }}>{v}</Text>
  </View>
);

// =========================================================== ĐẶT THÀNH CÔNG
export function SuccessScreen({ params }) {
  const { s, nav } = useApp();
  const o = (s.orders || []).find((x) => x.code === params?.code);
  if (!o) {
    return (
      <NotFoundView
        title="Không tìm thấy đơn"
        body="Đơn vừa đặt chưa hiển thị (có thể đang đồng bộ). Bạn có thể xem lại trong mục Hoạt động."
        onBack={() => nav.go('home')}
      />
    );
  }
  const paymentLabel = String(o.payment || '');
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, paddingTop: 40, paddingBottom: 32 }}>
      <View style={bx.successIcon}><AppIcon name="check" size={48} color="#fff" strokeWidth={3} /></View>
      <Text style={bx.successTitle}>Đặt lịch thành công!</Text>
      <Text style={[bx.p, { textAlign: 'center', marginTop: 6 }]}>Mã đơn <Text style={{ fontWeight: '800', color: C.ink }}>{o.code}</Text>. Thợ sẽ gọi xác nhận trước khi đến.</Text>
      <Card style={{ marginTop: 24 }}>
        <Row l="Thời gian" v={`${o.dateLabel}`} />
        <Row l="Khung giờ" v={o.slot} />
        <Row l="Thanh toán" v={paymentLabel.length > 24 ? `${paymentLabel.slice(0, 24)}…` : (paymentLabel || '—')} />
        <View style={bx.totalRow}>
          <Text style={{ fontWeight: '800', color: C.ink }}>Tổng thanh toán</Text>
          <Text style={[bx.price, { fontSize: 20 }]}>{formatVND(o.total)}</Text>
        </View>
        <Text style={[ui.meta, { marginTop: 10 }]} numberOfLines={2}>📍 {o.address?.full}</Text>
      </Card>
      <Btn title="Theo dõi đơn hàng" style={{ marginTop: 24 }} onPress={() => { nav.reset(); nav.push('order', { code: o.code }); }} />
      <Btn title="Về trang chủ" variant="outline" style={{ marginTop: 10 }} onPress={() => nav.go('home')} />
    </ScrollView>
  );
}

// =========================================================== SỔ ĐỊA CHỈ
export function AddressesScreen({ params }) {
  const { s, a, d, nav, ui: u } = useApp();
  const selectMode = !!params.select;
  return (
    <View style={{ flex: 1 }}>
      <TopBar title={selectMode ? 'Chọn địa chỉ' : 'Sổ địa chỉ'} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 24 }}>
        {s.addresses.length === 0 ? (
          <EmptyState icon="map-pin" title="Chưa có địa chỉ" body="Thêm địa chỉ để thợ Minh Đức đến đúng nhà và phục vụ bạn." action="Thêm địa chỉ mới" onAction={() => nav.push('address-form', { useNow: selectMode })} />
        ) : s.addresses.map((ad) => {
          const on = d.address?.id === ad.id;
          return (
            <Card key={ad.id} style={[{ marginBottom: 12, padding: 0, overflow: 'hidden' }, on && { borderColor: C.primary, borderWidth: 1.5 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', padding: 16, gap: 12 }}>
                <Tap onPress={() => { a.selectAddress(ad.id); if (selectMode) nav.back(); }} hitSlop={8} style={{ paddingTop: 2 }} accessibilityLabel="Chọn địa chỉ">
                  <Radio on={on} />
                </Tap>
                <Tap
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
                  scaleTo={0.99}
                  onPress={() => {
                    if (selectMode) {
                      a.selectAddress(ad.id);
                      nav.back();
                    } else {
                      nav.push('address-form', { id: ad.id });
                    }
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Text style={bx.addrName}>{ad.gender === 'Nữ' ? 'Chị' : 'Anh'} {ad.name}</Text>
                      {ad.isDefault ? <Badge text="Mặc định" fg={C.greenInk} bg={C.greenSoft} /> : null}
                      {ad.lat != null && ad.lng != null ? <Badge text="Đã định vị" fg={C.primary} bg={C.primarySoft} /> : null}
                    </View>
                    <Text style={[bx.p, { marginTop: 2 }]}>{ad.phone}</Text>
                    <Text style={bx.p}>{ad.full}</Text>
                  </View>
                  {!selectMode ? <AppIcon icon="chevron-right" size={18} color={C.faint} strokeWidth={2.2} /> : null}
                </Tap>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line }}>
                {selectMode ? (
                  <Tap onPress={() => nav.push('address-form', { id: ad.id })} hitSlop={6}>
                    <Text style={ui.link}>Sửa</Text>
                  </Tap>
                ) : !on ? (
                  <Tap onPress={() => a.selectAddress(ad.id)} hitSlop={6}>
                    <Text style={ui.link}>Chọn địa chỉ này</Text>
                  </Tap>
                ) : (
                  <Text style={[ui.meta, { marginTop: 0, color: C.primary, fontWeight: '600' }]}>Đang sử dụng</Text>
                )}
                <Tap onPress={() => u.confirm('Xoá địa chỉ?', ad.full, () => a.deleteAddress(ad.id), 'Xoá', true)} hitSlop={6}>
                  <Text style={[ui.link, { color: C.red }]}>Xoá</Text>
                </Tap>
              </View>
            </Card>
          );
        })}
        {s.addresses.length ? <Btn title="Thêm địa chỉ mới" icon="＋" variant="soft" onPress={() => nav.push('address-form', { useNow: selectMode })} /> : null}
      </ScrollView>
    </View>
  );
}

export function AddressFormScreen({ params }) {
  const { s, a, nav } = useApp();
  const initial = params.id ? s.addresses.find((x) => x.id === params.id) : null;
  const [name, setName] = useState(initial?.name || s.user?.name || '');
  const [gender, setGender] = useState(initial?.gender || 'Nam');
  const [phone, setPhone] = useState(sanitizeVnPhoneInput(initial?.phone || s.user?.phone || ''));
  // Phường/xã Hà Nội sau sáp nhập: lấy từ backend (GET /locations/hanoi/wards), lưu ward_code.
  const [ward, setWard] = useState(initial?.wardCode ? { code: initial.wardCode, name: initial.wardName || initial.area } : null);
  const [wards, setWards] = useState([]);
  const [wardsState, setWardsState] = useState('loading'); // loading | ready | error
  const [wardQuery, setWardQuery] = useState('');
  const [saving, runSaving] = useBusy();
  const loadWards = React.useCallback(async () => {
    setWardsState('loading');
    try {
      const res = await callAction(hrmssApi.getHanoiWards.bind(hrmssApi));
      if (res?.ok) {
        setWards(res.data?.items || []);
        setWardsState('ready');
      } else {
        setWardsState('error');
      }
    } catch (e) {
      setWardsState('error');
    }
  }, []);
  useEffect(() => { loadWards(); }, [loadWards]);
  const area = ward?.name || '';
  // Sửa địa chỉ cũ: chỉ bỏ phần ", Phường X, Thành phố Hà Nội" backend đã ghép ở CUỐI chuỗi.
  // Không cắt ở dấu phẩy đầu tiên (VD: "Số 12, ngõ 45 Trần Duy Hưng" phải giữ nguyên).
  const initialStreet = (() => {
    if (!initial) return '';
    if (initial.street) return String(initial.street).trim();
    let full = String(initial.full || '').trim();
    const suffixes = [initial.wardName, initial.area, 'Thành phố Hà Nội', 'TP. Hà Nội', 'Hà Nội'].filter(Boolean);
    let changed = true;
    while (changed) {
      changed = false;
      for (const sfx of suffixes) {
        const tail = `, ${String(sfx).trim()}`;
        if (full.toLowerCase().endsWith(tail.toLowerCase())) {
          full = full.slice(0, -tail.length).trim();
          changed = true;
        }
      }
    }
    return full;
  })();
  const mustBeDefault = initial ? (s.addresses.length <= 1 && Boolean(initial.isDefault)) : s.addresses.length === 0;
  const [street, setStreet] = useState(initialStreet);
  const [isDefault, setIsDefault] = useState(mustBeDefault ? true : (initial ? !!initial.isDefault : false));
  const [showArea, setShowArea] = useState(false);
  const [coords, setCoords] = useState(() => (
    initial?.lat != null && initial?.lng != null
      ? { lat: Number(initial.lat), lng: Number(initial.lng) }
      : null
  ));
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState('');
  const [gpsHint, setGpsHint] = useState('');
  const [gpsMismatchNote, setGpsMismatchNote] = useState('');
  const coordsClearedRef = useRef(false);
  const coordsFromGpsRef = useRef(false);
  const gpsWardCodeRef = useRef(null);
  const [err, setErr] = useState({});

  const GPS_MISMATCH_KM = 3;

  const pickCurrentLocation = async () => {
    if (locating) return;
    setLocating(true);
    setLocError('');
    setGpsMismatchNote('');
    try {
      const loc = await getCheckInLocation({ timeoutMs: 10000, promptPermission: true });
      if (loc && loc.lat != null && loc.lng != null) {
        coordsClearedRef.current = false;
        coordsFromGpsRef.current = true;
        const nextCoords = { lat: loc.lat, lng: loc.lng };
        setCoords(nextCoords);
        // Reverse geocode kiểu Shopee: tự gợi ý / chọn khớp Phường/Xã Hà Nội và điền đường nếu đang trống.
        const place = await reverseGeocodeAddress(nextCoords, { timeoutMs: 4000 }).catch(() => null);
        if (place) {
          const summary = formatReverseGeocodeSummary(place);
          setGpsHint(summary);
          const matchedWard = matchHanoiWardFromAddress(place, wards);
          if (matchedWard) {
            gpsWardCodeRef.current = matchedWard.code;
            setWard({ code: matchedWard.code, name: matchedWard.name });
            setErr((prev) => ({ ...prev, area: '', form: '' }));
          }
          const suggestedStreet = formatSuggestedStreet(place);
          if (suggestedStreet && !street.trim()) {
            setStreet(suggestedStreet);
            setErr((prev) => ({ ...prev, street: '', form: '' }));
          }
        } else {
          setGpsHint('');
        }
      } else {
        setLocError('Không lấy được vị trí GPS. Kiểm tra quyền vị trí trên thiết bị rồi thử lại.');
      }
    } catch (_e) {
      setLocError('Không lấy được vị trí GPS. Kiểm tra quyền vị trí rồi thử lại.');
    } finally {
      setLocating(false);
    }
  };

  const commitSave = async (finalCoords) => {
    let res;
    try {
      res = (await callAction(a.saveAddress, {
        id: initial?.id,
        name: name.trim(),
        gender,
        phone: phone.trim(),
        area,
        wardCode: ward.code,
        wardName: ward.name,
        street: street.trim(),
        isDefault: mustBeDefault ? true : isDefault,
        latitude: finalCoords?.lat ?? null,
        longitude: finalCoords?.lng ?? null,
      })) || {};
    } catch (ex) {
      res = { ok: false, error: errorText(ex, 'Không lưu được địa chỉ. Vui lòng thử lại.') };
    }
    if (!res.ok) {
      const apiMsg = errorText(res, 'Không lưu được địa chỉ. Vui lòng thử lại.');
      const isAreaErr = res.code === 'INVALID_WARD' || /phường|xã|khu vực|ward/i.test(apiMsg);
      setErr((prev) => ({ ...prev, ...(isAreaErr ? { area: apiMsg } : { form: apiMsg }) }));
      return;
    }
    const id = res.id;
    if (params.useNow) {
      if (id) a.selectAddress(id);
      if (nav.stack.some((x) => x.name === 'checkout')) { nav.popTo('checkout'); return; }
    }
    nav.back();
  };

  const save = async () => {
    const e = {};
    if (!ward) e.area = 'Chọn phường/xã Hà Nội.';
    const nameErr = validateContactName(name);
    if (nameErr) e.name = nameErr;

    const phoneErr = validateVietnamesePhone(phone);
    if (phoneErr) e.phone = phoneErr;

    const streetErr = validateStreetAddress(street);
    if (streetErr) e.street = streetErr;

    setErr(e);
    if (Object.keys(e).length) return;
    await runSaving(async () => {
      let finalCoords = coords;
      const fullAddressText = `${street.trim()}, ${ward.name}, Thành phố Hà Nội`;
      if (!finalCoords && !coordsClearedRef.current) {
        const geo = await geocodeAddress(fullAddressText, { timeoutMs: 3000 }).catch(() => null);
        if (geo) {
          finalCoords = geo;
          setCoords(geo);
        } else {
          const silentLoc = await getCheckInLocation({ timeoutMs: 3000, promptPermission: false }).catch(() => null);
          if (silentLoc && silentLoc.lat != null && silentLoc.lng != null) {
            finalCoords = { lat: silentLoc.lat, lng: silentLoc.lng };
            setCoords(finalCoords);
          }
        }
        await commitSave(finalCoords);
        return;
      }

      // Kiểm tra kiểu Shopee: nếu đã có GPS mà địa chỉ chữ lệch > 3 km thì hỏi khách chọn nguồn toạ độ (không chặn cứng).
      if (finalCoords) {
        const geo = await geocodeAddress(fullAddressText, { timeoutMs: 3000 }).catch(() => null);
        const gap = geo ? distanceKm(finalCoords, geo) : null;
        if (gap != null && gap > GPS_MISMATCH_KM && Platform.OS !== 'web') {
          Alert.alert(
            'Vị trí GPS đang lệch với địa chỉ',
            `Toạ độ GPS hiện tại cách địa chỉ "${street.trim()}, ${ward.name}" khoảng ${gap} km. Bạn muốn lưu theo bên nào?`,
            [
              { text: 'Huỷ', style: 'cancel' },
              {
                text: 'Dùng theo địa chỉ chữ',
                onPress: () => {
                  coordsFromGpsRef.current = false;
                  gpsWardCodeRef.current = null;
                  setCoords(geo);
                  setGpsHint('');
                  setGpsMismatchNote('');
                  runSaving(() => commitSave(geo));
                },
              },
              {
                text: 'Giữ GPS hiện tại',
                onPress: () => {
                  runSaving(() => commitSave(finalCoords));
                },
              },
            ],
          );
          return;
        }
      }

      await commitSave(finalCoords);
    });
  };

  return (
    <View style={{ flex: 1 }}>
      <TopBar title={initial ? 'Sửa địa chỉ' : 'Thêm địa chỉ mới'} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        <Card>
          <Text style={bx.h}>Thông tin liên hệ</Text>
          <Segmented items={[{ id: 'Nam', label: 'Anh' }, { id: 'Nữ', label: 'Chị' }]} value={gender} onChange={setGender} style={{ marginTop: 10 }} />
          <Field
            label="Họ và tên"
            value={name}
            onChangeText={(t) => {
              setName(t);
              if (err.name || err.form) setErr((prev) => ({ ...prev, name: '', form: '' }));
            }}
            onBlur={() => {
              if (name.trim()) {
                const nameErr = validateContactName(name);
                if (nameErr) setErr((prev) => ({ ...prev, name: nameErr }));
              }
            }}
            placeholder="Tên người liên hệ (VD: Nguyễn Văn An)"
            error={err.name}
          />
          <Field
            label="Số điện thoại"
            value={phone}
            onChangeText={(t) => {
              const p = sanitizeVnPhoneInput(t);
              setPhone(p);
              if (p.length === 10) {
                const phoneErr = validateVietnamesePhone(p);
                setErr((prev) => ({ ...prev, phone: phoneErr, form: '' }));
              } else if (err.phone || err.form) {
                setErr((prev) => ({ ...prev, phone: '', form: '' }));
              }
            }}
            onBlur={() => {
              if (phone) {
                const phoneErr = validateVietnamesePhone(phone);
                if (phoneErr) setErr((prev) => ({ ...prev, phone: phoneErr }));
              }
            }}
            keyboardType="phone-pad"
            placeholder="10 chữ số (bắt đầu bằng 03, 05, 07, 08, 09)"
            error={err.phone}
          />
        </Card>
        <Card style={{ marginTop: 12 }}>
          <Text style={bx.h}>Địa chỉ</Text>
          <SelectRow label="Phường/Xã (Hà Nội)" icon="🗺️" value={area} placeholder="Chọn phường/xã" onPress={() => setShowArea(true)} />
          {err.area ? <Text style={{ color: C.red, fontSize: 12, marginTop: 4 }}>{err.area}</Text> : null}
          <Field
            label="Số nhà, tên đường"
            value={street}
            onChangeText={(t) => {
              setStreet(t);
              if (err.street || err.form) setErr((prev) => ({ ...prev, street: '', form: '' }));
            }}
            onBlur={() => {
              if (street.trim()) {
                const streetErr = validateStreetAddress(street);
                if (streetErr) setErr((prev) => ({ ...prev, street: streetErr }));
              }
            }}
            placeholder="VD: Số 12 ngõ 45 hoặc 128 Trần Duy Hưng"
            error={err.street}
          />
          <Checkbox
            on={mustBeDefault ? true : isDefault}
            onPress={() => { if (!mustBeDefault) setIsDefault(!isDefault); }}
            label={mustBeDefault ? 'Đặt làm địa chỉ mặc định (bắt buộc)' : 'Đặt làm địa chỉ mặc định'}
          />
          <View style={{ marginTop: 12, padding: 10, borderRadius: R.md, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink, flex: 1 }}>
                Vị trí định vị (tìm thợ trong 20 km)
              </Text>
              {coords ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Badge text="Đã có toạ độ" fg={C.greenInk} bg={C.greenSoft} />
                  <Tap
                    onPress={() => {
                      coordsClearedRef.current = true;
                      coordsFromGpsRef.current = false;
                      gpsWardCodeRef.current = null;
                      setCoords(null);
                      setGpsHint('');
                      setGpsMismatchNote('');
                      setLocError('');
                    }}
                    hitSlop={6}
                  >
                    <Text style={[ui.link, { color: C.red, fontSize: 12 }]}>Xoá</Text>
                  </Tap>
                </View>
              ) : null}
            </View>
            {coords ? (
              <View style={{ gap: 2 }}>
                <Text style={[ui.meta, { marginTop: 0 }]}>
                  Toạ độ: {Number(coords.lat).toFixed(5)}, {Number(coords.lng).toFixed(5)}
                </Text>
                {gpsHint ? (
                  <Text style={[ui.meta, { marginTop: 0, color: C.sub }]}>
                    Vị trí ước tính: {gpsHint}
                  </Text>
                ) : null}
              </View>
            ) : (
              <Text style={[ui.meta, { marginTop: 0 }]}>
                Chưa có toạ độ — lấy GPS tại nhà để tìm thợ gần nhất
              </Text>
            )}
            {gpsMismatchNote ? <Text style={{ color: C.amber || '#B45309', fontSize: 12 }}>{gpsMismatchNote}</Text> : null}
            {locError ? <Text style={{ color: C.red, fontSize: 12 }}>{locError}</Text> : null}
            <Btn
              title={locating ? 'Đang định vị…' : 'Lấy vị trí hiện tại (GPS)'}
              icon="map-pin"
              variant="soft"
              small
              disabled={locating}
              onPress={pickCurrentLocation}
            />
          </View>
        </Card>
        {err.form ? <Text style={{ color: C.red, fontSize: 12.5, fontWeight: '600', marginTop: 10 }}>{err.form}</Text> : null}
      </ScrollView>
      <View style={bx.dockCol}><Btn title={saving ? 'Đang lưu…' : 'Lưu địa chỉ'} disabled={saving} onPress={save} /></View>
      <Sheet visible={showArea} onClose={() => setShowArea(false)} title="Chọn phường/xã (Hà Nội)">
        <Field label="Tìm phường/xã" value={wardQuery} onChangeText={setWardQuery} placeholder="VD: Cầu Giấy, Đống Đa" />
        {wardsState === 'loading' ? <Text style={ui.meta}>Đang tải danh sách phường/xã…</Text> : null}
        {wardsState === 'error' ? (
          <View style={{ paddingVertical: 12, gap: 8 }}>
            <Text style={[ui.meta, { color: C.red }]}>Không tải được danh sách phường/xã. Kiểm tra kết nối mạng.</Text>
            <Btn title="Thử lại" small variant="soft" onPress={loadWards} style={{ alignSelf: 'flex-start' }} />
          </View>
        ) : null}
        {wardsState === 'ready' && wards.length === 0 ? <Text style={ui.meta}>Chưa có dữ liệu phường/xã.</Text> : null}
        {(() => {
          const q = normalize(wardQuery.trim());
          const filteredWards = wards.filter((w) => !q || normalize(w.name).includes(q));
          return (
            <>
              {wardsState === 'ready' && filteredWards.length > 0 ? (
                <Text style={[ui.meta, { marginTop: 4, marginBottom: 4 }]}>{filteredWards.length} phường/xã phù hợp</Text>
              ) : null}
              {wardsState === 'ready' && wards.length > 0 && filteredWards.length === 0 ? (
                <Text style={[ui.meta, { marginTop: 8 }]}>Không tìm thấy phường/xã khớp "{wardQuery.trim()}".</Text>
              ) : null}
              {filteredWards.map((w) => (
                <Tap
                  key={w.code}
                  style={bx.option}
                  onPress={() => {
                    setWard({ code: w.code, name: w.name });
                    setShowArea(false);
                    setErr((prev) => ({ ...prev, area: '' }));
                    if (coordsFromGpsRef.current && gpsWardCodeRef.current != null && String(gpsWardCodeRef.current) !== String(w.code)) {
                      setGpsMismatchNote('Bạn vừa đổi phường/xã khác với vị trí GPS đã lấy. Hãy bấm lấy lại GPS hoặc xoá toạ độ nếu đặt hộ địa chỉ khác.');
                    } else {
                      setGpsMismatchNote('');
                    }
                  }}
                >
                  <Radio on={String(ward?.code ?? '') === String(w.code)} />
                  <Text style={bx.optionText}>{w.name}</Text>
                </Tap>
              ))}
            </>
          );
        })()}
      </Sheet>
    </View>
  );
}

export const bx = StyleSheet.create({
  floatBar: { position: 'absolute', top: 12, left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-between' },
  floatBtn: { backgroundColor: 'rgba(255,255,255,0.95)', ...shadow.md },
  sheet: { backgroundColor: '#fff', marginTop: -24, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, paddingBottom: 18 },
  name: { fontSize: 21, fontWeight: '800', color: C.ink, lineHeight: 28, marginTop: 10, letterSpacing: -0.3 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  price: { color: C.navy, fontWeight: '900', fontSize: 25, fontVariant: ['tabular-nums'] },
  off: { backgroundColor: C.redSoft, borderWidth: 1, borderColor: C.redBorder, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  offText: { color: C.redInk, fontSize: 12, fontWeight: '800' },
  trust: { flexDirection: 'row', marginTop: 16, backgroundColor: C.surface, borderRadius: 14, paddingVertical: 13, borderWidth: 1, borderColor: 'rgba(226,232,240,0.8)' },
  trustItem: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  trustT: { fontSize: 11, color: C.muted, marginTop: 4, textAlign: 'center' },
  trustV: { fontSize: 13, color: C.ink, fontWeight: '800', marginTop: 1, textAlign: 'center' },
  h: { fontSize: 16, fontWeight: '800', color: C.ink, marginBottom: 6 },
  p: { fontSize: 14, color: C.ink2, lineHeight: 21 },
  commit: { width: '50%', flexDirection: 'row', gap: 8, paddingVertical: 8, paddingRight: 8 },
  commitT: { fontSize: 13, fontWeight: '800', color: C.ink },
  commitS: { fontSize: 11, color: C.muted, lineHeight: 15, marginTop: 1 },
  video: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.navy, borderRadius: R.md, padding: 14, marginVertical: 10 },
  play: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  dot: { width: 26, height: 26, borderRadius: 13, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' },
  dotText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  rail: { width: 2, flex: 1, backgroundColor: C.line, marginVertical: 3 },
  stepT: { fontSize: 14, fontWeight: '800', color: C.ink, marginTop: 3 },
  stepI: { fontSize: 13, color: C.ink2, lineHeight: 19, marginTop: 2 },
  review: { flexDirection: 'row', gap: 10, paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.line },
  rAvatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' },
  rName: { fontSize: 14, fontWeight: '800', color: C.ink },
  dock: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: C.line, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 14 },
  dockCart: { minHeight: 44, paddingHorizontal: 11, borderRadius: R.md, borderWidth: 1.5, borderColor: C.line, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 5 },
  dockCartText: { color: C.ink, fontWeight: '700', fontSize: 12.5, includeFontPadding: false },
  dockCol: { backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: C.line, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 14 },
  lineName: { flex: 1, fontSize: 14, fontWeight: '700', color: C.ink, lineHeight: 19 },
  addMore: { height: 48, borderRadius: R.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.primaryBorder, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  addAddr: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: R.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.primary, backgroundColor: C.primarySoft },
  addrName: { fontSize: 15, fontWeight: '800', color: C.ink },
  sec: { fontSize: 15, fontWeight: '800', color: C.ink, marginTop: 22, marginBottom: 10 },
  day: { width: 76, minHeight: 68, paddingVertical: 6, borderRadius: R.md, borderWidth: 1.5, borderColor: C.line, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: C.primary, borderColor: C.primary },
  dayLabel: { fontSize: 12, color: C.muted, fontWeight: '600' },
  dayDate: { fontSize: 16, color: C.ink, fontWeight: '800', marginTop: 2 },
  billRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: C.line, borderStyle: 'dashed', paddingTop: 12, marginTop: 12 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.line },
  optionText: { fontSize: 15, color: C.ink, fontWeight: '500', flex: 1 },
  voucher: { flexDirection: 'row', alignItems: 'center', borderRadius: R.md, borderWidth: 1, borderColor: C.line, marginBottom: 10, overflow: 'hidden', backgroundColor: '#fff' },
  vLeft: { width: 64, alignSelf: 'stretch', backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' },
  successIcon: { width: 96, height: 96, borderRadius: 48, backgroundColor: C.green, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', ...shadow.md },
  successTitle: { fontSize: 24, fontWeight: '900', color: C.ink, textAlign: 'center', marginTop: 20 },
  thumb: { width: 76, height: 76, borderRadius: 14, backgroundColor: C.surface, overflow: 'hidden', position: 'relative' },
  thumbX: { position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(15,23,42,0.7)', alignItems: 'center', justifyContent: 'center' },
  thumbAdd: { width: 76, height: 76, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.primary, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center', gap: 2 },
  stepHeader: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line, gap: 6 },
  stepCircle: { width: 20, height: 20, borderRadius: 10, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line, flexShrink: 0 },
  stepCircleDone: { backgroundColor: C.green, borderColor: C.green },
  stepCircleCur: { backgroundColor: C.primary, borderColor: C.primary },
  stepNum: { fontSize: 10.5, fontWeight: '800', color: C.muted },
  stepLbl: { fontSize: 12, fontWeight: '600', color: C.muted },
  stepConn: { flex: 1, height: 1.5, backgroundColor: C.line },
});

