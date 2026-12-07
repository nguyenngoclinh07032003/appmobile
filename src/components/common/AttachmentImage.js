import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { C, R } from '../../theme';
import { AppIcon } from './AppIcon';
import {
  getAttachmentUrlRefresher,
  isLocalImageUri,
  isSignedUrlExpired,
  resolveAttachmentUrl,
} from '../../utils/attachmentImage';

const AttachmentScopeContext = createContext({ requestId: null, jobId: null });

/**
 * Cung cấp requestId / jobId cho toàn bộ <AttachmentImage> bên trong màn chi tiết đơn / việc
 * để khi nhiều ảnh cùng hết hạn link 15 phút, cả màn dùng chung MỘT lượt đồng bộ API.
 */
export function AttachmentScopeProvider({ requestId = null, jobId = null, children }) {
  const parent = useContext(AttachmentScopeContext);
  const value = useMemo(
    () => ({
      requestId: requestId ?? parent?.requestId ?? null,
      jobId: jobId ?? parent?.jobId ?? null,
    }),
    [requestId, jobId, parent?.requestId, parent?.jobId],
  );
  return <AttachmentScopeContext.Provider value={value}>{children}</AttachmentScopeContext.Provider>;
}

export function useAttachmentScope() {
  return useContext(AttachmentScopeContext);
}

/**
 * Hiển thị ảnh đính kèm (URL ký 15 phút trên VPS hoặc ảnh cục bộ) kèm cơ chế tự làm mới khi link hết hạn:
 * 1. Giữ nguyên image_url backend trả về (kể cả ?expires=&sig=).
 * 2. Khi báo lỗi tải (hoặc phát hiện link đã hết hạn), gọi refresher dùng chung để lấy lại URL mới và thử lại 1 lần.
 * 3. Nếu vẫn lỗi, hiển thị khung thay thế kèm nút "Thử lại" để người dùng tải lại thủ công.
 */
export function AttachmentImage({
  uri,
  attachmentId = null,
  requestId = null,
  jobId = null,
  style,
  resizeMode = 'cover',
  compact = false,
  fallbackIcon = 'image',
  onError: externalOnError,
  onLoad: externalOnLoad,
  ...rest
}) {
  const scope = useAttachmentScope();
  const effectiveRequestId = requestId ?? scope?.requestId ?? null;
  const effectiveJobId = jobId ?? scope?.jobId ?? null;
  const attKey = attachmentId != null && attachmentId !== '' ? String(attachmentId) : null;

  const computeInitialUri = useCallback(
    (raw) => {
      const refresher = getAttachmentUrlRefresher();
      const resolved = resolveAttachmentUrl(raw);
      if (attKey) {
        const cached = refresher.getCachedUrl(attKey);
        if (cached) {
          if (!resolved || isSignedUrlExpired(resolved)) return cached;
        }
      }
      return resolved;
    },
    [attKey],
  );

  const [displayUri, setDisplayUri] = useState(() => computeInitialUri(uri));
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  // Khoá nhận diện ổn định của ảnh (theo attachmentId hoặc đường dẫn gốc bỏ query ?expires=&sig=).
  // Tránh reset bộ đếm auto-retry khi AppContext cập nhật lại orders với URL ký mới của cùng 1 ảnh bị lỗi.
  const stableImageKey = useMemo(() => {
    if (attKey) return `att:${attKey}`;
    const raw = String(uri || '').trim();
    return raw ? `path:${raw.split('?')[0]}` : '';
  }, [attKey, uri]);

  // Đảm bảo chỉ tự động gọi API làm mới tối đa 1 lần cho mỗi ảnh (tránh vòng lặp vô hạn khi server vẫn trả 403).
  const autoRetriedForRef = useRef(null);
  const lastStableKeyRef = useRef(stableImageKey);
  const displayUriRef = useRef(displayUri);
  displayUriRef.current = displayUri;
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const requestFreshUrl = useCallback(
    async ({ force = false, failedUri = displayUriRef.current } = {}) => {
      const canRefresh =
        Boolean(attKey || effectiveRequestId || effectiveJobId) &&
        (!failedUri || !isLocalImageUri(failedUri));
      if (!canRefresh) {
        setFailed(true);
        setRefreshing(false);
        return;
      }
      setRefreshing(true);
      setFailed(false);
      try {
        const refresher = getAttachmentUrlRefresher();
        const fresh = await refresher.refreshUrl({
          attachmentId: attKey,
          requestId: effectiveRequestId,
          jobId: effectiveJobId,
          failedUri,
          force,
        });
        if (!mountedRef.current) return;
        if (fresh) {
          setDisplayUri(fresh);
          setFailed(false);
          setRetryTick((t) => t + 1);
        } else if (force && failedUri) {
          // Người dùng bấm thử lại thủ công dù API không trả URL khác -> thử nạp lại 1 lượt.
          setFailed(false);
          setRetryTick((t) => t + 1);
        } else {
          setFailed(true);
        }
      } catch {
        if (mountedRef.current) setFailed(true);
      } finally {
        if (mountedRef.current) setRefreshing(false);
      }
    },
    [attKey, effectiveRequestId, effectiveJobId],
  );

  // Đồng bộ khi prop uri hoặc attachmentId thay đổi; chỉ reset auto-retry khi chuyển sang ảnh khác.
  useEffect(() => {
    const isDifferentImage = lastStableKeyRef.current !== stableImageKey;
    if (isDifferentImage) {
      lastStableKeyRef.current = stableImageKey;
      autoRetriedForRef.current = null;
    }
    const nextUri = computeInitialUri(uri);
    if (!isDifferentImage && nextUri === displayUriRef.current) return;
    setDisplayUri(nextUri);
    if (isDifferentImage) {
      setFailed(false);
      setRefreshing(false);
    }
    if (
      nextUri &&
      !isLocalImageUri(nextUri) &&
      isSignedUrlExpired(nextUri) &&
      autoRetriedForRef.current !== stableImageKey &&
      Boolean(attKey || effectiveRequestId || effectiveJobId)
    ) {
      autoRetriedForRef.current = stableImageKey;
      requestFreshUrl({ force: false, failedUri: nextUri });
    }
  }, [uri, attKey, stableImageKey, effectiveRequestId, effectiveJobId, computeInitialUri, requestFreshUrl]);

  // Nếu một ảnh khác cùng đơn/việc vừa đồng bộ được URL mới cho attachmentId này -> cập nhật ngay.
  useEffect(() => {
    if (!attKey) return undefined;
    const refresher = getAttachmentUrlRefresher();
    return refresher.subscribe((updates) => {
      const fresh = updates?.[attKey];
      if (!fresh || !mountedRef.current) return;
      if (failed && autoRetriedForRef.current === stableImageKey) return;
      setDisplayUri((prev) => {
        if (prev === fresh) return prev;
        setFailed(false);
        setRefreshing(false);
        return fresh;
      });
    });
  }, [attKey, failed, stableImageKey]);

  const handleImageError = useCallback(
    (e) => {
      externalOnError?.(e);
      if (refreshing) return;
      if (autoRetriedForRef.current !== stableImageKey) {
        autoRetriedForRef.current = stableImageKey;
        requestFreshUrl({ force: false, failedUri: displayUriRef.current });
        return;
      }
      setFailed(true);
    },
    [externalOnError, refreshing, stableImageKey, requestFreshUrl],
  );

  const handleManualRetry = useCallback(() => {
    if (refreshing) return;
    requestFreshUrl({ force: true, failedUri: displayUri });
  }, [refreshing, requestFreshUrl, displayUri]);

  if (!displayUri) {
    return (
      <View style={[styles.fallbackBox, style]}>
        <AppIcon name={fallbackIcon} size={compact ? 18 : 26} color={C.muted} />
      </View>
    );
  }

  if (failed) {
    return (
      <View style={[styles.fallbackBox, style]} accessibilityLabel="Không tải được ảnh">
        <AppIcon name={fallbackIcon} size={compact ? 16 : 24} color={C.muted} />
        {!compact && <Text style={styles.fallbackTitle}>Không tải được ảnh</Text>}
        <TouchableOpacity
          onPress={handleManualRetry}
          activeOpacity={0.75}
          style={[styles.retryBtn, compact && styles.retryBtnCompact]}
          accessibilityRole="button"
          accessibilityLabel="Thử lại tải ảnh"
        >
          <AppIcon name="refresh-cw" size={compact ? 11 : 13} color={C.primary} />
          {!compact && <Text style={styles.retryText}>Thử lại</Text>}
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={[styles.wrap, style]}>
      <Image
        key={`${displayUri}#${retryTick}`}
        source={{ uri: displayUri }}
        style={styles.img}
        resizeMode={resizeMode}
        onError={handleImageError}
        onLoad={(e) => {
          if (failed) setFailed(false);
          externalOnLoad?.(e);
        }}
        {...rest}
      />
      {refreshing && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="small" color={C.primary} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: C.surface,
  },
  img: {
    width: '100%',
    height: '100%',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(248, 250, 252, 0.72)',
  },
  fallbackBox: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surface,
    gap: 4,
    padding: 4,
    borderRadius: R.sm,
  },
  fallbackTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: C.muted,
    textAlign: 'center',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: R.pill,
    borderWidth: 1,
    borderColor: C.primaryBorder || C.line,
    backgroundColor: '#fff',
    marginTop: 2,
  },
  retryBtnCompact: {
    paddingHorizontal: 5,
    paddingVertical: 3,
    marginTop: 0,
  },
  retryText: {
    fontSize: 11,
    fontWeight: '700',
    color: C.primary,
  },
});
