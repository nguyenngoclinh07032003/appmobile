// Mục Vật tư đã sử dụng & Vật tư phát sinh trên màn Chi tiết công việc của Thợ.
// Cho phép ghi nhận xuất kho nội bộ, đồng thời thêm vật tư phát sinh / cấu hình mức giá cuối cùng để gửi Bill cho khách.
import React, { useEffect, useState } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { C, R } from '../../../theme';
import { MATERIALS, formatVND, formatNumberInput } from '../../../constants/data';
import { useApp, bookedValue, tierPartDiscountAmount, lateDiscountAmount, getPendingExternalEstimates } from '../../../context';
import { Badge, Btn, Card, Field, HScroll, Stepper, Tap, AppIcon, ui, AttachmentImage } from '../../../components';
import { pickCamera, pickImage } from '../../../utils/media';
import { formatRangeVND, normalizeExternalPartName, matchReceiptsToQuoteLines } from '../../../utils/externalPartsPricing';
import { toVietnamese } from '../../../utils/viText';
import { tx } from './techStyles';
import { useBusyRunner } from './useBusyRunner';

const parseNum = (text) => parseInt(String(text || '').replace(/[^0-9]/g, ''), 10) || 0;

export function UsedAndExtraMaterialsCard({
  o,
  mine,
  isSupport = false,
  workLocked = false,
  onOpenWarehouseUsage,
  onPreviewPhoto,
  onDraftChange,
  sharedExtraParts,
  onChangeSharedExtraParts,
}) {
  const { a, ui: u } = useApp();
  const { run, isBusy } = useBusyRunner();

  const [localExtraParts, setLocalExtraParts] = useState([]);
  const extraParts = Array.isArray(sharedExtraParts) ? sharedExtraParts : localExtraParts;
  const setExtraParts = onChangeSharedExtraParts || setLocalExtraParts;
  const [showAddExtra, setShowAddExtra] = useState(false);
  const [extraName, setExtraName] = useState('');
  const [extraPriceText, setExtraPriceText] = useState('');
  const [extraQty, setExtraQty] = useState(1);
  const [extraReceiptUri, setExtraReceiptUri] = useState(null);
  const [selectedQuickMat, setSelectedQuickMat] = useState(null);
  // Số lượng vật tư kho hiển thị lạc quan trong lúc chờ server: id -> { qty, base } (base = qty server lúc bấm).
  const [localMatQty, setLocalMatQty] = useState({});

  const isRevision = o?.externalPriceState === 'revision_requested' && o?.quote?.isExternalFinalization;
  const orderCode = o?.code || '';

  // Reset form khi chuyển sang đơn khác
  useEffect(() => {
    if (!onChangeSharedExtraParts) setLocalExtraParts([]);
    setShowAddExtra(false);
    setExtraName('');
    setExtraPriceText('');
    setExtraQty(1);
    setExtraReceiptUri(null);
    setSelectedQuickMat(null);
    setLocalMatQty({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderCode]);

  useEffect(() => {
    onDraftChange?.(Boolean(showAddExtra && (extraName.trim() || extraPriceText.trim() || extraReceiptUri)));
  }, [showAddExtra, extraName, extraPriceText, extraReceiptUri, onDraftChange]);

  const estSource = !o
    ? []
    : isRevision
      ? (() => {
          const finLines = (o.quote?.lines || [])
            // Giữ cả linh kiện mua ngoài và vật tư kho gửi kèm (loại bỏ dịch vụ gốc, mục đã duyệt trước và khoảng giá dự kiến).
            .filter((l) => !l.isOriginal && !l.isPriorApproved && !l.isEstimatedRange);
          const { lineReceipts } = matchReceiptsToQuoteLines(finLines, o.evidence || []);
          return finLines.map((l, idx) => {
            const matched = lineReceipts.get(idx) || null;
            return {
              syncKey: `rev_${l.dbItemId || idx}`,
              matId: l.matId || null,
              dbMaterialId: l.dbMaterialId || null,
              isWarehouse: Boolean(l.isWarehouse || (!l.isCustom && (l.type === 'part' || Boolean(l.matId)))),
              name: l.name,
              minPrice: l.minPrice,
              maxPrice: l.maxPrice,
              qty: Math.max(1, Number(l.qty) || 1),
              origQty: Math.max(1, Number(l.origQty ?? l.qty) || 1),
              alreadyBilledUnitPrice: Number(l.priorDeposit) || 0,
              defaultPrice: l.actualPrice ?? l.price ?? '',
              receiptId: l.receiptId || matched?.dbAttachmentId || null,
              receiptUrl: l.receiptUrl || matched?.uri || null,
              warrantyDays: l.warrantyDays != null ? String(l.warrantyDays) : '',
              externalWarrantyCode: l.externalWarrantyCode || '',
              serialNumber: l.serialNumber || '',
            };
          });
        })()
      : getPendingExternalEstimates(o).map((est, idx) => ({
          syncKey: `est_${est.itemId || idx}`,
          name: est.name,
          minPrice: est.minPrice,
          maxPrice: est.maxPrice,
          qty: Math.max(1, Number(est.qty) || 1),
          origQty: Math.max(1, Number(est.qty) || 1),
          alreadyBilledUnitPrice: Number(est.alreadyBilledUnitPrice) || 0,
          defaultPrice: est.alreadyBilledUnitPrice > 0 ? est.alreadyBilledUnitPrice : '',
          receiptId: null,
          receiptUrl: null,
          warrantyDays: est.warrantyDays != null ? String(est.warrantyDays) : '',
          externalWarrantyCode: est.externalWarrantyCode || '',
          serialNumber: est.serialNumber || '',
        }));
  const estSourceSig = JSON.stringify(estSource);

  // Tự động đồng bộ các vật tư mua ngoài đang báo giá dao động (hoặc cần nhập lại giá) vào danh sách chốt Bill
  useEffect(() => {
    if (!o) return;
    setExtraParts((prev) => {
      const prevBySync = new Map(prev.filter((p) => p.syncKey).map((p) => [p.syncKey, p]));
      const syncedItems = estSource.map((src) => {
        const existing = prevBySync.get(src.syncKey);
        if (existing) {
          return {
            ...existing,
            matId: existing.matId || src.matId || null,
            dbMaterialId: existing.dbMaterialId || src.dbMaterialId || null,
            isWarehouse: Boolean(existing.isWarehouse || src.isWarehouse),
            name: src.name,
            minPrice: src.minPrice,
            maxPrice: src.maxPrice,
            // Thợ chưa tự chỉnh số lượng -> theo số lượng mới nhất từ server.
            qty: existing.qtyTouched ? existing.qty : src.qty,
            origQty: existing.origQty ?? src.origQty,
            alreadyBilledUnitPrice: src.alreadyBilledUnitPrice,
            receiptId: existing.receiptId || src.receiptId,
            receiptUrl: existing.receiptUrl || src.receiptUrl || null,
            warrantyDays: existing.warrantyDays ?? src.warrantyDays ?? '',
            externalWarrantyCode: existing.externalWarrantyCode ?? src.externalWarrantyCode ?? '',
            serialNumber: existing.serialNumber ?? src.serialNumber ?? '',
          };
        }
        return {
          id: src.syncKey,
          syncKey: src.syncKey,
          matId: src.matId || null,
          dbMaterialId: src.dbMaterialId || null,
          isWarehouse: Boolean(src.isWarehouse),
          name: src.name,
          minPrice: src.minPrice,
          maxPrice: src.maxPrice,
          qty: src.qty,
          origQty: src.origQty,
          alreadyBilledUnitPrice: src.alreadyBilledUnitPrice,
          actualPriceText: src.defaultPrice ? formatNumberInput(String(src.defaultPrice)) : '',
          receiptId: src.receiptId,
          receiptUrl: src.receiptUrl || null,
          receiptUri: null,
          warrantyDays: src.warrantyDays || '',
          externalWarrantyCode: src.externalWarrantyCode || '',
          serialNumber: src.serialNumber || '',
          isAddedInline: false,
        };
      });
      const inlineAdded = prev.filter((p) => p.isAddedInline);
      return [...syncedItems, ...inlineAdded];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderCode, isRevision, estSourceSig]);

  // Bỏ số lượng lạc quan khi số lượng trên server đã đổi (server đã xác nhận / đồng bộ lại).
  const matQtySig = (o?.materials || []).map((m) => `${m.id}:${m.qty}`).join('|');
  useEffect(() => {
    setLocalMatQty((prev) => {
      const keys = Object.keys(prev);
      if (!keys.length) return prev;
      const serverQty = new Map((o?.materials || []).map((m) => [String(m.id), Math.max(1, Number(m.qty) || 1)]));
      let changed = false;
      const next = {};
      keys.forEach((k) => {
        if (serverQty.has(k) && serverQty.get(k) === prev[k].base) next[k] = prev[k];
        else changed = true;
      });
      return changed ? next : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matQtySig]);

  if (!o) return null;

  // Khách yêu cầu kiểm tra lại giá VT ngoài: thợ chính nhập lại giá cuối ngay tại card này.
  const isRevisionEditable = Boolean(
    !isSupport && o.quote?.isExternalFinalization && o.quote?.revisionRequested && ['diagnosing', 'quoted'].includes(o.status),
  );
  // Bill đang chờ khách xác nhận: server không nhận Bill mới (409) -> chỉ hiện thông báo chờ khách.
  const billLocked = o.externalPriceState === 'awaiting_customer_approval';
  const canComposeBill = Boolean(!isSupport && mine && o.kind !== 'warranty' && o.kind !== 'followup' && (o.status === 'repairing' || isRevisionEditable) && !billLocked);
  // Ghi nhận / chỉnh vật tư kho: thợ chính khi đang sửa; thợ phụ khi không bị khoá chờ thợ chính.
  const canEditWarehouse = Boolean(
    mine && !workLocked && (isSupport ? ['diagnosing', 'quoted', 'repairing', 'out_of_warranty'].includes(o.status) : o.status === 'repairing'),
  );
  const editable = canEditWarehouse || canComposeBill;
  const warehouseMats = o.materials || [];
  const finalizedApproved = o.finalizedExternalParts || [];
  const pendingEstNames = new Set(getPendingExternalEstimates(o).map((e) => normalizeExternalPartName(e.name)));
  const matNameSet = new Set(warehouseMats.map((m) => normalizeExternalPartName(m.name)));
  const visibleFinalized = isSupport ? [] : finalizedApproved.filter((f) => !matNameSet.has(normalizeExternalPartName(f.name)));

  const busyKey = `used-extra-bill:${o.code}`;
  const busySendBill = isBusy(busyKey);

  const isAlreadyBilledOrListed = (mat) => {
    const norm = normalizeExternalPartName(mat?.name);
    const inQuotedLines = (o.quote?.lines || []).some(
      (l) =>
        (o.quote?.approved || l.isPriorApproved) &&
        !l.isOriginal &&
        !l.isEstimatedRange &&
        ((mat?.matId && l.matId === mat.matId) || normalizeExternalPartName(l.name) === norm),
    );
    const inExtraDraft = extraParts.some((p) => normalizeExternalPartName(p.name) === norm);
    const inFinalized = finalizedApproved.some((f) => normalizeExternalPartName(f.name) === norm);
    return inQuotedLines || inExtraDraft || inFinalized;
  };

  const failed = (res) => res === false || (res && typeof res === 'object' && res.ok === false);
  const matBusyKey = (m) => `mat:${o.code}:${m.id}`;
  const changeMatQty = (m, baseQty, q) => {
    const key = matBusyKey(m);
    if (isBusy(key)) return;
    setLocalMatQty((prev) => ({ ...prev, [String(m.id)]: { qty: q, base: baseQty } }));
    run(key, () => a.setMaterialQty(o.code, m.id, q)).then((res) => {
      if (failed(res)) {
        setLocalMatQty((prev) => {
          const next = { ...prev };
          delete next[String(m.id)];
          return next;
        });
      }
    });
  };
  const removeMat = (m) => {
    const key = matBusyKey(m);
    if (isBusy(key)) return;
    run(key, () => a.removeMaterial(o.code, m.id));
  };

  const handleMoveWarehouseToExtra = (mat) => {
    const unitPrice = Number(mat.price) || 0;
    const qty = Math.max(1, Number(mat.qty) || 1);
    const norm = normalizeExternalPartName(mat.name);
    if (extraParts.some((p) => normalizeExternalPartName(p.name) === norm)) {
      u.toast(`"${mat.name}" đã có trong danh sách hoá đơn`, 'info');
      return;
    }
    setExtraParts((prev) => {
      if (prev.some((p) => normalizeExternalPartName(p.name) === norm)) return prev;
      return [
        ...prev,
        {
          id: `wh_extra_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          matId: mat.matId || null,
          dbMaterialId: mat.dbMaterialId || null,
          isWarehouse: !mat.isCustom,
          name: mat.name,
          minPrice: null,
          maxPrice: null,
          qty,
          alreadyBilledUnitPrice: 0,
          actualPriceText: unitPrice > 0 ? formatNumberInput(String(unitPrice)) : '',
          receiptId: null,
          receiptUri: null,
          isAddedInline: true,
        },
      ];
    });
    u.toast(`Đã thêm "${mat.name}" vào mục tính hoá đơn`, 'check-circle-2');
  };

  const handleAddInlineExtra = () => {
    const clean = extraName.trim();
    const priceNum = parseNum(extraPriceText);
    if (!clean) {
      u.alert('Thiếu tên vật tư', 'Vui lòng nhập tên vật tư phát sinh.', 'alert-triangle');
      return;
    }
    if (!priceNum || priceNum <= 0) {
      u.alert('Mức giá chưa hợp lệ', 'Vui lòng nhập mức giá cuối cùng lớn hơn 0đ.', 'alert-triangle');
      return;
    }
    const normClean = normalizeExternalPartName(clean);
    const addQty = Math.max(1, Number(extraQty) || 1);
    const isQuickMatch = Boolean(
      selectedQuickMat && normalizeExternalPartName(selectedQuickMat.name) === normClean,
    );
    const existing = extraParts.find((p) => normalizeExternalPartName(p.name) === normClean);
    if (existing) {
      setExtraParts((prev) =>
        prev.map((p) => (
          normalizeExternalPartName(p.name) === normClean
            ? {
                ...p,
                qty: (Number(p.qty) || 1) + addQty,
                qtyTouched: true,
                actualPriceText: formatNumberInput(String(priceNum)),
                receiptUri: extraReceiptUri || p.receiptUri || null,
                ...(isQuickMatch
                  ? {
                      matId: p.matId || selectedQuickMat.matId || null,
                      dbMaterialId: p.dbMaterialId || selectedQuickMat.dbMaterialId || null,
                      isWarehouse: Boolean(p.isWarehouse || selectedQuickMat.isWarehouse),
                    }
                  : {}),
              }
            : p
        )),
      );
      setExtraName('');
      setExtraPriceText('');
      setExtraQty(1);
      setExtraReceiptUri(null);
      setSelectedQuickMat(null);
      setShowAddExtra(false);
      u.toast(`Đã cập nhật "${clean}" trong hoá đơn`, 'check-circle-2');
      return;
    }
    setExtraParts((prev) => [
      ...prev,
      {
        id: `inline_ext_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        matId: isQuickMatch ? selectedQuickMat.matId : null,
        dbMaterialId: isQuickMatch ? selectedQuickMat.dbMaterialId : null,
        isWarehouse: Boolean(isQuickMatch && selectedQuickMat.isWarehouse),
        name: clean,
        minPrice: null,
        maxPrice: null,
        qty: addQty,
        alreadyBilledUnitPrice: 0,
        actualPriceText: formatNumberInput(String(priceNum)),
        receiptId: null,
        receiptUri: extraReceiptUri || null,
        isAddedInline: true,
      },
    ]);
    setExtraName('');
    setExtraPriceText('');
    setExtraQty(1);
    setExtraReceiptUri(null);
    setSelectedQuickMat(null);
    setShowAddExtra(false);
    u.toast(`Đã thêm "${clean}" (${formatVND(priceNum)}) vào hoá đơn`, 'check-circle-2');
  };

  const pickReceiptImage = async (useCamera, onPicked) => {
    try {
      let uri = useCamera ? await pickCamera() : await pickImage();
      if (uri === null && useCamera) uri = await pickImage();
      if (!uri) {
        if (uri === null) {
          u.alert('Chưa chọn được ảnh', 'Vui lòng cấp quyền máy ảnh/thư viện để chọn ảnh.', 'camera');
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
      setExtraParts((prev) => prev.map((p) => (p.id === partId ? { ...p, receiptUri: uri } : p)));
    });

  const pickInlineReceipt = (useCamera) =>
    pickReceiptImage(useCamera, (uri) => {
      setExtraReceiptUri(uri);
    });

  const extraPartNames = new Set(extraParts.map((p) => normalizeExternalPartName(p.name)));
  const fixedApprovedExtras = (o.quote?.lines || [])
    .filter(
      (l) =>
        (o.quote?.approved || l.isPriorApproved) &&
        !l.isOriginal &&
        !l.isEstimatedRange &&
        (!l.isFinalizedExternal || !extraPartNames.has(normalizeExternalPartName(l.name))),
    )
    .reduce((sum, l) => sum + (Number(l.isFinalizedExternal ? (l.actualPrice ?? l.price) : l.price) || 0) * Math.max(1, Number(l.qty) || 1), 0);
  const billedExternalDeposits = extraParts.reduce(
    (sum, p) => sum + (Number(p.alreadyBilledUnitPrice) || 0) * Math.max(1, Number(p.origQty ?? p.qty) || 1),
    0,
  );
  const baseGross = o.quote?.approvedTotal != null
    ? (Number(o.quote.approvedTotal) || 0)
    : (bookedValue(o) + (Number(o.quote?.initialServiceDelta) || 0) + fixedApprovedExtras + billedExternalDeposits);
  const rawBaseBeforeExtra =
    baseGross -
    tierPartDiscountAmount(o) -
    (Number(o.voucherDiscount) || 0) -
    lateDiscountAmount(o);
  const baseBeforeExtra = !isRevision && o?.bill && (o.bill.quotationTotal != null || o.bill.supplementalTotal > 0)
    ? (rawBaseBeforeExtra < 0 ? rawBaseBeforeExtra : Math.min(Number(o.bill.amountDue) || 0, rawBaseBeforeExtra))
    : rawBaseBeforeExtra;

  const extraDisplayTotal = extraParts.reduce(
    (sum, p) => sum + parseNum(p.actualPriceText) * Math.max(1, Number(p.qty) || 1),
    0,
  );
  const extraAddedDelta = extraParts.reduce(
    (sum, p) => {
      const qty = Math.max(1, Number(p.qty) || 1);
      const origQty = Math.max(1, Number(p.origQty ?? qty) || 1);
      return sum + Math.max(0, parseNum(p.actualPriceText) * qty - (Number(p.alreadyBilledUnitPrice) || 0) * origQty);
    },
    0,
  );
  const projectedBillTotal = Math.max(0, baseBeforeExtra + extraAddedDelta);

  const sendBillToCustomer = () => run(busyKey, async () => {
    if (!extraParts.length) {
      u.alert('Chưa có vật tư phát sinh', 'Thêm ít nhất 1 vật tư phát sinh và nhập mức giá cuối để gửi hoá đơn.', 'ℹ️');
      return false;
    }
    const payloadParts = extraParts.map((p) => {
      const qty = Math.max(1, Number(p.qty) || 1);
      return {
        name: p.name,
        matId: p.matId || null,
        dbMaterialId: p.dbMaterialId || null,
        isWarehouse: Boolean(p.isWarehouse),
        minPrice: p.minPrice,
        maxPrice: p.maxPrice,
        qty,
        origQty: Math.max(1, Number(p.origQty ?? qty) || 1),
        alreadyBilledUnitPrice: Number(p.alreadyBilledUnitPrice) || 0,
        actualPrice: parseNum(p.actualPriceText),
        receiptUri: p.receiptUri,
        receiptId: p.receiptId,
        receiptUrl: p.receiptUrl || null,
        serialNumber: String(p.serialNumber || '').trim() || null,
        warrantyDays: !p.isWarehouse && String(p.warrantyDays || '').trim() !== '' ? Number(p.warrantyDays) : null,
        externalWarrantyCode: !p.isWarehouse ? (String(p.externalWarrantyCode || '').trim() || null) : null,
      };
    });
    const ok = await Promise.resolve(
      a.submitExternalPartsActualPrice(o.code, {
        parts: payloadParts,
        summary: `Chốt ${payloadParts.length} vật tư phát sinh (tổng ${formatVND(extraDisplayTotal)})`,
      }),
    );
    if (ok) {
      setExtraParts((prev) => prev.filter((p) => !p.isAddedInline));
      setShowAddExtra(false);
    }
    return ok;
  });

  const canSendBillNow = canComposeBill && extraParts.length > 0;
  const awaitingApproval = !isSupport && mine && billLocked;

  return (
    <Card style={{ marginTop: 12 }}>
      <View style={st.headerRow}>
        <Text style={[tx.h, { marginBottom: 0 }]}>{isSupport ? '🔩 Vật tư sử dụng' : '🔩 Vật tư đã sử dụng & Phát sinh'}</Text>
        {canComposeBill && extraParts.length > 0 ? (
          <Badge text={`${extraParts.length} mục chờ gửi hoá đơn`} fg={C.orange} bg={C.orangeSoft} />
        ) : null}
      </View>
      <Text style={[ui.meta, { marginTop: 4, marginBottom: 8, lineHeight: 17 }]}>
        {isSupport
          ? 'Ghi nhận vật tư kho sử dụng cho phần việc hỗ trợ. Thợ chính sẽ tổng hợp báo giá & hoá đơn cuối cùng.'
          : 'Ghi nhận vật tư sử dụng trong lúc sửa, đồng thời thêm vật tư phát sinh và cấu hình mức giá cuối cùng để gửi hoá đơn cho khách thanh toán.'}
      </Text>

      {/* 1. Vật tư đã ghi nhận (kho nội bộ / báo giá đã duyệt) */}
      {warehouseMats.length === 0 ? (
        <Text style={ui.meta}>Chưa ghi nhận vật tư kho.</Text>
      ) : (
        warehouseMats.map((m) => {
          const isUsage = Boolean(m.dbUsageId);
          const unitP = Number(m.price) || 0;
          const serverQty = Math.max(1, Number(m.qty) || 1);
          const local = localMatQty[String(m.id)];
          const qty = local && local.base === serverQty ? local.qty : serverQty;
          const matBusy = isBusy(matBusyKey(m));
          const canAddToBill = canComposeBill && isUsage && !isAlreadyBilledOrListed(m);

          return (
            <View key={m.id} style={st.matRow}>
              <View style={st.matTop}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <Text style={{ color: C.ink, fontWeight: '700' }} numberOfLines={1}>{m.name}</Text>
                    {!isUsage ? (
                      <Badge text="Đã tính trong báo giá" fg={C.green} bg={C.greenSoft} />
                    ) : isAlreadyBilledOrListed(m) ? (
                      <Badge text="Đã đưa vào hoá đơn" fg={C.primary} bg={C.primarySoft} />
                    ) : null}
                  </View>
                  {!isSupport && unitP > 0 ? (
                    <Text style={[ui.meta, { marginTop: 2 }]}>
                      {isUsage
                        ? `Đơn giá niêm yết: ${formatVND(unitP)} / ${m.unit || 'cái'}`
                        : `${formatVND(unitP)} x${qty} ${m.unit || 'cái'} = ${formatVND(unitP * qty)}`}
                    </Text>
                  ) : null}
                </View>

                {canEditWarehouse && isUsage ? (
                  <View
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 6, opacity: matBusy ? 0.5 : 1 }}
                    pointerEvents={matBusy ? 'none' : 'auto'}
                  >
                    <Stepper value={qty} onChange={(q) => changeMatQty(m, serverQty, q)} />
                    <Tap onPress={() => removeMat(m)} disabled={matBusy} hitSlop={6}>
                      <Text style={{ color: C.faint, marginLeft: 4, fontWeight: '700' }}>✕</Text>
                    </Tap>
                  </View>
                ) : (
                  <Text style={{ color: C.ink2, fontWeight: '700' }}>{qty} {m.unit || 'cái'}</Text>
                )}
              </View>

              {canAddToBill ? (
                <View style={{ marginTop: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={{ fontSize: 11.5, color: C.muted, flex: 1, paddingRight: 8 }}>
                    Xuất kho nội bộ · Chưa tính vào hoá đơn khách
                  </Text>
                  <Tap onPress={() => handleMoveWarehouseToExtra(m)} style={st.moveToBillBtn}>
                    <Text style={st.moveToBillText}>+ Tính giá vào hoá đơn</Text>
                  </Tap>
                </View>
              ) : null}
            </View>
          );
        })
      )}

      {/* Vật tư phát sinh đã chốt hoá đơn & được khách duyệt trước đó */}
      {visibleFinalized.length > 0 ? (() => {
        const finReceiptMatch = matchReceiptsToQuoteLines(
          visibleFinalized.map((f) => ({ ...f, isFinalizedExternal: true })),
          o.evidence || [],
        );
        return (
          <View style={st.sectionBox}>
            <Text style={st.sectionTitleGreen}>✅ Vật tư phát sinh đã chốt hoá đơn ({visibleFinalized.length})</Text>
            {visibleFinalized.map((f, idx) => {
              const rEv = finReceiptMatch.lineReceipts.get(idx) || null;
              const imgUri = f.receiptUrl || rEv?.uri || null;
              return (
                <View key={`fin_${f.itemId || idx}`} style={{ paddingVertical: 3 }}>
                  <View style={st.finRow}>
                    <Text style={{ flex: 1, color: C.ink, fontWeight: '600' }} numberOfLines={2}>
                      {f.name} x{f.qty}
                    </Text>
                    <Text style={{ color: C.green, fontWeight: '800' }}>{formatVND(f.actualPrice * f.qty)}</Text>
                  </View>
                  {imgUri ? (
                    <Tap
                      style={{ marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' }}
                      onPress={() =>
                        onPreviewPhoto?.({
                          uri: imgUri,
                          attachmentId: f.receiptId ?? rEv?.dbAttachmentId ?? null,
                          title: `Hoá đơn vật tư · ${f.name}`,
                        })
                      }
                    >
                      <AttachmentImage
                        uri={imgUri}
                        attachmentId={f.receiptId ?? rEv?.dbAttachmentId ?? null}
                        style={st.receiptThumb}
                        compact
                      />
                      <Text style={[ui.meta, { fontSize: 11, color: C.primary, fontWeight: '700' }]}>Xem hoá đơn đính kèm</Text>
                    </Tap>
                  ) : null}
                </View>
              );
            })}
          </View>
        );
      })() : null}

      {/* 2. Danh sách vật tư phát sinh đang cấu hình giá cuối để gửi hoá đơn */}
      {canComposeBill && extraParts.length > 0 ? (
        <View style={st.extraWrap}>
          <Text style={st.sectionTitleOrange}>
            🧾 Vật tư phát sinh & Giá cuối gửi hoá đơn ({extraParts.length})
          </Text>
          {extraParts.map((p, idx) => {
            const actualNum = parseNum(p.actualPriceText);
            const qty = Math.max(1, Number(p.qty) || 1);
            const hasRange = p.minPrice != null && p.maxPrice != null && p.maxPrice > 0;
            const inRange = hasRange && actualNum >= p.minPrice && actualNum <= p.maxPrice;
            const existingImg = p.receiptUrl || (p.receiptId
              ? (o.evidence || []).find((e) => String(e.dbAttachmentId) === String(p.receiptId))?.uri
              : null);
            const previewUri = p.receiptUri || existingImg;
            const canRemoveExtra = Boolean(
              p.isAddedInline ||
              (!p.alreadyBilledUnitPrice && !(p.maxPrice > 0) && !pendingEstNames.has(normalizeExternalPartName(p.name))),
            );

            return (
              <View key={p.id} style={st.extraCard}>
                <View style={st.extraCardHead}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Text style={{ color: C.ink, fontWeight: '800', fontSize: 13.5 }} numberOfLines={2}>
                        {idx + 1}. {p.name}
                      </Text>
                      <Badge
                        text={hasRange ? 'Giá dao động' : 'Phát sinh mới'}
                        fg={hasRange ? C.orange : C.primary}
                        bg={hasRange ? C.orangeSoft : C.primarySoft}
                      />
                    </View>
                    {hasRange ? (
                      <Text style={{ fontSize: 11.5, color: C.orange, fontWeight: '700', marginTop: 2 }}>
                        Dự kiến ban đầu: {formatRangeVND(p.minPrice, p.maxPrice)} / cái
                      </Text>
                    ) : null}
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Stepper
                      value={qty}
                      onChange={(q) => setExtraParts((prev) => prev.map((x) => (x.id === p.id ? { ...x, qty: q, qtyTouched: true } : x)))}
                    />
                    {canRemoveExtra ? (
                      <Tap
                        onPress={() => setExtraParts((prev) => prev.filter((x) => x.id !== p.id))}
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
                  placeholder={hasRange ? `VD: ${formatNumberInput(String(p.minPrice))}` : 'Nhập giá chốt (VD: 150.000)'}
                  value={p.actualPriceText}
                  onChangeText={(t) =>
                    setExtraParts((prev) =>
                      prev.map((x) => (x.id === p.id ? { ...x, actualPriceText: formatNumberInput(t) } : x)),
                    )
                  }
                  keyboardType="numeric"
                  style={{ marginTop: 6 }}
                />

                {(p.serialNumber || (!p.isWarehouse && (p.warrantyDays || p.externalWarrantyCode))) ? (
                  <Text style={[ui.meta, { marginTop: 4, color: C.primary, fontWeight: '600' }]}>
                    {[
                      p.serialNumber ? `Sê-ri: ${p.serialNumber}` : null,
                      !p.isWarehouse && p.warrantyDays ? `BH hãng: ${p.warrantyDays} ngày` : null,
                      !p.isWarehouse && p.externalWarrantyCode ? `Mã BH: ${p.externalWarrantyCode}` : null,
                    ].filter(Boolean).join(' · ')}
                  </Text>
                ) : null}

                {actualNum > 0 ? (
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: hasRange ? (inRange ? C.green : C.orange) : C.ink2, flex: 1 }}>
                      {hasRange
                        ? (inRange ? '✓ Nằm trong khoảng dự kiến' : '⚠ Ngoài khoảng dự kiến')
                        : '✓ Giá chốt gửi khách'}
                    </Text>
                    <Text style={{ fontSize: 13, fontWeight: '800', color: C.ink }}>
                      = {formatVND(actualNum * qty)}
                    </Text>
                  </View>
                ) : null}

                {/* Ảnh hoá đơn / biên lai đính kèm cho vật tư phát sinh */}
                <View style={{ marginTop: 8 }}>
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: C.ink2, marginBottom: 4 }}>
                    Ảnh hoá đơn / biên lai (tuỳ chọn)
                  </Text>
                  <View style={[st.receiptRow, { marginTop: 0 }]}>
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
                          <AttachmentImage
                            uri={previewUri}
                            attachmentId={p.receiptId ?? null}
                            style={st.receiptThumb}
                            compact
                          />
                        </Tap>
                        {p.receiptUri ? (
                          <Tap
                            onPress={() => setExtraParts((prev) => prev.map((x) => (x.id === p.id ? { ...x, receiptUri: null } : x)))}
                            hitSlop={6}
                            style={st.receiptClearBtn}
                          >
                            <Text style={{ color: '#fff', fontSize: 9, fontWeight: '800' }}>✕</Text>
                          </Tap>
                        ) : null}
                      </View>
                    ) : null}
                    <Tap onPress={() => pickReceipt(p.id, true)} style={st.receiptChip}>
                      <AppIcon name="camera" size={13} color={C.primary} strokeWidth={2.2} />
                      <Text style={st.receiptChipText}>{previewUri ? 'Chụp lại' : 'Chụp hoá đơn'}</Text>
                    </Tap>
                    <Tap onPress={() => pickReceipt(p.id, false)} style={st.receiptChip}>
                      <AppIcon name="image" size={13} color={C.ink2} strokeWidth={2.2} />
                      <Text style={[st.receiptChipText, { color: C.ink2 }]}>Tải ảnh lên</Text>
                    </Tap>
                    {p.receiptUri || p.receiptId || p.receiptUrl ? (
                      <Badge text="Có hoá đơn" fg={C.green} bg={C.greenSoft} />
                    ) : null}
                  </View>
                </View>
              </View>
            );
          })}

          {/* Tổng hợp Bill xem trước & nút gửi ngay */}
          <View style={st.billBox}>
            <View style={st.billRow}>
              <Text style={st.billLabel}>Dịch vụ & hạng mục đã chốt</Text>
              <Text style={st.billVal}>{formatVND(Math.max(0, baseBeforeExtra))}</Text>
            </View>
            {baseBeforeExtra < 0 ? (
              <View style={[st.billRow, { marginTop: 4 }]}>
                <Text style={[st.billLabel, { color: C.green }]}>Ưu đãi / voucher còn dư</Text>
                <Text style={[st.billVal, { color: C.green }]}>-{formatVND(Math.abs(baseBeforeExtra))}</Text>
              </View>
            ) : null}
            <View style={[st.billRow, { marginTop: 4 }]}>
              <View style={{ flex: 1 }}>
                <Text style={[st.billLabel, { flex: 0 }]}>Vật tư phát sinh chốt thêm ({extraParts.length})</Text>
                {billedExternalDeposits > 0 ? (
                  <Text style={{ fontSize: 11, color: C.muted, marginTop: 1 }}>(đã trừ phần tạm tính trước đó)</Text>
                ) : null}
              </View>
              <Text style={[st.billVal, { color: C.orange }]}>+{formatVND(extraAddedDelta)}</Text>
            </View>
            <View style={[st.billRow, st.billTotalDivider]}>
              <Text style={{ fontWeight: '800', color: C.ink, fontSize: 14 }}>Tổng hoá đơn gửi khách</Text>
              <Text style={[ui.price, { fontSize: 18 }]}>{formatVND(projectedBillTotal)}</Text>
            </View>
            <Btn
              title={busySendBill ? 'Đang gửi hoá đơn cho khách…' : 'Chốt giá cuối & Gửi hoá đơn cho khách'}
              icon="receipt-text"
              small
              disabled={!canSendBillNow || busySendBill}
              style={{ marginTop: 10 }}
              onPress={sendBillToCustomer}
            />
          </View>
        </View>
      ) : null}

      {/* Form thêm mới vật tư phát sinh */}
      {canComposeBill && showAddExtra ? (
        <View style={st.addForm}>
          <View style={st.addFormHead}>
            <Text style={{ fontWeight: '800', color: C.ink, fontSize: 13.5 }}>➕ Thêm vật tư phát sinh tính hoá đơn</Text>
            <Tap onPress={() => setShowAddExtra(false)} hitSlop={8}>
              <Text style={{ color: C.muted, fontWeight: '700' }}>Đóng</Text>
            </Tap>
          </View>

          <Text style={[ui.meta, { marginBottom: 6 }]}>Chọn nhanh từ danh mục hoặc tự nhập tên vật tư:</Text>
          <HScroll contentContainerStyle={{ gap: 6, paddingBottom: 8 }}>
            {MATERIALS.slice(0, 10).map((m) => (
              <Tap
                key={`q_${m.id}`}
                onPress={() => {
                  setExtraName(m.name);
                  setSelectedQuickMat({
                    name: m.name,
                    matId: m.id || null,
                    dbMaterialId: m.dbMaterialId || m.dbId || null,
                    isWarehouse: Boolean(m.id || m.dbMaterialId || m.dbId),
                  });
                  if (Number(m.price) > 0) setExtraPriceText(formatNumberInput(String(m.price)));
                  else setExtraPriceText('');
                }}
                style={st.quickChip}
              >
                <Text style={st.quickChipText}>
                  {m.name}{Number(m.price) > 0 ? ` (${formatVND(m.price)})` : ''}
                </Text>
              </Tap>
            ))}
          </HScroll>

          <Field
            label="Tên vật tư phát sinh *"
            placeholder="VD: Dây đồng 2m, Tụ kích lốc máy, Van xả..."
            value={extraName}
            onChangeText={(t) => {
              setExtraName(t);
              if (selectedQuickMat && normalizeExternalPartName(t) !== normalizeExternalPartName(selectedQuickMat.name)) {
                setSelectedQuickMat(null);
              }
            }}
          />

          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginTop: 8 }}>
            <Field
              label="Mức giá cuối cùng (VNĐ) *"
              placeholder="VD: 150.000"
              value={extraPriceText}
              onChangeText={(t) => setExtraPriceText(formatNumberInput(t))}
              keyboardType="numeric"
              style={{ flex: 1, marginTop: 0 }}
            />
            <View style={{ paddingBottom: 6 }}>
              <Text style={[ui.fieldLabel, { marginBottom: 4 }]}>Số lượng</Text>
              <Stepper value={extraQty} onChange={setExtraQty} />
            </View>
          </View>

          <View style={{ marginTop: 10 }}>
            <Text style={[ui.fieldLabel, { marginBottom: 6 }]}>Ảnh hoá đơn / biên lai (tuỳ chọn)</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {extraReceiptUri ? (
                <View style={{ position: 'relative' }}>
                  <Tap onPress={() => onPreviewPhoto?.({ uri: extraReceiptUri, title: `Hoá đơn vật tư · ${extraName.trim() || 'Vật tư phát sinh'}` })}>
                    <Image source={{ uri: extraReceiptUri }} style={[st.receiptThumb, { width: 44, height: 44 }]} />
                  </Tap>
                  <Tap
                    onPress={() => setExtraReceiptUri(null)}
                    hitSlop={6}
                    style={st.receiptClearBtn}
                  >
                    <Text style={{ color: '#fff', fontSize: 9, fontWeight: '800' }}>✕</Text>
                  </Tap>
                </View>
              ) : (
                <View style={[st.receiptThumb, { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card }]}>
                  <AppIcon name="receipt-text" size={18} color={C.muted} />
                </View>
              )}
              <Tap onPress={() => pickInlineReceipt(true)} style={st.receiptChip}>
                <AppIcon name="camera" size={13} color={C.primary} strokeWidth={2.2} />
                <Text style={st.receiptChipText}>{extraReceiptUri ? 'Chụp lại' : 'Chụp hoá đơn'}</Text>
              </Tap>
              <Tap onPress={() => pickInlineReceipt(false)} style={st.receiptChip}>
                <AppIcon name="image" size={13} color={C.ink2} strokeWidth={2.2} />
                <Text style={[st.receiptChipText, { color: C.ink2 }]}>Tải ảnh lên</Text>
              </Tap>
              {extraReceiptUri ? (
                <Badge text="Đã đính kèm hoá đơn" fg={C.green} bg={C.greenSoft} />
              ) : null}
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Btn
              title="Huỷ"
              variant="ghost"
              small
              style={{ flex: 1 }}
              onPress={() => {
                setShowAddExtra(false);
                setExtraName('');
                setExtraPriceText('');
                setExtraQty(1);
                setExtraReceiptUri(null);
                setSelectedQuickMat(null);
              }}
            />
            <Btn title="Thêm vào danh sách hoá đơn" small style={{ flex: 1.7 }} onPress={handleAddInlineExtra} />
          </View>
        </View>
      ) : null}

      {/* Thanh nút thêm vật tư kho & vật tư phát sinh */}
      {editable ? (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          {canEditWarehouse ? (
            <Tap style={[tx.addLine, { flex: 1, marginTop: 0, flexDirection: 'row', gap: 4 }]} onPress={onOpenWarehouseUsage}>
              <AppIcon name="plus" size={14} color={C.primary} strokeWidth={2.5} />
              <Text style={{ color: C.primary, fontWeight: '700', fontSize: 12.5 }}>Ghi nhận VT kho</Text>
            </Tap>
          ) : null}
          {canComposeBill ? (
            <Tap
              style={[
                tx.addLine,
                { flex: 1.15, marginTop: 0, flexDirection: 'row', gap: 4, borderColor: showAddExtra ? C.primary : C.line, backgroundColor: showAddExtra ? C.primarySoft : C.surface },
              ]}
              onPress={() => setShowAddExtra((v) => !v)}
            >
              <AppIcon name="plus" size={14} color={showAddExtra ? C.primary : C.ink2} strokeWidth={2.5} />
              <Text style={{ color: showAddExtra ? C.primary : C.ink2, fontWeight: '700', fontSize: 12.5 }}>Thêm VT phát sinh</Text>
            </Tap>
          ) : null}
        </View>
      ) : null}

      {awaitingApproval ? (
        <View style={[tx.note, { backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderLeftWidth: 3.5, borderLeftColor: C.primary, marginTop: 10 }]}>
          <Text style={{ color: C.ink2, fontSize: 12, fontWeight: '700', lineHeight: 17 }}>
            Đã gửi hoá đơn vật tư phát sinh. Đang chờ khách hàng xác nhận nghiệm thu trên ứng dụng Khách hàng.
          </Text>
        </View>
      ) : null}
    </Card>
  );
}

const st = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  matRow: {
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.line,
  },
  matTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  moveToBillBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: R.pill,
    backgroundColor: C.goldSoft,
    borderWidth: 1,
    borderColor: C.goldBorder,
  },
  moveToBillText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: C.goldInk,
  },
  sectionBox: {
    marginTop: 12,
    padding: 10,
    borderRadius: R.md,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.line,
    borderLeftWidth: 3.5,
    borderLeftColor: C.green,
  },
  sectionTitleGreen: {
    fontSize: 12.5,
    fontWeight: '800',
    color: C.greenInk,
    marginBottom: 4,
  },
  finRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 3,
    gap: 8,
  },
  extraWrap: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: C.line,
  },
  sectionTitleOrange: {
    fontSize: 13,
    fontWeight: '800',
    color: C.goldInk,
    marginBottom: 8,
  },
  extraCard: {
    padding: 10,
    borderRadius: R.md,
    backgroundColor: C.bg,
    borderWidth: 1,
    borderColor: C.line,
    marginBottom: 10,
  },
  extraCardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  receiptRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  receiptThumb: {
    width: 34,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.line,
  },
  receiptClearBtn: {
    position: 'absolute',
    top: -5,
    right: -5,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: 'rgba(15,23,42,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  receiptChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: R.sm,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
  },
  receiptChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: C.primary,
  },
  billBox: {
    padding: 12,
    borderRadius: R.md,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.line,
    borderLeftWidth: 3.5,
    borderLeftColor: C.gold,
  },
  billRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  billLabel: {
    fontSize: 12.5,
    color: C.ink2,
    fontWeight: '600',
    flex: 1,
  },
  billVal: {
    fontSize: 13,
    color: C.ink,
    fontWeight: '700',
  },
  billTotalDivider: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: C.line,
  },
  addForm: {
    marginTop: 12,
    padding: 12,
    borderRadius: R.md,
    backgroundColor: C.bg,
    borderWidth: 1,
    borderColor: C.line,
  },
  addFormHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  quickChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: R.pill,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
  },
  quickChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: C.ink2,
  },
});
