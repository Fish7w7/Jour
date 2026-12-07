import type { ReactNode } from "react";
import { Icon } from "./icon";

export function DisclosureTitle({ children }: { children: ReactNode }) {
  return (
    <summary className="disclosure-title">
      {children}
      <Icon name="down" size={16} className="disclosure-chevron" />
    </summary>
  );
}
