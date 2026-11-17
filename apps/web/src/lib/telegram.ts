declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData: string;
        initDataUnsafe?: any;
        expand: () => void;
        ready: () => void;
        close: () => void;
        HapticFeedback?: {
          impactOccurred: (style: "light" | "medium" | "heavy" | "rigid" | "soft") => void;
          notificationOccurred: (type: "error" | "success" | "warning") => void;
          selectionChanged: () => void;
        };
        themeParams?: Record<string, string>;
      };
    };
  }
}

export function getTelegramWebApp() {
  if (typeof window !== "undefined" && window.Telegram?.WebApp) {
    return window.Telegram.WebApp;
  }
  return null;
}

export function initTelegramApp() {
  const twa = getTelegramWebApp();
  if (twa) {
    try {
      twa.ready();
      twa.expand();
    } catch {
      // Ignore in non-TWA web browser
    }
  }
}

export function triggerHaptic(type: "light" | "medium" | "heavy" | "success" | "error" = "light") {
  const twa = getTelegramWebApp();
  if (twa?.HapticFeedback) {
    if (type === "success" || type === "error") {
      twa.HapticFeedback.notificationOccurred(type);
    } else {
      twa.HapticFeedback.impactOccurred(type);
    }
  }
}
