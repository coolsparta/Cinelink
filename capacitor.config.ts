import type {CapacitorConfig} from '@capacitor/cli';

/**
 * Capacitor configuration for packaging the CineLink web build (`dist/`)
 * into a native Android APK / AAB or sideloadable mobile application.
 *
 * Build steps:
 *   1. npm run build
 *   2. npx cap add android   (first time only)
 *   3. npx cap sync android
 *   4. npx cap open android  (opens Android Studio to build APK / AAB)
 */
const config: CapacitorConfig = {
  appId: 'com.cinelink.battle',
  appName: 'CineLink',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#0B0F19',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      backgroundColor: '#0B0F19',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0B0F19',
    },
    Keyboard: {
      resize: 'body',
      resizeOnFullScreen: true,
    },
  },
};

export default config;
