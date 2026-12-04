import { useRef, useState } from "react";
import { backupLimit, exportBackup, readBackup } from "../lib/backup";
import type { Preferences } from "../lib/schedule";
import { archive, download as saveFile, metadataOnly, readArchive } from "../lib/time-files";
import { Icon } from "./icon";

export function BackupPanel({ today, preferences, pending, onImport }: {
  today: string; preferences: Preferences; pending: boolean; onImport: (preferences: Preferences,photos:Record<string,Blob>,merge:boolean) => Promise<boolean>;
}) {
  const [candidate, setCandidate] = useState<Preferences>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [images,setImages]=useState(preferences.tracking?.config.images??false);
  const [photos,setPhotos]=useState<Record<string,Blob>>({});
  const readVersion = useRef(0);
  async function download(){
    try{
      if(images && preferences.tracking) saveFile(await archive(Object.values(preferences.tracking.receipts),preferences),"jour-"+today+".zip");
      else saveFile(new Blob([exportBackup(metadataOnly(preferences))],{type:"application/json"}),"jour-"+today+".json");
    }catch(e){setError((e as Error).message);}
  }
  async function load(file: File | undefined) {
    const version = ++readVersion.current;
    setCandidate(undefined);setPhotos({});
    setMessage("");
    setError("");
    if (!file) return;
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
    }
  }

  return <>
    <section className="settings-card settings-block">
      <h3><Icon name="download" size={20} /> Exportar</h3>
      <p>Salve uma cópia das preferências, dos aniversários, dos ajustes, dos itens do calendário e das jornadas pessoais. Guarde o arquivo em local privado.</p>
      {preferences.tracking&&<label className="check-row"><input type="checkbox" checked={images} onChange={e=>setImages(e.target.checked)}/> Incluir fotos em ZIP</label>}
      <button type="button" className="secondary-button" disabled={pending} onClick={download}>{images?"Exportar backup ZIP":"Exportar backup JSON"}</button>
    </section>
    <section className="settings-card settings-block">
      <h3><Icon name="upload" size={20} /> Restaurar</h3>
      <p>Escolha um backup JSON ou ZIP. As notificações continuam vinculadas a este dispositivo.</p>
      <label className="secondary-button backup-picker">
        <input className="sr-only" type="file" accept=".json,.zip,application/json,application/zip" disabled={pending}
          onChange={(event) => { void load(event.target.files?.[0]); event.target.value = ""; }} />
        Importar backup JSON ou ZIP
      </label>
    {candidate && <div className="backup-confirm">
      <h4 role="status">Backup válido. Restaurar dados?</h4>
      <p>{Object.keys(candidate.tracking?.days??{}).length} jornadas e {Object.keys(photos).length} fotos no arquivo. Mesclar preserva os registros locais em caso de conflito.</p>
      <p>Ao substituir, os dados atuais serão trocados pelos dados do arquivo.</p>
      <div className="form-columns">
        <button type="button" className="secondary-button danger" disabled={pending} onClick={() => {
          void onImport(candidate,photos,false).then((saved) => {
            if (saved) { setCandidate(undefined); setMessage("Backup importado."); }
          });
        }}>Substituir dados</button>
        <button type="button" className="secondary-button" disabled={pending} onClick={async()=>{
          const additions=Object.fromEntries(Object.entries(photos).filter(([id])=>{const r=preferences.tracking?.receipts[id];return !r||(!r.photo&&r.hash===candidate.tracking?.receipts[id]?.hash);}));
          if(await onImport(candidate,additions,true)){setCandidate(undefined);setMessage("Backup mesclado.");}
        }}>Mesclar dados</button>
        <button type="button" className="text-button" disabled={pending} onClick={() => setCandidate(undefined)}>Cancelar</button>
      </div>
    </div>}
    {error && <p role="alert" className="form-error">{error}</p>}
    {message && <p role="status">{message}</p>}
    </section>
  </>;
}
