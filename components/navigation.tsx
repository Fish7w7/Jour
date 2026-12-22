import { useEffect, useState } from "react";
import { timeNow } from "../lib/time-tracking";
import { useCivilMinute } from "./civil-clock";
import { Icon } from "./icon";
import { Button } from "./ui";

const destinations = [
  { id: "today", name: "Hoje", icon: "today" },
  { id: "calendar", name: "Calendário", icon: "calendar" },
  { id: "tracking", name: "Ponto", icon: "punch" },
  { id: "dates", name: "Datas", icon: "dates" },
] as const;
export type Tab = typeof destinations[number]["id"];

export function NavigationItems({ tab, tracking, due, onSelect }: { tab: Tab; tracking: boolean; due?: boolean; onSelect: (tab: Tab) => void }) {
  return <div className="tab-bar" data-ponto={tracking}>
    {destinations.filter(item => item.id !== "tracking" || tracking).map(({id, name, icon}) =>
      <button type="button" key={id} data-destination={id} aria-current={id === tab ? "page" : undefined}
        aria-describedby={due && id === "tracking" ? "punch-due" : undefined} onClick={() => onSelect(id)}>
        <Icon name={icon} size={22} /><span>{name}</span>{due && id === "tracking" && <i className="tab-due" aria-hidden="true" />}
      </button>)}
  </div>;
}

export function AppNavigation({ tab, tracking, online, update, punchDue, onSelect, onSettings }: {
  tab: Tab; tracking: boolean; online: boolean; update: boolean; onSelect: (tab: Tab) => void; onSettings: () => void;
  /** Whether a punch can be recorded at the given time. */
  punchDue: (now: string) => boolean;
}) {
  const [now, setNow] = useState<string>();
  useCivilMinute(at => setNow(timeNow(at)), tracking);
  const due = tracking && !!now && punchDue(now);
  return <div className="app-chrome">
    <div className="app-identity brand"><img className="brand-icon" alt="" src="/icon-192.png" width="38" height="38" /><strong>Jour</strong></div>
    <nav className="tab-dock" aria-label="Navegação principal"><NavigationItems tab={tab} tracking={tracking} due={due} onSelect={onSelect} />
      {due && <span id="punch-due" hidden>Hora de registrar o ponto</span>}</nav>
    <div className="app-header-actions">
      {!online && <span className="offline-pill" role="status"><Icon name="offline" size={16} /> Offline</span>}
      <Button variant="icon" className="settings-button" aria-label={update ? "Abrir ajustes, atualização disponível" : "Abrir ajustes"}
        aria-haspopup="dialog" onClick={event => { event.currentTarget.focus({ preventScroll: true }); onSettings(); }}>
        <Icon name="settings" /><span className="rail-settings-label">Ajustes</span>
        {update && <span className="update-dot" aria-hidden="true" />}
      </Button>
    </div>
  </div>;
}

export function useVisualKeyboard() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    const compact = matchMedia("(max-width: 67.99rem)");
    const touch = matchMedia("(any-pointer: coarse)");
    let frame = 0;
    function update() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const field = document.activeElement;
        const editing = field instanceof HTMLElement && (field.isContentEditable || field.matches(
          "textarea:not([readonly]), input:is([type=text],[type=search],[type=email],[type=tel],[type=number],[type=url],[type=password],:not([type])):not([readonly])"));
        const open = compact.matches && touch.matches && editing && viewport!.scale === 1 && root.clientHeight - viewport!.height > 115;
        if (open) {
          root.dataset.jourKeyboard = "";
          root.style.setProperty("--visible-height", viewport!.height + "px");
          root.style.setProperty("--visible-top", viewport!.offsetTop + "px");
        } else {
          delete root.dataset.jourKeyboard;
          root.style.removeProperty("--visible-height");
          root.style.removeProperty("--visible-top");
        }
      });
    }
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
      delete root.dataset.jourKeyboard;
      root.style.removeProperty("--visible-height");
      root.style.removeProperty("--visible-top");
    };
  }, []);
}
