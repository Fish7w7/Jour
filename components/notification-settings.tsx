import { useRef, useState } from "react";
import { notificationDefaults, validTime, type DepartureReminder, type NotificationSettings } from "../lib/notifications";
import { changedSettings } from "../lib/settings-persistence";
import type { usePush } from "../lib/use-push";
import { DisclosureTitle } from "./disclosure-title";
import { Icon } from "./icon";
import { SettingsLink, SettingHeading, useSaveNotice, useSettingsDraft } from "./settings-support";
import { Button, Feedback, SwitchRow } from "./ui";

type Push = ReturnType<typeof usePush>;
type DeviceState = { title: string; description: string; tone: "info" | "success" | "warning" | "error" };

export function notificationDevice(push: Pick<Push, "support" | "status" | "permission" | "configLoading" | "configured" | "syncError">, online: boolean): DeviceState {
  if (push.support === "checking") return { title: "Verificando", tone: "info", description: "Verificando o suporte do navegador." };
  if (push.support === "install") return { title: "Instalação necessária", tone: "info", description: "Adicione o Jour à Tela de Início e abra pelo ícone para ativar os avisos neste dispositivo." };
  if (push.support === "unsupported") return { title: "Indisponíveis", tone: "warning", description: "O navegador ou contexto atual não oferece Web Push." };
  if (push.permission === "denied") return { title: "Permissão bloqueada", tone: "warning", description: "Para reativar os avisos, libere a permissão nos ajustes do navegador ou do sistema." };
  if (!online) return { title: "Sem conexão", tone: "warning", description: "Você pode salvar horários neste dispositivo. As alterações serão enviadas quando o Jour estiver conectado." };
  if (push.syncError) return { title: "Erro de sincronização", tone: "error", description: push.syncError };
  if (push.status === "revoking") return { title: "Cancelamento pendente", tone: "warning", description: "O cancelamento local aguarda a remoção da inscrição pelo serviço." };
  if (push.status === "expired") return { title: "Inscrição expirada", tone: "warning", description: "Crie uma nova inscrição para voltar a receber avisos." };
  if (push.configLoading || push.status === "loading") return { title: "Verificando", tone: "info", description: "Verificando a inscrição deste dispositivo e a disponibilidade do serviço." };
  if (!push.configured) return { title: "Serviço indisponível", tone: "warning", description: "O serviço de envio está indisponível. Você pode revisar e salvar horários localmente." };
  if (push.status === "pending") return { title: "Sincronização pendente", tone: "warning", description: "O último plano confirmado pode continuar ativo até a sincronização." };
  if (push.status === "on") return { title: "Ativas", tone: "success", description: "A inscrição e o plano estão sincronizados. A entrega depende do navegador, do sistema e da conexão." };
  return { title: "Desativadas", tone: "info", description: "Este dispositivo não está inscrito para receber avisos." };
}

const permissionLabels = { granted: "Permitida", denied: "Bloqueada", default: "Ainda não solicitada" } as const;

function DeviceNotifications({ push, online }: { push: Push; online: boolean }) {
  const state = notificationDevice(push, online);
  const pendingSync = push.status === "pending" || Boolean(push.syncError);
  return <section id="notification-device" tabIndex={-1} data-setting-target className="settings-card settings-block notification-device" aria-labelledby="notification-device-title">
    <h3 id="notification-device-title"><Icon name="bell" size={20} /> Neste dispositivo</h3>
    <div className="notification-device-status" data-tone={state.tone} role="status">
      <Icon name={state.tone === "success" ? "complete" : state.tone === "info" ? "info" : "alert"} size={20} />
      <div><strong>{state.title}</strong><p>{state.description}</p></div>
    </div>
    {push.support === "supported" && push.permission && <p className="muted">Permissão do navegador · {permissionLabels[push.permission]}</p>}
    {!online && state.title !== "Sem conexão" && <p className="muted">Dispositivo sem conexão.</p>}
    {push.support === "install" && <SettingsLink id="notification-install-link" to="app-install" icon="phone">Como instalar o Jour</SettingsLink>}
    <div className="settings-actions">
      {push.canEnable && <Button disabled={push.busy} onClick={push.enable}>Ativar notificações</Button>}
      {online && push.configured && push.status === "on" && push.permission === "granted" &&
        <Button variant="secondary" disabled={push.busy} onClick={push.sendTest}>Enviar notificação de teste</Button>}
      {online && push.configured && pendingSync && push.status !== "revoking" && push.permission === "granted" &&
        <Button variant="secondary" disabled={push.busy} onClick={push.retry}>Sincronizar agora</Button>}
      {push.hasDevice && push.status !== "revoking" &&
        <Button variant="text" destructive disabled={push.busy} onClick={push.disable}>Desativar notificações</Button>}
      {online && push.status === "revoking" &&
        <Button variant="text" disabled={push.busy} onClick={push.disable}>Tentar cancelar novamente</Button>}
    </div>
    <Feedback tone={push.feedback?.tone}>{push.feedback?.text}</Feedback>
  </section>;
}

type RegularKey = "today" | "tomorrow" | "before" | "weekly";
const labels: Record<RegularKey, string> = {
  today: "Compromisso de hoje", tomorrow: "Compromisso de amanhã", before: "Aviso antes da entrada", weekly: "Resumo semanal (domingo)",
};

export function NotificationPanel({ push, online, settings, pending, onSave }: {
  push: Push; online: boolean; settings?: NotificationSettings; pending: boolean;
  onSave: (base: NotificationSettings, patch: Partial<NotificationSettings>) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<{ base: NotificationSettings; value: NotificationSettings }>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useSaveNotice();
  const lock = useRef(false);
  const initial = settings ?? notificationDefaults;
  const values = draft?.value ?? initial;
  const departure = values.departure ?? { enabled: false };
  const patch = draft && changedSettings(draft.base, draft.value);
  const dirty = Boolean(patch && Object.keys(patch).length);
  useSettingsDraft(dirty, saving);

  function change(next: Partial<NotificationSettings>) {
    setNotice("");
    setError("");
    setDraft(current => ({ base: current?.base ?? initial, value: { ...(current?.value ?? initial), ...next } }));
  }

  function changeDeparture(next: Partial<DepartureReminder>) {
    const value = { ...departure, ...next };
    change({ departure: !value.enabled && !value.hospital && !value.senac && !draft?.base.departure && !settings?.departure ? undefined : value });
  }

  function rule(key: RegularKey) {
    const value = values[key];
    const relative = key === "before" && values.before.relative;
    return <div className="notification-rule" key={key}>
      <SwitchRow icon="bell" checked={value.enabled} detail={value.enabled ? relative ? "Uma hora antes do compromisso" : value.time : "Desativado"}
        describedBy={value.enabled && relative ? "notification-relative-note" : undefined} onChange={enabled => change({ [key]: {
          ...value, enabled, time: !enabled && !validTime(value.time) ? (draft?.base ?? initial)[key].time : value.time,
        } })}>
        {labels[key]}
      </SwitchRow>
      {value.enabled && <div className="notification-rule-detail">
        {key === "before" && <SwitchRow checked={values.before.relative}
          onChange={relative => change({ before: { ...values.before, relative } })}>Uma hora antes do início</SwitchRow>}
        {relative ? <p className="muted" id="notification-relative-note">O horário acompanha a entrada prevista.</p> :
          <label>Horário<span className="sr-only"> para {labels[key]}</span>
            <input type="time" required value={value.time} onChange={event => change({ [key]: { ...value, time: event.target.value } })} />
          </label>}
      </div>}
    </div>;
  }

  return <>
    <DeviceNotifications push={push} online={online} />
    <form className="form-stack notification-preferences" onSubmit={async event => {
      event.preventDefault();
      if (!dirty || !draft || !patch || pending || lock.current) return;
      if (!(["today", "tomorrow", "before", "weekly"] as const).every(key => validTime(values[key].time)) ||
        [departure.hospital, departure.senac].some(time => time !== undefined && !validTime(time))) {
        setError("Revise os horários informados antes de salvar.");
        return;
      }
      lock.current = true;
      setSaving(true);
      try {
        if (await onSave(draft.base, patch)) { setDraft(undefined); setNotice("Horários dos lembretes salvos."); }
        else setError("Os horários anteriores continuam salvos. Revise a mensagem de armazenamento e tente novamente.");
      } finally { lock.current = false; setSaving(false); }
    }}>
      <fieldset disabled={pending || saving} className="settings-card settings-block" aria-labelledby="notification-daily">
        <SettingHeading id="notification-daily" icon="today">Programação diária</SettingHeading>
        <p className="muted">Os horários dos lembretes seguem o fuso de São Paulo.</p>
        <div className="settings-option-group">{(["today", "tomorrow"] as const).map(rule)}</div>
      </fieldset>
      <fieldset disabled={pending || saving} className="settings-card settings-block" aria-labelledby="notification-upcoming">
        <SettingHeading id="notification-upcoming" icon="calendar">Próximas atividades</SettingHeading>
        <div className="settings-option-group">{(["before", "weekly"] as const).map(rule)}</div>
      </fieldset>
      <fieldset disabled={pending || saving} className="settings-card settings-block" aria-labelledby="notification-departure">
        <SettingHeading id="notification-departure" icon="arrow">Hora de sair</SettingHeading>
        <SwitchRow checked={departure.enabled} onChange={enabled => changeDeparture({ enabled })}>Ativar Hora de sair</SwitchRow>
        {departure.enabled && <>
          <div className="form-columns">
            {([ ["hospital", "Hospital"], ["senac", "Senac"] ] as const).map(([key, name]) => <div key={key} className="settings-time-field">
              <label htmlFor={`notification-departure-${key}`}>Horário de saída para {name}</label>
              <div className="settings-time-input">
                <input id={`notification-departure-${key}`} type="time" value={departure[key] ?? ""} aria-describedby="notification-departure-help"
                  onChange={event => changeDeparture({ [key]: event.target.value || undefined })} />
                {departure[key] && <Button variant="icon" aria-label={`Limpar horário de saída para ${name}`} onClick={() => changeDeparture({ [key]: undefined })}>
                  <Icon name="close" size={17} />
                </Button>}
              </div>
            </div>)}
          </div>
          <p id="notification-departure-help" className="muted">Deixe o horário vazio para pular o destino. Se coincidir com outro aviso do mesmo compromisso, o Jour mantém o aviso habitual.</p>
        </>}
      </fieldset>
      <Feedback tone="error">{error}</Feedback>
      <Feedback tone="success">{notice}</Feedback>
      {dirty && <div className="settings-actions">
        <Button type="submit" disabled={pending} busyLabel={saving ? "Salvando horários…" : undefined}>Salvar horários dos lembretes</Button>
        <Button variant="text" disabled={pending || saving} onClick={() => { setDraft(undefined); setError(""); }}>Descartar alterações</Button>
      </div>}
    </form>
    <section className="settings-card settings-block" aria-labelledby="notification-related">
      <SettingHeading id="notification-related" icon="dates">Lembretes em outros módulos</SettingHeading>
      <SettingsLink id="notification-time-link" to="tracking-reminders" icon="punch">Ponto pessoal</SettingsLink>
      <SettingsLink id="notification-dates-link" to="dates" icon="dates">Datas importantes e aniversários</SettingsLink>
      <SettingsLink id="notification-calendar-link" to="personal-calendar" icon="calendar">Lembretes pessoais no Calendário</SettingsLink>
    </section>
    <details className="settings-card settings-block settings-disclosure">
      <DisclosureTitle>Exemplo de aviso</DisclosureTitle>
      <p className="muted">Prévia ilustrativa de um compromisso de hoje.</p>
      <div className="notification-example"><Icon name="bell" size={20} /><div><strong>Compromisso de hoje</strong><p>Atividade prática · 13:00–17:00</p></div></div>
    </details>
  </>;
}

export function PersonalReminder({ checked, time, name }: { checked: boolean; time: string; name: string }) {
  const [enabled, setEnabled] = useState(checked);
  const [reminderTime, setReminderTime] = useState(time);
  return <div className="form-stack">
    <label className="check-row"><input name="reminder" type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /> Lembrar no dia</label>
    {enabled && <label>Horário do lembrete<input name="reminder-time" type="time" required value={reminderTime}
      onChange={(event) => setReminderTime(event.target.value)} /></label>}
    <p className="muted">O aviso de {name} usa o horário de São Paulo e depende da ativação das notificações em Ajustes.</p>
  </div>;
}
