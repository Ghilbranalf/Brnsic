import { useSyncExternalStore, type ReactNode } from "react";

export function createPlaybackClock() {
  let time = 0;
  const listeners = new Set<() => void>();
  return {
    read: () => time,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    set(seconds: number) {
      if (!Number.isFinite(seconds) || seconds < 0 || seconds === time) return;
      time = seconds;
      listeners.forEach((listener) => listener());
    },
  };
}

export function PlaybackTime({ clock, children }: {
  clock: ReturnType<typeof createPlaybackClock>;
  children: (time: number) => ReactNode;
}) {
  const time = useSyncExternalStore(clock.subscribe, clock.read, () => 0);
  return <>{children(time)}</>;
}
