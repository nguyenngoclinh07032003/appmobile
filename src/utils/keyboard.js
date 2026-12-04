import { useEffect, useRef, useState } from 'react';
import { Dimensions, Keyboard, Platform } from 'react-native';

/**
 * Trả về chiều cao bàn phím cần bù thêm cho layout (px).
 * - Web: luôn 0.
 * - iOS: lấy từ keyboardWillShow / keyboardWillHide.
 * - Android: lấy từ keyboardDidShow / keyboardDidHide; với màn hình chính (forModal = false)
 *   tự trừ phần hệ thống đã co window (Android cũ adjustResize) để không bị double-padding,
 *   nhưng vẫn đẩy đủ trên Android 15+ edge-to-edge (nơi window không tự co).
 */
export function useKeyboardHeight({ forModal = false } = {}) {
  const [kbHeight, setKbHeight] = useState(0);
  const baseWinHeightRef = useRef(Dimensions.get('window').height);

  useEffect(() => {
    if (Platform.OS === 'web') return undefined;

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const onShow = (e) => {
      const rawH = Math.max(0, Math.round(e?.endCoordinates?.height || 0));
      if (Platform.OS === 'android' && !forModal) {
        const curWinH = Dimensions.get('window').height;
        const alreadyResized = Math.max(0, Math.round(baseWinHeightRef.current - curWinH));
        const remaining = alreadyResized > 40 ? Math.max(0, rawH - alreadyResized) : rawH;
        setKbHeight(remaining);
      } else {
        setKbHeight(rawH);
      }
    };

    const onHide = () => {
      setKbHeight(0);
      baseWinHeightRef.current = Dimensions.get('window').height;
    };

    const subShow = Keyboard.addListener(showEvent, onShow);
    const subHide = Keyboard.addListener(hideEvent, onHide);
    const subDim = Dimensions.addEventListener?.('change', ({ window }) => {
      if (window?.height && window.height > baseWinHeightRef.current) {
        baseWinHeightRef.current = window.height;
      }
    });

    return () => {
      subShow.remove();
      subHide.remove();
      subDim?.remove?.();
    };
  }, [forModal]);

  return kbHeight;
}
