import { createContext, useContext, useEffect, useLayoutEffect, useState, type ComponentProps, type ReactNode } from "react";
import type { SettingId, SettingLink } from "../lib/settings-search";
import { Icon } from "./icon";
import { Button } from "./ui";

export const SettingsNavigation = createContext<{
  follow: (destination: SettingLink, fromId: string) => void;
  reportDraft: (dirty: boolean, saving: boolean) => void;
} | null>(null);

export function useSettingsDraft(dirty: boolean, saving = false) {
  const report = useContext(SettingsNavigation)?.reportDraft;
  useLayoutEffect(() => {
    report?.(dirty, saving);
    return () => report?.(false, false);
  }, [dirty, saving, report]);
}

export function SettingsLink({ to, id, children, icon }: {
  to: SettingLink; id: string; children: ReactNode; icon?: ComponentProps<typeof Icon>["name"];
}) {
  const navigation = useContext(SettingsNavigation);
  return <Button id={id} variant="text" className="settings-link" onClick={() => navigation?.follow(to, id)}>
    {icon && <Icon name={icon} size={17} />}<span>{children}</span><Icon name="right" size={15} />
  </Button>;
}

export function SettingHeading({ id, icon, children }: {
  id: SettingId; icon?: ComponentProps<typeof Icon>["name"]; children: ReactNode;
}) {
  return <h3 id={id} tabIndex={-1} data-setting-target>
    {icon && <Icon name={icon} size={19} />}{children}
  </h3>;
}

export function useSaveNotice() {
  const [notice, setNotice] = useState<{ text: string }>();
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(undefined), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return [notice?.text ?? "", (text: string) => setNotice(text ? { text } : undefined)] as const;
}
