"use client";

import { useEffect, useState } from "react";

export type PresenceState = "entering" | "open" | "exiting";

/**
 * Keeps an overlay/drawer/toast mounted during exit transitions so exits animate cleanly
 * with asymmetric shorter timing, while avoiding `transition: all` or layout shifts.
 */
export function useBooleanPresence(open: boolean, exitMs = 150) {
  const [prevOpen, setPrevOpen] = useState(open);
  const [mounted, setMounted] = useState(open);
  const [entered, setEntered] = useState(open);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setMounted(true);
      setEntered(false);
    } else {
      setEntered(false);
    }
  }

  useEffect(() => {
    if (open) {
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setEntered(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }

    if (!mounted) return;
    const timer = setTimeout(() => {
      setMounted(false);
    }, exitMs);
    return () => clearTimeout(timer);
  }, [open, exitMs, mounted]);

  const effectiveMounted = open || mounted;
  const phase: PresenceState = open ? (entered ? "open" : "entering") : "exiting";

  return {
    mounted: effectiveMounted,
    phase,
    dataState: open && entered ? ("open" as const) : ("closed" as const),
  };
}

/**
 * Nullable value variant of `useBooleanPresence` so dismissing modals/drawers/toasts
 * preserves their last rendered item smoothly throughout the exit transition.
 */
export function useAnimatedValue<T>(value: T | null | undefined, exitMs = 150) {
  const isOpen = Boolean(value);
  const [snapshot, setSnapshot] = useState<T | null>(value ?? null);
  const presence = useBooleanPresence(isOpen, exitMs);

  if (value && value !== snapshot) {
    setSnapshot(value);
  } else if (!isOpen && !presence.mounted && snapshot !== null) {
    setSnapshot(null);
  }

  const current = value ?? (presence.mounted ? snapshot : null);
  return {
    item: current,
    mounted: Boolean(current) && presence.mounted,
    dataState: presence.dataState,
  };
}
