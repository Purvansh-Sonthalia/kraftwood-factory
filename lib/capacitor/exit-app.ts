/** Close the native shell (Android). No-op on web and unsupported platforms. */
export async function exitNativeApp() {
  const { Capacitor } = await import("@capacitor/core");
  if (!Capacitor.isNativePlatform()) {
    return;
  }
  const { App } = await import("@capacitor/app");
  await App.exitApp();
}

