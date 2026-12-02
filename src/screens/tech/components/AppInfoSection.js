// Mục "Thông tin ứng dụng" trên màn Tài khoản của app THỢ: phiên bản native, bản OTA đang chạy, Git SHA.
// Dữ liệu đọc thật từ expo-updates / expo-application; Git SHA nhúng vào bundle lúc build (EXPO_PUBLIC_GIT_COMMIT).
// Web / Expo Go / development: không đọc được thì hiện "—", không làm lỗi màn hình.
import React, { useMemo } from 'react';
import { Platform, Text, View } from 'react-native';
import * as Updates from 'expo-updates';
import * as Application from 'expo-application';
import { C } from '../../../theme';
import { ui } from '../../../components';
import { tx } from './techStyles';
import { buildAppInfoRows } from '../../../utils/appInfo';
import appConfig from '../../../../app.json';

// babel-preset-expo thay bằng chuỗi lúc build: github.sha (GITHUB_SHA) khi phát OTA qua GitHub Actions,
// EAS_BUILD_GIT_COMMIT_HASH khi build APK (hook eas-build-pre-install). Phải viết đúng dạng process.env.EXPO_PUBLIC_*.
const BUILD_GIT_SHA = process.env.EXPO_PUBLIC_GIT_COMMIT;

// Đọc an toàn: module native không có (web / Expo Go / bản cũ) thì trả null thay vì ném lỗi.
const readSafely = (read) => {
  try {
    return read();
  } catch (_e) {
    return null;
  }
};

export function AppInfoSection() {
  const rows = useMemo(() => buildAppInfoRows({
    platformOS: Platform.OS,
    updates: readSafely(() => ({
      isEnabled: Updates.isEnabled,
      isEmbeddedLaunch: Updates.isEmbeddedLaunch,
      isEmergencyLaunch: Updates.isEmergencyLaunch,
      channel: Updates.channel,
      runtimeVersion: Updates.runtimeVersion,
      updateId: Updates.updateId,
      createdAt: Updates.createdAt,
    })),
    application: readSafely(() => ({
      nativeApplicationVersion: Application.nativeApplicationVersion,
      nativeBuildVersion: Application.nativeBuildVersion,
    })),
    gitSha: BUILD_GIT_SHA,
    configVersion: appConfig?.expo?.version,
  }), []);

  return (
    <>
      <Text style={{ fontSize: 18, fontWeight: '700', color: C.ink, marginTop: 20, marginBottom: 10, marginLeft: 2, letterSpacing: -0.2 }}>
        Thông tin ứng dụng
      </Text>
      <View style={tx.menu}>
        {rows.map((row, i) => (
          <View
            key={row.key}
            style={[ui.listRow, i < rows.length - 1 && ui.listDivider, { flexDirection: 'column', alignItems: 'flex-start', gap: 2 }]}
          >
            <Text style={[ui.listLabel, { fontSize: 14 }]}>{row.label}</Text>
            <Text selectable style={[ui.listValue, { color: C.ink2 }]}>{row.value}</Text>
          </View>
        ))}
      </View>
    </>
  );
}
