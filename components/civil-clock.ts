import { useEffect, useEffectEvent } from "react";

export function useCivilMinute(update: (at: Date) => void, enabled = true) {
  const onTick = useEffectEvent(update);
  useEffect(() => {
    if (!enabled) return;
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const now = new Date();
      onTick(now);
      timer = window.setTimeout(refresh, 60_000 - now.getTime() % 60_000);
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, [enabled]);
}
