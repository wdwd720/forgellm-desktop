import { useSyncExternalStore } from 'react';

type WindowState = {
  isFocused: boolean;
  isMaximized: boolean;
};

type WindowControls = {
  minimize: () => Promise<void>;
  toggleMaximize: () => Promise<boolean>;
  close: () => Promise<void>;
  isMaximized: () => Promise<boolean>;
};

type DesktopStateListener = () => void;

const listeners = new Set<DesktopStateListener>();

let currentWindowState: WindowState = {
  isFocused: typeof document === 'undefined' ? true : document.hasFocus(),
  isMaximized: false,
};

let initialized = false;
let cleanupWindowBridge: (() => void) | null = null;

const emitWindowState = () => {
  listeners.forEach((listener) => listener());
};

const setWindowState = (nextState: Partial<WindowState>) => {
  currentWindowState = {
    ...currentWindowState,
    ...nextState,
  };
  emitWindowState();
};

const hasForgeDesktopBridge = () => typeof window !== 'undefined' && Boolean(window.forgeDesktop);

const previewWindowControls: WindowControls = {
  minimize: async () => {
    setWindowState({ isFocused: false });
  },
  toggleMaximize: async () => {
    const nextValue = !currentWindowState.isMaximized;
    setWindowState({ isMaximized: nextValue, isFocused: true });
    return nextValue;
  },
  close: async () => {
    setWindowState({ isFocused: false });
  },
  isMaximized: async () => currentWindowState.isMaximized,
};

const attachBrowserWindowListeners = () => {
  if (typeof window === 'undefined') {
    return () => undefined;
  }

  const handleFocusChange = () => {
    setWindowState({ isFocused: document.hasFocus() });
  };

  window.addEventListener('focus', handleFocusChange);
  window.addEventListener('blur', handleFocusChange);

  return () => {
    window.removeEventListener('focus', handleFocusChange);
    window.removeEventListener('blur', handleFocusChange);
  };
};

const ensureDesktopBridge = () => {
  if (initialized || typeof window === 'undefined') {
    return;
  }

  initialized = true;

  if (hasForgeDesktopBridge()) {
    const bridge = window.forgeDesktop!;

    void bridge.windowControls.isMaximized().then((isMaximized) => {
      setWindowState({ isMaximized, isFocused: document.hasFocus() });
    });

    cleanupWindowBridge = bridge.onWindowStateChange((nextState) => {
      setWindowState(nextState);
    });
    return;
  }

  cleanupWindowBridge = attachBrowserWindowListeners();
};

const subscribeWindowState = (listener: DesktopStateListener) => {
  ensureDesktopBridge();
  listeners.add(listener);

  return () => {
    listeners.delete(listener);

    if (!listeners.size && cleanupWindowBridge) {
      cleanupWindowBridge();
      cleanupWindowBridge = null;
      initialized = false;
    }
  };
};

const getWindowStateSnapshot = () => {
  ensureDesktopBridge();
  return currentWindowState;
};

const getWindowControls = () => {
  if (hasForgeDesktopBridge()) {
    return window.forgeDesktop!.windowControls;
  }

  return previewWindowControls;
};

export const desktopEnvironment = {
  get isElectron() {
    return hasForgeDesktopBridge();
  },
  get isPreview() {
    return !hasForgeDesktopBridge();
  },
  get platform() {
    return window.forgeDesktop?.platform ?? 'browser';
  },
  get versions() {
    return window.forgeDesktop?.versions ?? null;
  },
  get windowControls() {
    return getWindowControls();
  },
  subscribeWindowState,
  getWindowStateSnapshot,
};

export const useDesktopEnvironment = () => desktopEnvironment;

export const useDesktopWindowState = () =>
  useSyncExternalStore(
    desktopEnvironment.subscribeWindowState,
    desktopEnvironment.getWindowStateSnapshot,
    desktopEnvironment.getWindowStateSnapshot,
  );
