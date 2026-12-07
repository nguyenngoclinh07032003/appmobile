// Sheet chốt giá mua thực tế + ảnh biên lai cho các vật tư mua ngoài đã báo giá dao động ở Bước 1.
// Khi thợ gửi xong, backend tạo báo giá phụ để khách nghiệm thu trước khi thanh toán hoàn thành.
import React, { useEffect, useState } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { C, R } from '../../../theme';
import { formatVND, formatNumberInput } from '../../../constants/data';
import { useApp, bookedValue, tierPartDiscountAmount, lateDiscountAmount, getPendingExternalEstimates } from '../../../context';
import { Btn, Field, Sheet, Stepper, Tap, ui, AppIcon, Badge, AttachmentImage } from '../../../components';
import { pickCamera, pickImage } from '../../../utils/media';
import { formatRangeVND, normalizeExternalPartName, matchReceiptsToQuoteLines } from '../../../utils/externalPartsPricing';
import { validateQuoteItemWarrantyFields } from '../../../utils/materialWarranty';
import { toVietnamese } from '../../../utils/viText';
import { useBusyRunner } from './useBusyRunner';

const parseNum = (text) => parseInt(String(text || '').replace(/[^0-9]/g, ''), 10) || 0;

export function ExternalPartsFinalizeSheet({
  o,
  visible,
  onClose,
  initialSummary = '',
  onPreviewPhoto,
  sharedExtraParts,
  onChangeSharedExtraParts,
}) {
  const { a, ui: u } = useApp();
  const { run, isBusy } = useBusyRunner();
  const [parts, setParts] = useState([]);
  const [summary, setSummary] = useState(initialSummary);
  const [showAddExtra, setShowAddExtra] = useState(false);
  const [newPartName, setNewPartName] = useState('');
  const [newPartPriceText, setNewPartPriceText] = useState('');
  const [newPartReceiptUri, setNewPartReceiptUri] = useState(null);
  const [openWarrantyMap, setOpenWarrantyMap] = useState({});

  useEffect(() => {
    if (!visible || !o) return;
    setSummary(initialSummary);
    setShowAddExtra(false);
    setNewPartName('');
    setNewPartPriceText('');
    setNewPartReceiptUri(null);
    setOpenWarrantyMap({});

    const sharedByName = new Map(
      (Array.isArray(sharedExtraParts) ? sharedExtraParts : []).map((p) => [normalizeExternalPartName(p.name), p]),
    );
    const sharedInline = (Array.isArray(sharedExtraParts) ? sharedExtraParts : []).filter((p) => p.isAddedInline);

    const isRevision = o.externalPriceState === 'revision_requested' && o.quote?.isExternalFinalization;
    if (isRevision) {
      // Giữ cả linh kiện mua ngoài và vật tư kho gửi kèm (loại bỏ dịch vụ gốc, mục đã duyệt trước và khoảng giá dự kiến).
      const finLines = (o.quote?.lines || []).filter(
        (l) => !l.isOriginal && !l.isPriorApproved && !l.isEstimatedRange,
      );
      const { lineReceipts } = matchReceiptsToQuoteLines(finLines, o.evidence || []);
      const baseParts = finLines.map((l, idx) => {
        const draft = sharedByName.get(normalizeExternalPartName(l.name));
        const matched = lineReceipts.get(idx) || null;
        const isWh = Boolean(draft?.isWarehouse || l.isWarehouse || (!l.isCustom && (l.type === 'part' || Boolean(l.matId))));
        return {
          id: draft?.id || l.dbItemId || `rev_${idx}`,
          ...(draft?.syncKey ? { syncKey: draft.syncKey } : {}),
          ...(draft?.qtyTouched ? { qtyTouched: true } : {}),
          matId: draft?.matId || l.matId || null,
          dbMaterialId: draft?.dbMaterialId || l.dbMaterialId || null,
          isWarehouse: isWh,
          name: l.name,
          minPrice: l.minPrice,
          maxPrice: l.maxPrice,
          qty: draft ? Math.max(1, Number(draft.qty) || 1) : Math.max(1, Number(l.qty) || 1),
          origQty: draft?.origQty ?? Math.max(1, Number(l.origQty ?? l.qty) || 1),
          alreadyBilledUnitPrice: Number(l.priorDeposit) || 0,
          actualPriceText: draft?.actualPriceText || formatNumberInput(String(l.actualPrice ?? l.price ?? '')),
          receiptId: draft?.receiptId || l.receiptId || matched?.dbAttachmentId || null,
          receiptUrl: draft?.receiptUrl || l.receiptUrl || matched?.uri || null,
          receiptUri: draft?.receiptUri || null,
          warrantyDays: draft?.warrantyDays ?? (l.warrantyDays != null ? String(l.warrantyDays) : ''),
          externalWarrantyCode: draft?.externalWarrantyCode ?? (l.externalWarrantyCode || ''),
          serialNumber: draft?.serialNumber ?? (l.serialNumber || ''),
        };
      });
      setParts([...baseParts, ...sharedInline]);
      return;
    }

    const pending = getPendingExternalEstimates(o);
    const baseParts = pending.map((est, idx) => {
      const draft = sharedByName.get(normalizeExternalPartName(est.name));
      return {
        id: draft?.id || est.itemId || `est_${idx}`,
        ...(draft?.syncKey ? { syncKey: draft.syncKey } : {}),
        ...(draft?.qtyTouched ? { qtyTouched: true } : {}),
        matId: draft?.matId || est.matId || null,
        dbMaterialId: draft?.dbMaterialId || est.dbMaterialId || null,
        isWarehouse: Boolean(draft?.isWarehouse || est.isWarehouse),
        name: est.name,
        minPrice: est.minPrice,
        maxPrice: est.maxPrice,
        qty: draft ? Math.max(1, Number(draft.qty) || 1) : Math.max(1, Number(est.qty) || 1),
        origQty: draft?.origQty ?? Math.max(1, Number(est.origQty ?? est.qty) || 1),
        alreadyBilledUnitPrice: Number(est.alreadyBilledUnitPrice) || 0,
        actualPriceText: draft?.actualPriceText
          || (est.alreadyBilledUnitPrice > 0 ? formatNumberInput(String(est.alreadyBilledUnitPrice)) : ''),
        receiptId: draft?.receiptId || null,
        receiptUri: draft?.receiptUri || null,
        warrantyDays: draft?.warrantyDays ?? (est.warrantyDays != null ? String(est.warrantyDays) : ''),
        externalWarrantyCode: draft?.externalWarrantyCode ?? (est.externalWarrantyCode || ''),
        serialNumber: draft?.serialNumber ?? (est.serialNumber || ''),
      };
    });
    setParts([...baseParts, ...sharedInline]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!o) return null;
  const busyKey = `finalize-ext:${o.code}`;
  const busy = isBusy(busyKey);

  const pickReceiptImage = async (useCamera, onPicked) => {
    try {
      let uri = useCamera ? await pickCamera() : await pickImage();
      if (uri === null && useCamera) uri = await pickImage();
      if (!uri) {
        if (uri === null) {
          u.alert('Chưa chọn được ảnh', 'Vui lòng cấp quyền truy cập máy ảnh/thư viện để tải ảnh hoá đơn.', 'camera');
        }
        return;
      }
      onPicked?.(uri);
    } catch (e) {
      u.alert('Không tải được ảnh', toVietnamese(e?.message, 'Vui lòng thử lại.') || 'Vui lòng thử lại.', 'camera');
    }
  };

  const pickReceipt = (partId, useCamera) =>
    pickReceiptImage(useCamera, (uri) => {
      setParts((prev) => prev.map((p) => (p.id === partId ? { ...p, receiptUri: uri } : p)));
    });

  const pickNewPartReceipt = (useCamera) =>
    pickReceiptImage(useCamera, (uri) => {
      setNewPartReceiptUri(uri);
    });

  const isRevision = o.externalPriceState === 'revision_requested' && o.quote?.isExternalFinalization;
  const pendingEstNames = new Set(getPendingExternalEstimates(o).map((e) => normalizeExternalPartName(e.name)));
  const currentPartNames = new Set(parts.map((p) => normalizeExternalPartName(p.name)));
  const fixedApprovedExtras = (o.quote?.lines || [])
    .filter(
      (l) =>
        (o.quote?.approved || l.isPriorApproved) &&
        !l.isOriginal &&
        !l.isEstimatedRange &&
        (!l.isFinalizedExternal || !currentPartNames.has(normalizeExternalPartName(l.name))),
    )
    .reduce((sum, l) => sum + (Number(l.isFinalizedExternal ? (l.actualPrice ?? l.price) : l.price) || 0) * Math.max(1, Number(l.qty) || 1), 0);
  const billedExternalDeposits = parts.reduce(
    (sum, p) => sum + (Number(p.alreadyBilledUnitPrice) || 0) * Math.max(1, Number(p.origQty ?? p.qty) || 1),
    0,
  );
  const baseGross = o.quote?.approvedTotal != null
    ? (Number(o.quote.approvedTotal) || 0)
    : (bookedValue(o) + (Number(o.quote?.initialServiceDelta) || 0) + fixedApprovedExtras + billedExternalDeposits);
  const rawBaseBeforeFinalization =
    baseGross -
    tierPartDiscountAmount(o) -
    (Number(o.voucherDiscount) || 0) -
    lateDiscountAmount(o);
  const baseBeforeFinalization = !isRevision && o?.bill && (o.bill.quotationTotal != null || o.bill.supplementalTotal > 0)
    ? (rawBaseBeforeFinalization < 0 ? rawBaseBeforeFinalization : Math.min(Number(o.bill.amountDue) || 0, rawBaseBeforeFinalization))
    : rawBaseBeforeFinalization;

  const actualPartsTotal = parts.reduce((sum, p) => sum + parseNum(p.actualPriceText) * p.qty, 0);
  const addedExternalDelta = parts.reduce(
    (sum, p) => sum + Math.max(0, parseNum(p.actualPriceText) * p.qty - (Number(p.alreadyBilledUnitPrice) || 0) * Math.max(1, Number(p.origQty ?? p.qty) || 1)),
    0,
  );
  const projectedTotal = Math.max(0, baseBeforeFinalization + addedExternalDelta);

  const close = () => {
    if (busy) return;
    if (onChangeSharedExtraParts) {
      const preservedInline = parts.filter((p) => p.isAddedInline);
      const editedByName = new Map(
        parts.filter((p) => !p.isAddedInline).map((p) => [normalizeExternalPartName(p.name), p]),
      );
      const keptExisting = (Array.isArray(sharedExtraParts) ? sharedExtraParts : [])
        .filter((p) => !p.isAddedInline)
        .map((p) => {
          const key = normalizeExternalPartName(p.name);
          const edited = editedByName.get(key);
          editedByName.delete(key);
          if (!edited) return { ...p };
          return {
            ...p,
            ...edited,
            id: p.id || edited.id,
            syncKey: p.syncKey || edited.syncKey,
            qtyTouched: Boolean(p.qtyTouched || edited.qtyTouched),
          };
        });
      const remainingEdited = [...editedByName.values()].map((p) => ({ ...p }));
      const byName = new Map();
      [...keptExisting, ...remainingEdited, ...preservedInline].forEach((p) => {
        byName.set(normalizeExternalPartName(p.name), p);
      });
      onChangeSharedExtraParts([...byName.values()]);
    }
    onClose?.();
  };

  const submit = () => run(busyKey, async () => {
    for (const p of parts) {
      const hasExtWarranty = !p.isWarehouse && Boolean(
        String(p.warrantyDays || '').trim() || String(p.externalWarrantyCode || '').trim(),
      );
      if (hasExtWarranty && !p.receiptUri && !p.receiptId && !p.receiptUrl) {
        u.alert(
          'Cần ảnh hoá đơn',
          `${p.name}: Khi nhập bảo hành hãng cho vật tư mua ngoài, vui lòng chụp hoặc chọn ảnh hoá đơn.`,
          'camera',
        );
        return false;
      }
      const wCheck = validateQuoteItemWarrantyFields({
        isExternalPurchase: !p.isWarehouse,
        warrantyDays: p.isWarehouse ? undefined : p.warrantyDays,
        externalWarrantyCode: p.isWarehouse ? undefined : p.externalWarrantyCode,
        serialNumber: p.serialNumber,
      });
      if (!wCheck.ok) {
        u.alert('Thông tin bảo hành chưa hợp lệ', `${p.name}: ${wCheck.error}`, 'alert-triangle');
        return false;
      }
    }
    const payloadParts = parts.map((p) => ({
      name: p.name,
      matId: p.matId || null,
      dbMaterialId: p.dbMaterialId || null,
      isWarehouse: Boolean(p.isWarehouse),
      minPrice: p.minPrice,
      maxPrice: p.maxPrice,
      qty: p.qty,
      origQty: Math.max(1, Number(p.origQty ?? p.qty) || 1),
      alreadyBilledUnitPrice: p.alreadyBilledUnitPrice,
      actualPrice: parseNum(p.actualPriceText),
      receiptUri: p.receiptUri,
      receiptId: p.receiptId,
      receiptUrl: p.receiptUrl || null,
      serialNumber: String(p.serialNumber || '').trim() || null,
      warrantyDays: !p.isWarehouse && String(p.warrantyDays || '').trim() !== '' ? Number(p.warrantyDays) : null,
      externalWarrantyCode: !p.isWarehouse ? (String(p.externalWarrantyCode || '').trim() || null) : null,
    }));
    const ok = await Promise.resolve(
      a.submitExternalPartsActualPrice(o.code, {
        parts: payloadParts,
        summary: summary.trim(),
      }),
    );
    if (ok) {
      onChangeSharedExtraParts?.((prev) => prev.filter((p) => !p.isAddedInline));
      onClose?.();
    }
    return ok;
  });

  return (
    <Sheet
      visible={visible}
      onClose={close}
      title="Chốt giá vật tư mua ngoài"
      footer={(
        <Btn
          title={busy ? 'Đang gửi cho khách…' : 'Gửi giá thực tế để khách nghiệm thu'}
          icon="send"
          disabled={busy || !parts.length}
          onPress={submit}
        />
      )}
    >
      <View style={st.notice}>
        <AppIcon name="receipt-text" size={18} color={C.primary} strokeWidth={2.2} />
        <Text style={st.noticeText}>
          Ở bước trước bạn báo theo khoảng giá dao động. Hãy nhập giá mua thực tế trên hoá đơn và đính kèm ảnh biên lai để khách hàng nghiệm thu trước khi thanh toán.
        </Text>
      </View>

      {isRevision && o.quote?.rejectReason ? (
        <View style={st.reviseBox}>
          <Text style={st.reviseTitle}>🔄 Khách yêu cầu kiểm tra lại giá:</Text>
          <Text style={st.reviseReason}>{o.quote.rejectReason}</Text>
        </View>
      ) : null}

      {parts.map((p, idx) => {
        const actualNum = parseNum(p.actualPriceText);
        const hasRange = p.minPrice != null && p.maxPrice != null && p.maxPrice > 0;
        const inRange = hasRange && actualNum >= p.minPrice && actualNum <= p.maxPrice;
        const existingImg = p.receiptUrl || (p.receiptId
          ? (o.evidence || []).find((e) => String(e.dbAttachmentId) === String(p.receiptId))?.uri
          : null);
        const previewUri = p.receiptUri || existingImg;
        const canRemovePart = Boolean(
          p.isAddedInline ||
          (!p.alreadyBilledUnitPrice && !(p.maxPrice > 0) && !pendingEstNames.has(normalizeExternalPartName(p.name))),
        );

        return (
          <View key={p.id} style={st.partCard}>
            <View style={st.partHead}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={st.partName}>{idx + 1}. {p.name}</Text>
                {hasRange ? (
                  <Text style={st.rangeSub}>
                    Giá dao động đã báo: {formatRangeVND(p.minPrice, p.maxPrice)} / cái
                  </Text>
                ) : null}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Stepper
                  value={p.qty}
                  onChange={(q) => setParts((prev) => prev.map((x) => (x.id === p.id ? { ...x, qty: q, qtyTouched: true } : x)))}
                />
                {canRemovePart ? (
                  <Tap
                    onPress={() => {
                      setParts((prev) => prev.filter((x) => x.id !== p.id));
                      const cleanKey = normalizeExternalPartName(p.name);
                      onChangeSharedExtraParts?.((prev) => prev.filter((x) => x.id !== p.id && normalizeExternalPartName(x.name) !== cleanKey));
                    }}
                    hitSlop={8}
                    style={{ padding: 4 }}
                  >
                    <Text style={{ color: C.red, fontSize: 13, fontWeight: '800' }}>✕</Text>
                  </Tap>
                ) : null}
              </View>
            </View>

            <Field
              label="Mức giá cuối cùng (VNĐ / cái) *"
              placeholder={hasRange ? `VD: ${formatNumberInput(String(p.minPrice))}` : 'Nhập giá chốt (VD: 150.000)...'}
              value={p.actualPriceText}
              onChangeText={(t) => setParts((prev) => prev.map((x) => (x.id === p.id ? { ...x, actualPriceText: formatNumberInput(t) } : x)))}
              keyboardType="numeric"
              style={{ marginTop: 6 }}
            />

            {actualNum > 0 && hasRange ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 }}>
                <AppIcon
                  name={inRange ? 'check-circle-2' : 'alert-triangle'}
                  size={14}
                  color={inRange ? C.green : C.orange}
                  strokeWidth={2.3}
                />
                <Text style={{ fontSize: 12, fontWeight: '700', color: inRange ? C.green : C.orange, flex: 1 }}>
                  {inRange
                    ? `Nằm trong khoảng giá dự kiến (Thành tiền: ${formatVND(actualNum * p.qty)})`
                    : `Ngoài khoảng giá dự kiến (${formatRangeVND(p.minPrice, p.maxPrice)}) — hãy chụp rõ hoá đơn để khách đối chiếu`}
                </Text>
              </View>
            ) : null}

            <>
              <Text style={[ui.fieldLabel, { marginTop: 12, marginBottom: 6 }]}>
                Ảnh biên lai / hoá đơn (tuỳ chọn)
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                {previewUri ? (
                  <View style={{ position: 'relative' }}>
                    <Tap
                      onPress={() =>
                        onPreviewPhoto?.({
                          uri: previewUri,
                          attachmentId: p.receiptId ?? null,
                          title: `Hoá đơn vật tư · ${p.name}`,
                        })
                      }
                    >
                      <View style={st.thumb}>
                        <AttachmentImage
                          uri={previewUri}
                          attachmentId={p.receiptId ?? null}
                          style={{ width: '100%', height: '100%' }}
                          compact
                        />
                      </View>
                    </Tap>
                    {p.receiptUri ? (
                      <Tap
                        onPress={() => setParts((prev) => prev.map((x) => (x.id === p.id ? { ...x, receiptUri: null } : x)))}
                        hitSlop={6}
                        style={{ position: 'absolute', top: -5, right: -5, width: 18, height: 18, borderRadius: 9, backgroundColor: 'rgba(15,23,42,0.78)', alignItems: 'center', justifyContent: 'center' }}
                      >
                        <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>✕</Text>
                      </Tap>
                    ) : null}
                  </View>
                ) : (
                  <View style={[st.thumb, st.thumbEmpty]}>
                    <AppIcon name="receipt-text" size={22} color={C.muted} />
                  </View>
                )}
                <View style={{ flex: 1, gap: 6 }}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Btn
                      title={previewUri ? 'Chụp lại' : 'Chụp hoá đơn'}
                      icon="camera"
                      small
                      variant="soft"
                      style={{ flex: 1 }}
                      onPress={() => pickReceipt(p.id, true)}
                    />
                    <Btn
                      title="Tải ảnh lên"
                      icon="image"
                      small
                      variant="outline"
                      style={{ flex: 1 }}
                      onPress={() => pickReceipt(p.id, false)}
                    />
                  </View>
                  {p.receiptUri || p.receiptId || p.receiptUrl ? (
                    <Badge text="Đã đính kèm hoá đơn" fg={C.green} bg={C.greenSoft} />
                  ) : (
                    <Text style={{ fontSize: 11.5, color: C.muted, fontWeight: '600' }}>
                      Đính kèm ảnh hoá đơn / biên lai để khách hàng đối chiếu minh bạch
                    </Text>
                  )}
                </View>
              </View>
            </>

            {(() => {
              const hasWarrantyData = Boolean(
                String(p.serialNumber || '').trim() ||
                (!p.isWarehouse && (String(p.warrantyDays || '').trim() || String(p.externalWarrantyCode || '').trim())),
              );
              const showWarranty = Boolean(openWarrantyMap[p.id] || hasWarrantyData);
              const setPartField = (patch) => setParts((prev) => prev.map((x) => (x.id === p.id ? { ...x, ...patch } : x)));
              return (
                <View style={{ marginTop: 10, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line }}>
                  <Tap
                    onPress={() => setOpenWarrantyMap((prev) => ({ ...prev, [p.id]: !showWarranty }))}
                    style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <AppIcon name="shield-check" size={14} color={C.primary} strokeWidth={2.2} />
                      <Text style={{ fontSize: 12, fontWeight: '700', color: C.primary }}>
                        {p.isWarehouse ? 'Số sê-ri linh kiện (tuỳ chọn)' : 'Bảo hành hãng & Số sê-ri (tuỳ chọn)'}
                      </Text>
                    </View>
                    <View style={{ transform: [{ rotate: showWarranty ? '-90deg' : '90deg' }] }}>
                      <AppIcon name="chevron-right" size={13} color={C.primary} strokeWidth={2.2} />
                    </View>
                  </Tap>
                  {showWarranty ? (
                    <View style={{ marginTop: 8, gap: 8 }}>
                      <Field
                        label="Số sê-ri / Serial (tuỳ chọn)"
                        placeholder="VD: SN-LG-2026-001 (tối đa 100 ký tự)"
                        value={String(p.serialNumber || '')}
                        maxLength={100}
                        onChangeText={(t) => setPartField({ serialNumber: t })}
                        style={{ marginTop: 0 }}
                      />
                      {!p.isWarehouse ? (
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <Field
                            label="Bảo hành hãng (ngày)"
                            placeholder="VD: 180"
                            keyboardType="numeric"
                            value={String(p.warrantyDays || '')}
                            onChangeText={(t) => setPartField({ warrantyDays: t.replace(/[^0-9]/g, '') })}
                            style={{ flex: 1, marginTop: 0 }}
                          />
                          <Field
                            label="Mã bảo hành hãng"
                            placeholder="VD: BH-DAIKIN-889"
                            maxLength={100}
                            value={String(p.externalWarrantyCode || '')}
                            onChangeText={(t) => setPartField({ externalWarrantyCode: t })}
                            style={{ flex: 1.3, marginTop: 0 }}
                          />
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })()}
          </View>
        );
      })}

      {showAddExtra ? (
        <View style={st.addExtraBox}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <Text style={{ fontWeight: '800', color: C.ink, fontSize: 13 }}>Thêm vật tư phát sinh mới</Text>
            <Tap onPress={() => setShowAddExtra(false)} hitSlop={8}>
              <Text style={{ color: C.muted, fontWeight: '700' }}>Đóng</Text>
            </Tap>
          </View>
          <Field
            label="Tên vật tư phát sinh *"
            placeholder="VD: Dây đồng 2m, Tụ kích, Van xả..."
            value={newPartName}
            onChangeText={setNewPartName}
          />
          <Field
            label="Mức giá cuối cùng (VNĐ / cái) *"
            placeholder="VD: 150.000"
            value={newPartPriceText}
            onChangeText={(t) => setNewPartPriceText(formatNumberInput(t))}
            keyboardType="numeric"
            style={{ marginTop: 8 }}
          />
          <View style={{ marginTop: 10 }}>
            <Text style={[ui.fieldLabel, { marginBottom: 6 }]}>Ảnh hoá đơn / biên lai (tuỳ chọn)</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              {newPartReceiptUri ? (
                <View style={{ position: 'relative' }}>
                  <Tap onPress={() => onPreviewPhoto?.({ uri: newPartReceiptUri, title: `Hoá đơn vật tư · ${newPartName.trim() || 'Vật tư phát sinh'}` })}>
                    <View style={st.thumb}>
                      <Image source={{ uri: newPartReceiptUri }} style={{ width: '100%', height: '100%' }} />
                    </View>
                  </Tap>
                  <Tap
                    onPress={() => setNewPartReceiptUri(null)}
                    hitSlop={6}
                    style={{ position: 'absolute', top: -5, right: -5, width: 18, height: 18, borderRadius: 9, backgroundColor: 'rgba(15,23,42,0.78)', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>✕</Text>
                  </Tap>
                </View>
              ) : (
                <View style={[st.thumb, st.thumbEmpty]}>
                  <AppIcon name="receipt-text" size={22} color={C.muted} />
                </View>
              )}
              <View style={{ flex: 1, gap: 6 }}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Btn
                    title={newPartReceiptUri ? 'Chụp lại' : 'Chụp hoá đơn'}
                    icon="camera"
                    small
                    variant="soft"
                    style={{ flex: 1 }}
                    onPress={() => pickNewPartReceipt(true)}
                  />
                  <Btn
                    title="Tải ảnh lên"
                    icon="image"
                    small
                    variant="outline"
                    style={{ flex: 1 }}
                    onPress={() => pickNewPartReceipt(false)}
                  />
                </View>
                {newPartReceiptUri ? <Badge text="Đã đính kèm hoá đơn" fg={C.green} bg={C.greenSoft} /> : null}
              </View>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <Btn
              title="Huỷ"
              variant="ghost"
              small
              style={{ flex: 1 }}
              onPress={() => {
                setShowAddExtra(false);
                setNewPartName('');
                setNewPartPriceText('');
                setNewPartReceiptUri(null);
              }}
            />
            <Btn
              title="Thêm vào hoá đơn"
              small
              style={{ flex: 1.5 }}
              onPress={() => {
                const clean = newPartName.trim();
                const priceNum = parseNum(newPartPriceText);
                if (!clean) {
                  u.alert('Thiếu tên vật tư', 'Vui lòng nhập tên vật tư phát sinh.', 'alert-triangle');
                  return;
                }
                if (!priceNum || priceNum <= 0) {
                  u.alert('Giá không hợp lệ', 'Vui lòng nhập mức giá cuối cùng lớn hơn 0đ.', 'alert-triangle');
                  return;
                }
                const newPart = {
                  id: `sheet_ext_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  name: clean,
                  minPrice: null,
                  maxPrice: null,
                  qty: 1,
                  alreadyBilledUnitPrice: 0,
                  actualPriceText: formatNumberInput(String(priceNum)),
                  receiptId: null,
                  receiptUri: newPartReceiptUri || null,
                  warrantyDays: '',
                  externalWarrantyCode: '',
                  serialNumber: '',
                  isAddedInline: true,
                };
                setParts((prev) => [...prev, newPart]);
                onChangeSharedExtraParts?.((prev) => [
                  ...(Array.isArray(prev) ? prev : []).filter((x) => normalizeExternalPartName(x.name) !== normalizeExternalPartName(newPart.name)),
                  newPart,
                ]);
                setNewPartName('');
                setNewPartPriceText('');
                setNewPartReceiptUri(null);
                setShowAddExtra(false);
              }}
            />
          </View>
        </View>
      ) : (
        <Tap style={st.addExtraBtn} onPress={() => setShowAddExtra(true)}>
          <AppIcon name="plus" size={14} color={C.primary} strokeWidth={2.5} />
          <Text style={{ color: C.primary, fontWeight: '800', fontSize: 13 }}>Thêm vật tư phát sinh khác</Text>
        </Tap>
      )}

      <Field
        label="Nội dung công việc đã hoàn thành"
        multiline
        value={summary}
        onChangeText={setSummary}
        placeholder="Mô tả công việc đã làm & linh kiện vừa thay thế..."
        style={{ marginTop: 4 }}
      />

      <View style={st.summaryBox}>
        <View style={st.summaryRow}>
          <Text style={st.summaryLabel}>Tổng vật tư mua ngoài thực tế</Text>
          <Text style={st.summaryVal}>{formatVND(actualPartsTotal)}</Text>
        </View>
        <View style={[st.summaryRow, { marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: C.line }]}>
          <Text style={{ fontWeight: '800', color: C.ink, fontSize: 14 }}>Tổng tiền khách nghiệm thu</Text>
          <Text style={[ui.price, { fontSize: 18 }]}>{formatVND(projectedTotal)}</Text>
        </View>
      </View>
    </Sheet>
  );
}

const st = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    padding: 12,
    borderRadius: R.md,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.line,
    borderLeftWidth: 3.5,
    borderLeftColor: C.primary,
    marginBottom: 12,
  },
  noticeText: {
    flex: 1,
    fontSize: 12.5,
    color: C.ink2,
    lineHeight: 18,
    fontWeight: '600',
  },
  reviseBox: {
    padding: 12,
    borderRadius: R.md,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
    borderLeftWidth: 3.5,
    borderLeftColor: C.gold,
    marginBottom: 12,
  },
  reviseTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: C.goldInk,
  },
  reviseReason: {
    fontSize: 12.5,
    color: C.ink2,
    marginTop: 4,
    lineHeight: 18,
  },
  partCard: {
    padding: 12,
    borderRadius: R.md,
    backgroundColor: C.bg,
    borderWidth: 1,
    borderColor: C.line,
    marginBottom: 12,
  },
  partHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  partName: {
    fontSize: 14,
    fontWeight: '800',
    color: C.ink,
  },
  rangeSub: {
    fontSize: 12,
    color: C.goldInk,
    fontWeight: '700',
    marginTop: 2,
  },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: C.line,
  },
  thumbEmpty: {
    backgroundColor: C.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: R.md,
    backgroundColor: C.bg,
    borderWidth: 1,
    borderColor: C.line,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 12.5,
    color: C.muted,
    fontWeight: '600',
  },
  summaryVal: {
    fontSize: 13.5,
    color: C.ink,
    fontWeight: '700',
  },
  addExtraBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: R.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: C.primaryBorder,
    backgroundColor: C.primarySoft,
    marginBottom: 12,
  },
  addExtraBox: {
    padding: 12,
    borderRadius: R.md,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.line,
    marginBottom: 12,
  },
});
