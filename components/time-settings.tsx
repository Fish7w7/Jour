import { useRef, useState } from "react";
import { retentionFor, retentionLabels } from "../lib/receipt-storage";
import { brDate, saoPauloToday } from "../lib/dates";
import { schedule } from "../lib/schedule";
import { changedSettings, mergeSettings } from "../lib/settings-persistence";
import { prepareOCR } from "../lib/slip-image";
import { clearScanQueue } from "../lib/storage";
import { emptyTracker, reminderNames, shiftSchema, type TimeConfig, type Shift, type Tracker, type WriteTracker } from "../lib/time-model";
import { locate, stripLocations } from "../lib/time-tracking";
import { DisclosureTitle } from "./disclosure-title";
import { SettingsLink, SettingHeading, useSaveNotice, useSettingsDraft } from "./settings-support";
import { Button, Feedback, SwitchRow } from "./ui";

export function ShiftFields({ value, onChange, settings }: { value: Shift; onChange: (v: Shift) => void; settings?: boolean }) {
  const fields = [
    ["start", "Entrada prevista"], ["end", "Saída prevista"], ["early", "Tolerância na entrada (min)"], ["late", "Tolerância na saída (min)"],
  ] as const;
  return <div className="form-columns shift-fields">{fields.map(([key, label], index) => {
    const id = settings ? index === 0 ? "tracking-shift" : index === 2 ? "tracking-tolerance" : undefined : undefined;
    return <label key={key} id={id} tabIndex={id ? -1 : undefined} data-setting-target={id ? true : undefined}>
      {label}<input required type={index < 2 ? "time" : "number"} min={index < 2 ? undefined : 0} max={index < 2 ? undefined : 120}
        data-setting-control={id ? true : undefined} value={value[key]}
        onChange={event => onChange({ ...value, [key]: index < 2 ? event.target.value : Number(event.target.value) })} />
    </label>;
  })}</div>;
}

function modeFor(config: TimeConfig, today: string) {
  return config.startDate === schedule.contract.start ? "contract" : config.startDate && config.startDate !== today ? "custom" : "today";
}

export function TimeSettings({ t, write, pending, beforeDisable }: { beforeDisable: () => boolean; t: Tracker; write: WriteTracker; pending: boolean }) {
  const today = saoPauloToday();
  const [base, setBase] = useState(t.config);
  const [config, setConfig] = useState(t.config);
  const [startMode, setStartMode] = useState(() => modeFor(t.config, today));
  const [date, setDate] = useState("");
  const [exception, setException] = useState(config.shift);
  const [exceptionBase, setExceptionBase] = useState(config.shift);
  const [saving, setSaving] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useSaveNotice();
  const [receiptNotice, setReceiptNotice] = useSaveNotice();
  const [receiptError, setReceiptError] = useState("");
  const lock = useRef(false);
  const draftChanges = changedSettings(base, config);
  const stagedException = Boolean(date && Object.keys(changedSettings(exceptionBase, exception)).length);
  const dirty = Boolean(Object.keys(draftChanges).length) || stagedException;
  useSettingsDraft(dirty, saving);

  function patch(values: Partial<TimeConfig>) {
    setConfig(current => ({ ...current, ...values }));
    setError("");
    setNotice("");
  }

  function chooseException(next: string) {
    const shift = config.exceptions[next] ?? config.shift;
    setDate(next);
    setException(shift);
    setExceptionBase(shift);
  }

  function reset(confirmed: TimeConfig) {
    setBase(confirmed);
    setConfig(confirmed);
    setStartMode(modeFor(confirmed, today));
    setException(confirmed.shift);
    setExceptionBase(confirmed.shift);
    setDate("");
    setError("");
  }

  async function save(update: (tracker: Tracker) => Tracker, success: string) {
    if (lock.current || pending) return;
    lock.current = true;
    setSaving(true);
    setError("");
    setNotice("");
    let confirmed: TimeConfig | undefined;
    try {
      const saved = await write(current => {
        const next = update(current);
        confirmed = next.config;
        return next;
      });
      if (saved && confirmed) { reset(confirmed); setNotice(success); }
      else setError("Os ajustes anteriores continuam salvos. Revise a mensagem de armazenamento e tente novamente.");
    } finally { lock.current = false; setSaving(false); }
  }

  function toggle(key: "enabled" | "today" | "calendar" | "geo" | "saveGeo" | "exact" | "images" | "grayscale", label: string) {
    return <SwitchRow name={key} id={key === "enabled" ? "tracking-enabled" : undefined} icon={key === "geo" ? "pin" : "today"}
      checked={config[key]} onChange={value => patch({ [key]: value })}>{label}</SwitchRow>;
  }

  return <form className="form-stack time-settings" onSubmit={event => {
    event.preventDefault();
    if (stagedException) { setError("Adicione a exceção em edição ou descarte esse rascunho antes de salvar."); return; }
    if (!config.enabled && !beforeDisable()) return;
    if (!shiftSchema.safeParse(config.shift).success) { setError("A saída prevista deve ocorrer depois da entrada."); return; }
    const next = { ...config, startDate: config.startDate ?? (config.enabled ? today : undefined), confirmStart: false };
    void save(current => ({ ...current, config: mergeSettings(current.config, base, changedSettings(base, next)) }), "Preferências de ponto salvas.");
  }}>
    <fieldset className="settings-fieldset" disabled={pending || saving}>
      <section className="settings-card settings-block">
        <h3>Acompanhamento</h3>
        <p>Registre e confira sua jornada no Hospital. Continue usando o relógio oficial do empregador.</p>
        <div className="settings-option-group">
          {toggle("enabled", "Ativar Controle de Ponto Pessoal")}
          {toggle("today", "Mostrar cartão em Hoje")}
          {toggle("calendar", "Mostrar ponto no calendário")}
        </div>
        {config.enabled && <section className="track-start settings-fieldset">
          <SettingHeading id="tracking-start">Início do acompanhamento</SettingHeading>
          {config.confirmStart && <p>Seu histórico foi preservado. Confira a data inicial dos indicadores.</p>}
          <label>Contar jornadas
            <select value={startMode} onChange={event => {
              const value = event.target.value;
              setStartMode(value);
              patch({ startDate: value === "contract" ? schedule.contract.start : value === "today" ? today : (config.startDate ?? today) });
            }}>
              <option value="today">A partir de hoje</option><option value="contract">Desde o início do contrato</option>
              <option value="custom">Escolher data</option>
            </select>
          </label>
          {startMode === "custom" && <label>Data inicial<input type="date" required value={config.startDate ?? today} onChange={event => patch({ startDate: event.target.value })} /></label>}
          <p className="muted">Pendências e índices a partir de {brDate(config.startDate ?? today)}. Registros anteriores continuam no histórico.</p>
        </section>}
      </section>
      <details className="settings-card settings-block settings-disclosure" open>
        <DisclosureTitle>Jornada prevista</DisclosureTitle>
        <ShiftFields settings value={config.shift} onChange={shift => patch({ shift })} />
        <p>Os registros guardam a previsão e a tolerância vigentes quando foram criados.</p>
      </details>
      <details className="settings-card settings-block settings-disclosure">
        <DisclosureTitle id="tracking-exceptions">Exceções por data</DisclosureTitle>
        <label>Data da exceção<input type="date" value={date} onChange={event => chooseException(event.target.value)} /></label>
        <ShiftFields value={exception} onChange={setException} />
        <div className="settings-actions">
          <Button variant="secondary" disabled={!date || !shiftSchema.safeParse(exception).success} onClick={() => {
            patch({ exceptions: { ...config.exceptions, [date]: exception } });
            setExceptionBase(exception);
          }}>Adicionar exceção</Button>
          {stagedException && <Button variant="text" onClick={() => setException(exceptionBase)}>Descartar edição da exceção</Button>}
        </div>
        {Object.entries(config.exceptions).map(([day, shift]) => <Button key={day} variant="text" onClick={() => {
          const exceptions = { ...config.exceptions };
          delete exceptions[day];
          patch({ exceptions });
        }}>{brDate(day)} · {shift.start}–{shift.end} · Remover</Button>)}
      </details>
      <details className="settings-card settings-block settings-disclosure">
        <DisclosureTitle id="tracking-reminders">Lembretes de ponto</DisclosureTitle>
        <p>O servidor recebe horários, opções de aviso e datas de conferência e de dispensa. Ao desativar, o plano anterior pode continuar ativo até sincronizar.</p>
        <SettingsLink id="tracking-push-link" to="notification-device">Ver estado das notificações</SettingsLink>
        <div className="settings-option-group">{(Object.keys(reminderNames) as (keyof typeof reminderNames)[]).map(key =>
          <SwitchRow key={key} name={key} icon="bell" checked={config.rules.flags.includes(key)}
            onChange={enabled => patch({ rules: { ...config.rules, flags: enabled ? [...config.rules.flags, key] : config.rules.flags.filter(flag => flag !== key) } })}>
            {reminderNames[key]}
          </SwitchRow>)}</div>
        {config.rules.flags.includes("weekly") && <>
          <p>O aviso de conferência semanal chega no seu último dia de prática de cada semana, se ela ainda não foi conferida. Precisa das notificações ativadas neste aparelho.</p>
          <label>Quando avisar da conferência semanal
            <select value={config.rules.weekly && "after" in config.rules.weekly ? "after" : "time"}
              onChange={event => patch({ rules: { ...config.rules, weekly: event.target.value === "after" ? { after: 30 } : { time: config.rules.review } } })}>
              <option value="time">Em um horário fixo</option>
              <option value="after">Depois do fim da última jornada</option>
            </select></label>
          {config.rules.weekly && "after" in config.rules.weekly
            ? <label>Minutos depois da saída prevista<input type="number" min="0" max="600" required value={config.rules.weekly.after}
                onChange={event => patch({ rules: { ...config.rules, weekly: { after: Number(event.target.value) } } })} /></label>
            : <label>Horário do aviso semanal<input type="time" required value={config.rules.weekly?.time ?? config.rules.review}
                onChange={event => patch({ rules: { ...config.rules, weekly: { time: event.target.value } } })} /></label>}
        </>}
        <label>Antecedência (min)<input type="number" min="1" max="120" value={config.rules.before}
          onChange={event => patch({ rules: { ...config.rules, before: Number(event.target.value) } })} /></label>
        <label>Horário de conferência<input type="time" required value={config.rules.review}
          onChange={event => patch({ rules: { ...config.rules, review: event.target.value } })} /></label>
      </details>
      <details className="settings-card settings-block settings-disclosure">
        <DisclosureTitle id="tracking-location">Assistência por localização</DisclosureTitle>
        <p>A consulta ocorre quando você pede para verificar a proximidade. O Jour precisa estar aberto. Lembretes por horário funcionam sem GPS.</p>
        <div className="settings-option-group">
          {toggle("geo", "Ativar assistência")}{toggle("saveGeo", "Associar proximidade ao registro rápido")}{toggle("exact", "Incluir coordenadas exatas no registro")}
        </div>
        <Button variant="secondary" onClick={async () => {
          try {
            const { coords } = await locate();
            patch({ workplace: { lat: coords.latitude, lon: coords.longitude } });
            setNotice("Local obtido. Salve para confirmar.");
          } catch (error) { setError((error as Error).message); }
        }}>Usar localização atual como local de trabalho</Button>
        <div className="form-columns">{(["lat", "lon"] as const).map(key => <label key={key}>{key === "lat" ? "Latitude" : "Longitude"}
          <input type="number" step="any" min={key === "lat" ? -90 : -180} max={key === "lat" ? 90 : 180}
            value={config.workplace?.[key] ?? ""} onChange={event => patch({ workplace: { lat: 0, lon: 0, ...config.workplace, [key]: Number(event.target.value) } })} />
        </label>)}</div>
        <label>Raio de proximidade (m)<input type="number" min="10" max="10000" required value={config.radius}
          onChange={event => patch({ radius: Number(event.target.value) })} /></label>
        <SettingsLink id="tracking-privacy-link" to="privacy-permissions">Permissões do navegador</SettingsLink>
      </details>
      <details className="settings-card settings-block settings-disclosure">
        <DisclosureTitle id="tracking-receipts">Comprovantes e armazenamento</DisclosureTitle>
        <label id="tracking-retention" tabIndex={-1} data-setting-target>Novas digitalizações
          <select data-setting-control value={retentionFor(config)} onChange={e => patch({ retention: e.target.value as TimeConfig["retention"] })}>
            {Object.entries(retentionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <p>{retentionFor(config) === "data" ? "A foto é usada durante a revisão. Depois de salvar, ficam os dados confirmados, sem imagem para consulta ou OCR." :
          retentionFor(config) === "ask" ? "Escolha na revisão se deseja guardar a imagem com os dados confirmados." : "Guarda os dados confirmados e a fotografia original no dispositivo."} A escolha vale para novas digitalizações.</p>
        <SettingsLink id="tracking-manager-link" to="photo-manager" icon="archive">Gerenciar fotografias</SettingsLink>
        <div className="settings-option-group">{toggle("images", "Incluir fotos ao exportar backup")}{toggle("grayscale", "Preparar imagens em escala de cinza")}</div>
        <p>A opção de backup define o formato sugerido ao exportar.</p>
        <Button variant="secondary" busyLabel={preparing ? "Preparando leitor…" : undefined} onClick={async () => {
          setPreparing(true);
          setReceiptError("");
          setReceiptNotice("");
          try { await prepareOCR(); setReceiptNotice("Arquivos do leitor armazenados no cache."); }
          catch { setReceiptError("Não foi possível preparar o leitor. Confira a conexão e tente novamente."); }
          finally { setPreparing(false); }
        }}>Preparar OCR offline</Button>
        <Button variant="text" onClick={async () => {
          setReceiptError("");
          setReceiptNotice("");
          const granted = await navigator.storage?.persist?.().catch(() => false);
          if (granted) setReceiptNotice("Armazenamento persistente concedido.");
          else setReceiptError("O navegador não concedeu armazenamento persistente.");
        }}>Solicitar armazenamento persistente</Button>
        <Feedback tone="error">{receiptError}</Feedback>
        <Feedback tone="success">{receiptNotice}</Feedback>
        <SettingsLink id="tracking-backup-link" to="backup-export" icon="archive">Dados e armazenamento</SettingsLink>
      </details>
      <Feedback tone="error">{error}</Feedback>
      <Feedback>{notice}</Feedback>
      <div className="settings-actions">
        <Button type="submit" disabled={!dirty && !config.confirmStart}>Salvar ajustes de ponto</Button>
        {dirty && <Button variant="text" onClick={() => reset(t.config)}>Descartar alterações</Button>}
      </div>
      <details className="settings-card settings-block settings-disclosure settings-danger">
        <DisclosureTitle>Operações destrutivas</DisclosureTitle>
        {dirty && <p>Salve ou descarte as alterações em edição antes de usar estas ações.</p>}
        <p>Remover localizações apaga o local de trabalho e as informações de localização dos registros de ponto.</p>
        <Button variant="text" destructive disabled={dirty} onClick={() => {
          if (confirm("Remover o local de trabalho e a localização de todos os registros?")) void save(stripLocations, "Localizações removidas.");
        }}>Apagar informações de localização</Button>
        <SettingHeading id="tracking-delete">Dados de ponto</SettingHeading>
        <p>Apagar dados de ponto remove registros, fotos, conferências e ajustes do módulo deste dispositivo.</p>
        <Button variant="text" destructive disabled={dirty} onClick={() => {
          if (confirm("Apagar todos os registros, fotos, conferências e ajustes de ponto deste dispositivo?") && beforeDisable()) {
            // Photos still waiting in a digitisation queue are part of what is erased.
            void clearScanQueue().catch(() => {});
            void save(() => structuredClone(emptyTracker), "Dados de ponto apagados.");
          }
        }}>Apagar dados de ponto</Button>
      </details>
    </fieldset>
  </form>;
}
