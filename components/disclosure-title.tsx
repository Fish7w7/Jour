import type { ReactNode } from "react";
import { Icon } from "./icon";

export function DisclosureTitle({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <summary className="disclosure-title" id={id} data-setting-target={id ? true : undefined}>
      {children}
      <Icon name="down" size={16} className="disclosure-chevron" />
    </summary>
  );
}
