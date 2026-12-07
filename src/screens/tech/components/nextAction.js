// Hành động chính tiếp theo của một việc — MỘT nguồn logic duy nhất cho thẻ việc, khối "Việc tiếp theo"
// và thanh hành động ở màn chi tiết.
import { useCallback } from 'react';
import { Platform } from 'react-native';
import { useApp, isQRPayment, isPaid, getPendingExternalEstimates, isSupportAssignment, isSupportWaitingForLead } from '../../../context';
import { distanceKm, getLocationDetailed, describeLocationFailure } from '../../../utils/geo';
import { useBusyRunner } from './useBusyRunner';

// Báo giá trước khi xuất phát đã gửi nhưng khách chưa duyệt (và chưa yêu cầu báo giá lại / từ chối) -> chưa được đi.
export const isAwaitingPreQuote = (o) => Boolean(
  o &&
  o.status === 'confirmed' &&
  o.quote &&
  !o.quote.approved &&
  !o.quote.revisionRequested &&
  !o.quote.rejectReason &&
  o.quote.status !== 'REJECTED' &&
  o.quote.status !== 'REVISION_REQUESTED',
);

const destLocOf = (o) => {
  const lat = o?.address?.lat != null ? Number(o.address.lat) : null;
  const lng = o?.address?.lng != null ? Number(o.address.lng) : null;
  if (lat == null || lng == null) return null;
  return {
    lat,
    lng,
    accuracy: 15,
    label: 'Xác nhận đến nơi theo địa chỉ khách (trình duyệt)',
    at: Date.now(),
  };
};

// Chuẩn hoá thông điệp lỗi lấy GPS sang chuỗi thuần (describeLocationFailure trả về object { title, message, openSettings }).
export function formatArrivalGpsFailure(reason, platformOS = Platform.OS) {
  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const described = describeLocationFailure(reason, { platformOS, userAgent });
  const rawTitle = typeof described === 'object' && described ? described.title : 'Không lấy được vị trí GPS';
  const rawMessage = typeof described === 'string'
    ? described
    : (typeof described?.message === 'string' ? described.message : 'GPS đang tắt, mất quyền vị trí hoặc hết thời gian chờ.');
  const cleanMessage = rawMessage
    .replace(/để vào ca/gi, 'để xác nhận đến nơi')
    .replace(/["«“]Vào ca["»”]/g, '«Đã đến nhà khách»');
  return {
    title: String(rawTitle || 'Không lấy được vị trí GPS'),
    message: cleanMessage,
    openSettings: Boolean(described?.openSettings),
  };
}

// Lấy GPS thật rồi check-in. Khi thiết bị không lấy được GPS (tắt GPS, mất quyền, hết giờ), gọi onGpsFailure để mở nút "Báo khách đã đến nơi".
export async function checkInWithGps(o, a, u, { onGpsFailure } = {}) {
  let loc = null;
  let reason = null;
  try {
    const detailed = await Promise.resolve(getLocationDetailed({ timeoutMs: 9000 }));
    loc = detailed?.loc || null;
    reason = detailed?.reason || null;
  } catch (_e) {
    loc = null;
    reason = 'UNAVAILABLE';
  }
  const dest = destLocOf(o);

  if (!loc || loc.lat == null || loc.lng == null) {
    const failureInfo = formatArrivalGpsFailure(reason, Platform.OS);
    if (typeof onGpsFailure === 'function') {
      onGpsFailure({
        reason: reason || 'UNAVAILABLE',
        title: failureInfo.title,
        message: failureInfo.message,
        openSettings: failureInfo.openSettings,
      });
      u.alert(
        failureInfo.title,
        `${failureInfo.message}\n\nNếu bạn đã có mặt tại nhà khách, bấm «Báo khách đã đến nơi» để khách xác nhận trên ứng dụng.`,
        '📍',
      );
      return false;
    }
    if (Platform.OS === 'web' && dest) {
      u.toast('Trình duyệt không có định vị · dùng địa chỉ khách để xác nhận đến nơi', '📍');
      return Promise.resolve(a.arrive(o.code, dest));
    }
    u.alert(
      failureInfo.title,
      `${failureInfo.message} Bạn có thể mở chi tiết việc để dùng nút «Báo khách đã đến nơi».`,
      '📍',
    );
    return false;
  }

  if (
    Platform.OS === 'web' &&
    dest &&
    (distanceKm(loc, { lat: dest.lat, lng: dest.lng }) ?? 0) > 0.3
  ) {
    u.toast('Định vị trình duyệt lệch điểm hẹn · dùng địa chỉ khách', '📍');
    return Promise.resolve(a.arrive(o.code, dest));
  }

  return Promise.resolve(a.arrive(o.code, loc));
}

/**
 * useNextAction({ inDetail, onGpsFailure }) -> (order) => action | null
 * action: { label, icon, variant?, disabled?, busy?, run }
 * inDetail: đang ở màn chi tiết của chính việc đó (không điều hướng lại vào chính nó).
 */
export function useNextAction({ inDetail = false, onGpsFailure } = {}) {
  const { a, nav, ui: u } = useApp();
  const { run, isBusy } = useBusyRunner();

  return useCallback((o) => {
    if (!o || !o.status) return null;
    const open = () => nav.push('tech-job', { code: o.code });
    if (isSupportWaitingForLead(o)) {
      return {
        label: 'Chờ thợ chính tới',
        icon: 'clock',
        variant: 'ghost',
        disabled: inDetail,
        run: inDetail ? () => {} : open,
      };
    }
    const isSupport = isSupportAssignment(o);
    switch (o.status) {
      case 'confirmed': {
        if (!isSupport && o.quote?.revisionRequested) {
          return inDetail
            ? null
            : {
                label: 'Báo giá lại cho khách',
                icon: 'receipt-text',
                variant: 'primary',
                run: open,
              };
        }
        if (!isSupport && isAwaitingPreQuote(o)) {
          return {
            label: 'Chờ khách đồng ý báo giá',
            icon: 'clock',
            variant: 'ghost',
            disabled: inDetail,
            run: inDetail ? () => {} : open,
          };
        }
        const key = `travel:${o.code}`;
        const busy = isBusy(key);
        return {
          label: busy ? 'Đang cập nhật…' : 'Bắt đầu di chuyển',
          icon: 'navigation',
          busy,
          disabled: busy,
          run: () => run(key, () => a.startTravel(o.code)),
        };
      }
      case 'onway': {
        const key = `arrive:${o.code}`;
        const busy = isBusy(key);
        return {
          label: busy ? 'Đang lấy vị trí…' : 'Đã đến nhà khách',
          icon: 'map-pin',
          busy,
          disabled: busy,
          run: () => run(key, () => checkInWithGps(o, a, u, { onGpsFailure })),
        };
      }
      case 'diagnosing': {
        if (inDetail) return null;
        if (isSupport) return { label: 'Làm phần việc hỗ trợ', icon: 'wrench', run: open };
        if (o.externalPriceState === 'revision_requested' || (o.quote?.isExternalFinalization && o.quote?.revisionRequested)) {
          return { label: 'Chỉnh lại giá vật tư', icon: 'receipt-text', variant: 'primary', run: open };
        }
        return { label: 'Chẩn đoán & báo giá', icon: 'receipt-text', run: open };
      }
      case 'out_of_warranty': {
        if (inDetail) return null;
        if (isSupport) return { label: 'Làm phần việc hỗ trợ', icon: 'wrench', run: open };
        return { label: 'Báo giá có phí', icon: 'receipt-text', variant: 'primary', run: open };
      }
      case 'quoted':
        if (inDetail) return null;
        if (isSupport) return { label: 'Làm phần việc hỗ trợ', icon: 'wrench', run: open };
        return {
          label: o.quote?.isExternalFinalization ? 'Chờ khách xác nhận hoá đơn' : 'Chờ khách duyệt',
          icon: 'clock',
          variant: 'ghost',
          run: open,
        };
      case 'repairing': {
        if (inDetail) return null;
        if (isSupport) return { label: 'Làm phần việc hỗ trợ', icon: 'wrench', run: open };
        if (o.externalPriceState === 'revision_requested') {
          return { label: 'Chỉnh lại giá vật tư', icon: 'receipt-text', variant: 'primary', run: open };
        }
        if (getPendingExternalEstimates(o).length > 0) {
          return { label: 'Chốt giá & Gửi hoá đơn', icon: 'receipt-text', variant: 'primary', run: open };
        }
        if (o.externalPriceState === 'finalized') {
          return { label: 'Ký bàn giao & Mở TT', icon: 'check-circle-2', variant: 'primary', run: open };
        }
        return { label: 'Cập nhật công việc', icon: 'wrench', run: open };
      }
      case 'pending_payment': {
        if (inDetail || isPaid(o) || isSupport) return null;
        if (isQRPayment(o)) {
          return { label: 'Chờ khách chuyển khoản QR', icon: 'qr-code', variant: 'ghost', run: open };
        }
        return {
          label: o.bill?.cashClaimPending ? 'Xác nhận đã thu TM' : 'Thu tiền mặt',
          icon: 'banknote',
          variant: o.bill?.cashClaimPending ? 'primary' : 'soft',
          run: open,
        };
      }
      default: return null;
    }
  }, [a, nav, u, run, isBusy, inDetail, onGpsFailure]);
}
