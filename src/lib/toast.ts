import { create } from "zustand";

export interface ToastItem {
  id: string;
  level: "info" | "success" | "warning" | "error";
  text: string;
}

interface ToastStore {
  items: ToastItem[];
  push: (text: string, level?: ToastItem["level"]) => void;
  dismiss: (id: string) => void;
}

export const useToast = create<ToastStore>((set) => ({
  items: [],
  push(text, level = "info") {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((st) => ({ items: [...st.items.slice(-3), { id, level, text }] }));
    setTimeout(() => {
      set((st) => ({ items: st.items.filter((x) => x.id !== id) }));
    }, 3200);
  },
  dismiss(id) {
    set((st) => ({ items: st.items.filter((x) => x.id !== id) }));
  },
}));

export function notifyOS(title: string, body: string) {
  if (typeof document === "undefined" || !document.hidden) return;
  if (typeof Notification === "undefined") return;
  if (Notification.permission === "granted") {
    new Notification(title, { body });
  } else if (Notification.permission === "default") {
    void Notification.requestPermission().then((perm) => {
      if (perm === "granted") new Notification(title, { body });
    });
  }
}
