import { create } from "zustand";

interface TourStore {
  open: boolean;
  step: number;
  start: () => void;
  go: (step: number) => void;
  close: () => void;
}

export const useTour = create<TourStore>((set) => ({
  open: false,
  step: 0,
  start: () => set({ open: true, step: 0 }),
  go: (step) => set({ step }),
  close: () => {
    set({ open: false, step: 0 });
  },
}));
