import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from "react";

type Step = { run: () => void; priority: number };
type Register = (step: Step) => () => void;
export const AppBack = createContext<Register | null>(null);
const stateKey = "jourBackSession";

export function useBrowserBack() {
  const [session] = useState(() => ({
    token: "", steps: new Set<Step>(),
    register(step: Step) {
      this.steps.add(step);
      if (this.token && history.state?.[stateKey] !== this.token)
        history.pushState({ ...history.state, [stateKey]: this.token }, "");
      return () => { this.steps.delete(step); };
    },
  }));
  useLayoutEffect(() => {
    session.token ||= crypto.randomUUID();
    if (history.state?.[stateKey]) history.replaceState({ ...history.state, [stateKey]: session.token }, "");
    if (session.steps.size && history.state?.[stateKey] !== session.token)
      history.pushState({ ...history.state, [stateKey]: session.token }, "");
    function back(event: PopStateEvent) {
      if (event.state?.[stateKey] === session.token) return;
      const step = [...session.steps].reduce<Step | undefined>((last, next) => !last || next.priority >= last.priority ? next : last, undefined);
      if (!step) {
        // Leave a real originating page in one gesture. Keep a fresh standalone page usable.
        if (document.referrer || history.length > 2) history.back();
        return;
      }
      // Re-arm before asking a guard to close. Canceling a draft keeps the current view.
      history.pushState({ ...history.state, [stateKey]: session.token }, "");
      step.run();
    }
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [session]);
  return useCallback((step: Step) => session.register(step), [session]);
}

export function useBackStep(enabled: boolean, run: () => void, priority = 1, provider?: Register) {
  const context = useContext(AppBack);
  const register = provider ?? context;
  const current = useRef(run);
  useLayoutEffect(() => { current.current = run; }, [run]);
  useLayoutEffect(() => {
    if (!enabled) return;
    return register?.({ priority, run: () => current.current() });
  }, [enabled, priority, register]);
}
