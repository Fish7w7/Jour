import { useId, type ComponentPropsWithoutRef, type ComponentPropsWithRef, type CSSProperties, type ReactNode } from "react";
import { Icon } from "./icon";

type IconName = ComponentPropsWithoutRef<typeof Icon>["name"];
type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?: "primary" | "secondary" | "text" | "icon";
  destructive?: boolean;
  busyLabel?: string;
};

export function Button({ variant = "primary", destructive, busyLabel, disabled, className, type = "button", children, ...props }: ButtonProps) {
  const classes = [`${variant}-button`, destructive && "danger", className].filter(Boolean).join(" ");
  return <button {...props} type={type} className={classes} disabled={disabled || Boolean(busyLabel)} aria-busy={busyLabel ? true : props["aria-busy"]}>
    {busyLabel ?? children}
  </button>;
}

export function Segmented<T extends string>({ label, value, choices, onChange, className = "" }: {
  label: string; value: T; choices: Readonly<Record<T, string>>; onChange: (value: T) => void; className?: string;
}) {
  return <div className={`cal-modes ${className}`} role="group" aria-label={label}
    style={{ "--segments": Object.keys(choices).length } as CSSProperties}>
    {(Object.keys(choices) as T[]).map(key => <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>
      {choices[key]}
    </button>)}
  </div>;
}

export function SwitchRow({ id, name, icon, children, defaultChecked, checked, disabled, onChange, className, detail, describedBy }: {
  id?: string; name?: string; icon?: IconName; children: ReactNode; className?: string; detail?: ReactNode; describedBy?: string;
  defaultChecked?: boolean; checked?: boolean; disabled?: boolean; onChange?: (value: boolean) => void;
}) {
  const detailId = useId();
  const description = [detail ? detailId : undefined, describedBy].filter(Boolean).join(" ");
  return <label id={id} tabIndex={id ? -1 : undefined} data-setting-target={id ? true : undefined}
    className={className ? `switch-row ${className}` : "switch-row"} data-icon={icon ? "true" : undefined}>
    {icon && <Icon name={icon} size={18} />}
    <span className="switch-copy">{children}{detail && <span id={detailId} className="switch-detail" aria-hidden="true">{detail}</span>}</span>
    <input type="checkbox" role="switch" name={name} className="sr-only" defaultChecked={defaultChecked} checked={checked}
      aria-describedby={description || undefined} data-setting-control disabled={disabled} onChange={onChange && ((event) => onChange(event.target.checked))} />
    <span className="switch-track" aria-hidden="true" />
  </label>;
}

const feedbackIcons = { info: "info", success: "check", warning: "alert", error: "alert", empty: "info", loading: "partial" } as const;

export function Feedback({ tone = "info", id, children }: {
  tone?: keyof typeof feedbackIcons; id?: string; children: ReactNode;
}) {
  const hasMessage = Boolean(children);
  return <div id={id} className={hasMessage ? "feedback" : "sr-only"} data-tone={tone}
    role={tone === "error" ? "alert" : tone === "empty" ? undefined : "status"}>
    {hasMessage && <><Icon name={feedbackIcons[tone]} size={18} /><div>{children}</div></>}
  </div>;
}
