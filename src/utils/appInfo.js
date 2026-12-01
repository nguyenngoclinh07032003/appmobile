import * as Updates from 'expo-updates';

export const appInfo = {
    commit: process.env.EXPO_PUBLIC_GIT_COMMIT?.slice(0, 7) || 'Unknown',
    channel: Updates.channel,
    runtime: Updates.runtimeVersion,
    updateId: Updates.updateId,
    createdAt: Updates.createdAt,
    source: __DEV__
        ? 'Development'
        : Updates.isEmbeddedLaunch
            ? 'APK'
            : 'OTA',
};