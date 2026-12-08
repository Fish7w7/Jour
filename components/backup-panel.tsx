import { useMemo, useRef, useState } from "react";
import { backupLimit, exportBackup, readBackup } from "../lib/backup";
import type { Preferences } from "../lib/schedule";
import { generateArchive, download as saveFile, metadataOnly, readArchive } from "../lib/time-files";
import { countLabel, formatBytes } from "../lib/receipt-storage";
import { photoInventory, recordExport } from "../lib/storage";
import { availableFile, usePhotoInventory } from "./photo-manager";
import { Icon } from "./icon";
import { SettingsLink, SettingHeading, useSaveNotice, useSettingsDraft } from "./settings-support";
import { Button, Feedback } from "./ui";

export function BackupPanel({ today, preferences, pending, onImport }: {
  today: string; preferences: Preferences; pending: boolean; onImport: (preferences: Preferences,photos:Record<string,Blob>,merge:boolean,base:Preferences) => Promise<boolean>;
}) {
  const [candidate, setCandidate] = useState<Preferences>();
  const [message, setMessage] = useSaveNotice();
  const [error, setError] = useState("");
  const [images,setImages]=useState(preferences.tracking?.config.images??false);
  const [photos,setPhotos]=useState<Record<string,Blob>>({});
  const base = useRef(preferences);
  const inventory = usePhotoInventory(preferences);
  const measuredPreferences = inventory.data?.preferences ?? preferences;
  const receipts = Object.values(measuredPreferences.tracking?.receipts ?? {});
  const measured = receipts.flatMap(r => availableFile(r, inventory.data?.files) ?? []);
  const bytes = measured.reduce((sum, f) => sum + f.size, 0);
  const metadata = useMemo(() => new Blob([JSON.stringify(measuredPreferences)]).size, [measuredPreferences]);
  const manifestBytes = useMemo(() => new Blob([exportBackup(images ? measuredPreferences : metadataOnly(measuredPreferences))]).size, [measuredPreferences, images]);
  const last = inventory.data?.last;
  const readVersion = useRef(0);
  const [reading, setReading] = useState(false);
  const [exporting, setExporting] = useState(false);
  useSettingsDraft(Boolean(candidate), reading || exporting || (Boolean(candidate) && pending));
  async function download(){
    setError("");
    setExporting(true);
    try{
      const snapshot = await photoInventory();
      const source = snapshot.preferences ?? preferences;
      let count = 0;
      if (images) {
        const result = await generateArchive(Object.values(source.tracking?.receipts ?? {}), source);
        saveFile(result.blob, "jour-" + today + ".zip"); count = result.count;
      } else {
        const json = new Blob([exportBackup(metadataOnly(source, snapshot.files))], { type: "application/json" });
        if (json.size > backupLimit) throw Error("Os dados ultrapassam o limite de 8 MB do JSON.");
        saveFile(json, "jour-" + today + ".json");
      }
      setMessage("Arquivo de backup gerado. Confira o download.");
      try { await recordExport({ at: new Date().toISOString(), format: images ? "ZIP" : "JSON", photos: count }); inventory.refresh(); }
      catch { setError("O arquivo foi gerado, mas a informação da última exportação não pôde ser salva."); }
    }catch(e){setError((e as Error).message);}
    finally { setExporting(false); }
  }
  async function load(file: File | undefined) {
    const version = ++readVersion.current;
    base.current = preferences;
    setCandidate(undefined);setPhotos({});
    setMessage("");
    setError("");
    if (!file) return;
    setReading(true);
    try {
      if(file.name.toLowerCase().endsWith(".zip")){
        const result=await readArchive(file,today);
        if(version===readVersion.current){setPhotos(result.photos);setCandidate(result.preferences);}
        return;
      }
      if (file.size > backupLimit) throw new Error(`O backup deve ter até ${backupLimit / 1024 / 1024} MB.`);
      const preferences = readBackup(await file.text(), today);
      if (version === readVersion.current) setCandidate(metadataOnly(preferences));
    } catch (error) {
      if (version === readVersion.current) setError(error instanceof Error ? error.message : "Não foi possível ler o arquivo.");
    } finally {
      if (version === readVersion.current) setReading(false);
    }
  }

  return <>
    <section className="settings-card settings-block storage-overview">
      <h3>Armazenamento local</h3>
      <Feedback tone="error">{inventory.error}</Feedback>
      {inventory.error && <Button variant="text" onClick={inventory.refresh}>Tentar medir novamente</Button>}
      {!inventory.data && !inventory.error && <Feedback tone="loading">Medindo arquivos locais…</Feedback>}
      {inventory.data && <>
        <div className="storage-total"><strong>{formatBytes(bytes + metadata)}</strong><span>Estimativa dos dados pessoais</span></div>
        <div className="storage-bar" aria-hidden="true"><span style={{width: (bytes / (bytes + metadata) * 100) + "%"}} /></div>
        <dl className="settings-facts">
          <div><dt>Fotografias disponíveis</dt><dd>{measured.length} · {formatBytes(bytes)}</dd></div>
          <div><dt>Dados e preferências (estimativa)</dt><dd>{formatBytes(metadata)}</dd></div>
          <div><dt>Comprovantes registrados</dt><dd>{receipts.length}</dd></div>
          <div><dt>Comprovantes sem fotografia disponível</dt><dd>{receipts.length - measured.length}</dd></div>
        </dl>
        <p>{last ? "Última exportação gerada em " + new Date(last.at).toLocaleString("pt-BR") + " · " + last.format + " · " + countLabel(last.photos, "fotografia") + "." : "Nenhuma exportação registrada neste dispositivo."}</p>
      </>}
      <SettingsLink id="backup-manager-link" to="photo-manager" icon="archive">Gerenciar fotografias</SettingsLink>
    </section>
    <section className="settings-card settings-block form-stack" aria-labelledby="backup-export">
      <SettingHeading id="backup-export" icon="download">Exportar backup</SettingHeading>
      <p>Salve uma cópia dos dados deste dispositivo. O JSON inclui os registros e preferências. O ZIP também inclui fotografias disponíveis.</p>
      <label>Formato do backup<select aria-label="Formato do backup" value={images ? "zip" : "json"} onChange={e => setImages(e.target.value === "zip")}>
        <option value="json">JSON · Dados e preferências</option><option value="zip">ZIP · Dados e fotografias disponíveis</option></select></label>
      {inventory.data && <p>{countLabel(receipts.length, "comprovante")} · {countLabel(images ? measured.length : 0, "fotografia incluída", "fotografias incluídas")} · {countLabel(receipts.length - (images ? measured.length : 0), "registro")} sem imagem no arquivo.
        {" "}Tamanho aproximado de {formatBytes(manifestBytes + (images ? bytes : 0))}.</p>}
      <small>JSON até 8 MB. ZIP até 145 MB, com até 128 MB em fotografias.</small>
      <Button variant="secondary" disabled={pending} busyLabel={exporting ? "Preparando backup…" : undefined} onClick={download}>{images?"Exportar backup ZIP":"Exportar backup JSON"}</Button>
      <p className="muted">Guarde o arquivo em um local privado.</p>
    </section>
    <section className="settings-card settings-block" aria-labelledby="backup-restore">
      <SettingHeading id="backup-restore" icon="upload">Restaurar backup</SettingHeading>
      <p>Escolha um arquivo para revisar os dados antes de mesclar ou substituir. A inscrição de notificações continua vinculada a este dispositivo.</p>
      <label className="secondary-button backup-picker">
        <input className="sr-only" type="file" accept=".json,.zip,application/json,application/zip" disabled={pending || reading}
          onChange={(event) => { void load(event.target.files?.[0]); event.target.value = ""; }} />
        <Icon name="upload" size={18} /> Importar backup JSON ou ZIP
      </label>
    {candidate && <div className="backup-confirm">
      <h4 role="status">Backup válido. Restaurar dados?</h4>
      <p>Preferências do aplicativo · {countLabel(Object.keys(candidate.tracking?.days??{}).length, "jornada")} · {countLabel(Object.keys(candidate.tracking?.receipts ?? {}).length, "comprovante")} · {countLabel(Object.keys(photos).length, "fotografia")} · {countLabel(candidate.birthdays.length, "aniversário")} · {countLabel(candidate.personalEvents?.length ?? 0, "compromisso pessoal", "compromissos pessoais")}.</p>
      <p>{countLabel(Object.keys(candidate.tracking?.receipts ?? {}).filter(id => preferences.tracking?.receipts[id]).length, "comprovante")} com ID já existente. Mesclar preserva os registros locais e os descartes intencionais.</p>
      <p>Substituir troca todos os dados e preferências atuais pelos do arquivo. Isso pode remover imagens locais, recuperar fotos antigas e mudar a política de armazenamento.</p>
      <div className="form-columns">
        <Button variant="secondary" destructive disabled={pending} onClick={() => {
          void onImport(candidate,photos,false,base.current).then((saved) => {
            if (saved) { setCandidate(undefined); setPhotos({}); setMessage("Backup importado."); }
          });
        }}>Substituir dados</Button>
        <button type="button" className="secondary-button" disabled={pending} onClick={async()=>{
          if(await onImport(candidate,photos,true,base.current)){setCandidate(undefined);setPhotos({});setMessage("Backup mesclado.");}
        }}>Mesclar dados</button>
        <button type="button" className="text-button" disabled={pending} onClick={() => {setCandidate(undefined); setPhotos({});}}>Cancelar</button>
      </div>
    </div>}
    <Feedback tone="error">{error}</Feedback>
    <Feedback tone="loading">{reading ? "Verificando o arquivo…" : null}</Feedback>
    <Feedback tone="success">{message}</Feedback>
    </section>
  </>;
}
