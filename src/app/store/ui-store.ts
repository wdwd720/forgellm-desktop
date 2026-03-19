import { create } from 'zustand';

import type { StatusTone } from '@/types/domain';

export type ModalType =
  | 'create-assistant'
  | 'add-knowledge'
  | 'release-notes'
  | 'confirm-activate'
  | 'confirm-reset-draft'
  | 'inspect-source';

export interface ToastItem {
  id: number;
  title: string;
  message: string;
  tone: StatusTone;
}

interface UIState {
  commandPaletteOpen: boolean;
  activeModal: ModalType | null;
  inspectSourceId: string | null;
  toasts: ToastItem[];
  toggleCommandPalette: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  openModal: (modal: ModalType, context?: { sourceId?: string }) => void;
  closeModal: () => void;
  addToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: number) => void;
}

export const useUIStore = create<UIState>((set) => ({
  commandPaletteOpen: false,
  activeModal: null,
  inspectSourceId: null,
  toasts: [],
  toggleCommandPalette: () => set((state) => ({ commandPaletteOpen: !state.commandPaletteOpen })),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  openModal: (modal, context) => set({ activeModal: modal, inspectSourceId: context?.sourceId ?? null }),
  closeModal: () => set({ activeModal: null, inspectSourceId: null }),
  addToast: (toast) =>
    set((state) => ({
      toasts: [...state.toasts, { ...toast, id: Date.now() + state.toasts.length }],
    })),
  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((toast) => toast.id !== id),
    })),
}));
