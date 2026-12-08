import { useEffect, useRef, useState } from "react";
import { brDate } from "../lib/dates";
import { countLabel, currentImage, formatBytes, removePhotos } from "../lib/receipt-storage";
import type { Preferences } from "../lib/schedule";
import { fingerprint } from "../lib/receipts";
import { photoInventory, readPhoto, storageMessage } from "../lib/storage";
import { download, generateArchive } from "../lib/time-files";
import { sides, type Receipt, type WriteTracker } from "../lib/time-model";
import { discrepancy } from "../lib/time-tracking";
import { SettingsConflict } from "../lib/settings-persistence";
import { Button, Feedback } from "./ui";
import { DisclosureTitle } from "./disclosure-title";
import { SettingHeading, useSettingsDraft } from "./settings-support";

export function usePhotoInventory(preferences: Preferences, enabled = true) {
  const [data, setData] = useState<Awaited<ReturnType<typeof photoInventory>>>();
  const [error, setError] = useState("");
  const [generation, refresh] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    setError(""); setData(undefined);
    photoInventory().then(result => { if (active) setData(result); })
      .catch(e => { if (active) setError(storageMessage(e)); });
    return () => { active = false; };
  }, [preferences.tracking?.receipts, generation, enabled]);
  return { data, error, refresh: () => refresh(n => n + 1) };
}

type FileInfo = { size: number; mime: string };
export function availableFile(r: Receipt, files?: Record<string, FileInfo>) {
  const file = files?.[r.id], image = currentImage(r);
  return r.photo && file && file.size === image.size && file.mime === image.mime ? file : undefined;
}
function needsReview(r: Receipt, preferences: Preferences) {
  const day = preferences.tracking?.days[r.date];
  return !r.checked || (!r.linked && day?.attachment !== r.id) || (!!day && discrepancy(r, day) === "Horários divergentes");
}
type Selected = { receipt: Receipt; file: FileInfo; pending: boolean };

export function PhotoManager({ preferences, write }: { preferences: Preferences; write: WriteTracker }) {
  const inventory = usePhotoInventory(preferences);
  const [month, setMonth] = useState(""), [from, setFrom] = useState(""), [until, setUntil] = useState("");
  const [review, setReview] = useState(""), [large, setLarge] = useState(false);
  const [selection, select] = useState<Selected[]>([]);
  const [confirming, confirm] = useState(false), [busy, setBusy] = useState("");
  const [notice, setNotice] = useState(""), [error, setError] = useState("");
  const lock = useRef(false);
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (confirming) confirmationHeading.current?.focus(); }, [confirming]);
  useSettingsDraft(false, !!busy);
  const selectedIds = new Set(selection.map(s => s.receipt.id));
  const measuredPreferences = inventory.data?.preferences ?? preferences;
  const rows = Object.values(measuredPreferences.tracking?.receipts ?? {}).flatMap(receipt => {
    const file = availableFile(receipt, inventory.data?.files);
    if (!file || !receipt.date.startsWith(month) || (from && receipt.date < from) ||
      (until && receipt.date > until) || (large && file.size < 1024 * 1024)) return [];
    const pending = needsReview(receipt, measuredPreferences);
    if ((review === "checked" && !receipt.checked) || (review === "pending" && !pending)) return [];
    return [{ receipt, file, pending }];
  }).sort((a,b) => b.receipt.date.localeCompare(a.receipt.date));
  const total = selection.reduce((sum, row) => sum + row.file.size, 0);
  const dates = selection.map(row => row.receipt.date).sort();
  function clear() { select([]); confirm(false); }
  async function perform(remove: boolean) {
    if (lock.current || !selection.length || (remove && !confirming)) return;
    lock.current = true;
    setBusy(remove ? "Removendo fotografias…" : "Preparando arquivo de fotografias…");
    setError(""); setNotice("");
    const receipts = selection.map(s => s.receipt);
    try {
      if (remove) {
        for (const [index, r] of receipts.entries()) {
          setBusy(`Verificando fotografia ${index + 1} de ${receipts.length}…`);
          const blob = await readPhoto(r.id);
          if (!blob || await fingerprint(blob) !== currentImage(r).hash) {
            clear(); inventory.refresh(); throw Error("A fotografia mudou ou ficou indisponível. Revise a seleção.");
          }
        }
        setBusy("Removendo fotografias…");
        const ok = await write(t => {
          for (const { receipt, pending } of selection) {
            const current = t.receipts[receipt.id];
            if (current?.photo && needsReview(current, { ...preferences, tracking: t }) !== pending)
              throw new SettingsConflict("A conferência mudou. Revise a seleção.");
          }
          return removePhotos(t, receipts, "batch");
        }, {}, Object.fromEntries(selection.map(s => [s.receipt.id, s.file])));
        if (!ok) { clear(); inventory.refresh(); throw Error("A remoção não foi concluída. Revise os dados atuais e selecione novamente."); }
        setNotice(`${countLabel(selection.length, "fotografia removida", "fotografias removidas")}. Os comprovantes continuam salvos.`);
        clear();
      } else {
        const result = await generateArchive(receipts, undefined, done => setBusy(`Preparando ${done} de ${receipts.length} fotografias…`));
        download(result.blob, "jour-fotografias.zip");
        setNotice("Arquivo de fotografias gerado. Confira o download antes de remover as imagens.");
      }
    } catch(e) { setError(storageMessage(e)); }
    finally { lock.current = false; setBusy(""); }
  }
  return <section className="settings-card settings-block photo-manager">
    <SettingHeading id="photo-manager" icon="archive">Fotografias no dispositivo</SettingHeading>
    <p>Selecione as imagens que deseja exportar ou remover. Os comprovantes e horários continuam na biblioteca.</p>
    <Feedback tone="error">{inventory.error || error}</Feedback>
    {inventory.error && <Button variant="text" onClick={inventory.refresh}>Tentar medir novamente</Button>}
    <Feedback tone="loading">{busy || (!inventory.data && !inventory.error ? "Medindo fotografias…" : "")}</Feedback>
    <Feedback tone="success">{notice}</Feedback>
    <fieldset disabled={!!busy} className="form-stack">
      {!confirming && <>
        <details><DisclosureTitle>Filtrar fotografias</DisclosureTitle>
          <p>Alterar um filtro limpa a seleção.</p>
          <label>Mês<input type="month" value={month} onChange={e => { clear(); setMonth(e.target.value); }} /></label>
          <div className="form-columns"><label>De<input type="date" value={from} max={until || undefined} onChange={e => { clear(); setFrom(e.target.value); }} /></label>
          <label>Até<input type="date" value={until} min={from || undefined} onChange={e => { clear(); setUntil(e.target.value); }} /></label></div>
          <label>Conferência<select aria-label="Conferência" value={review} onChange={e => { clear(); setReview(e.target.value); }}>
            <option value="">Todos os comprovantes</option><option value="checked">Conferidos</option><option value="pending">Precisam de revisão</option>
          </select></label>
          <label className="check-row"><input type="checkbox" checked={large} onChange={e => { clear(); setLarge(e.target.checked); }} />A partir de 1 MB</label>
        </details>
        <div className="settings-actions"><Button variant="text" disabled={!rows.length} onClick={() => select(rows)}>Selecionar todos os resultados ({rows.length})</Button>
        {!!selection.length && <Button variant="text" onClick={clear}>Limpar seleção</Button>}</div>
        <div className="photo-rows">{rows.map(row => <label className="photo-row" key={row.receipt.id}>
          <input type="checkbox" checked={selectedIds.has(row.receipt.id)} onChange={e =>
            select(prev => e.target.checked ? [...prev, row] : prev.filter(s => s.receipt.id !== row.receipt.id))} />
          <span><strong>{brDate(row.receipt.date)} · {row.receipt.time ?? "Sem horário"}</strong>
          <small>{row.receipt.side ? sides[row.receipt.side] : "Arquivo"} · {row.pending ? "Precisa de revisão" : "Conferido"}</small></span>
          <span>{formatBytes(row.file.size)}</span></label>)}</div>
        {inventory.data && !rows.length && <p>Nenhuma fotografia disponível neste filtro.</p>}
      </>}
      {!!selection.length && <section className="storage-confirm" aria-label="Resumo da seleção">
        <h4 tabIndex={-1} ref={confirmationHeading}>{confirming ? "Remover as fotografias selecionadas?" : "Seleção atual"}</h4>
        <p>{countLabel(selection.length, "fotografia")} · {formatBytes(total)} em arquivos · {countLabel(selection.length, "comprovante")}</p>
        <p>{brDate(dates[0])}{dates.at(-1) !== dates[0] && " a " + brDate(dates.at(-1)!)}</p>
        {selection.some(s => s.pending) && <Feedback tone="warning">Há comprovantes com revisão ou associação pendente. A remoção impede a revisão visual e a releitura até anexar uma cópia.</Feedback>}
        {confirming && <p>Somente as imagens serão excluídas deste dispositivo. Os registros e as conferências serão preservados.</p>}
        <div className="settings-actions">
          <Button variant="secondary" onClick={() => perform(false)}>Exportar fotografias em ZIP</Button>
          <Button variant={confirming ? "secondary" : "text"} destructive onClick={() => confirming ? perform(true) : confirm(true)}>
            {confirming ? "Confirmar remoção" : "Remover fotografias selecionadas"}</Button>
          <Button variant="text" onClick={confirming ? () => confirm(false) : clear}>Cancelar {confirming ? "remoção" : "seleção"}</Button>
        </div><small>O ZIP de fotografias contém apenas imagens.</small>
      </section>}
    </fieldset>
  </section>;
}
