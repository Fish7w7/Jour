import { useEffect, useEffectEvent } from "react";
import { readPunchNotice, type PunchNotice } from "../lib/punch-notice";

const parameter = "aviso";

// A tapped reminder reaches the app through the address when it was closed, or as a message when it was open.
export function usePunchNotice(ready: boolean, open: (notice: PunchNotice) => void) {
  const onNotice = useEffectEvent((id: unknown) => {
    const notice = readPunchNotice(id);
    if (notice) open(notice);
  });
  useEffect(() => {
    if (!ready) return;
    const url = new URL(window.location.href);
    if (url.searchParams.has(parameter)) {
      const id = url.searchParams.get(parameter);
      url.searchParams.delete(parameter);
      // Consumed once: reloading must not open the panel again.
      history.replaceState(history.state, "", url.pathname + url.search + url.hash);
      onNotice(id);
    }
    const worker = navigator.serviceWorker;
    if (!worker) return;
    const receive = (event: MessageEvent) => {
      if (event.data?.type === "open-notice") onNotice(event.data.id);
    };
    worker.addEventListener("message", receive);
    worker.startMessages();
    return () => worker.removeEventListener("message", receive);
  }, [ready]);
}
