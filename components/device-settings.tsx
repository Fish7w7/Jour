import { useEffect, useState } from "react";
import { ocrFiles, ocrRoot } from "../lib/slip-image";
import type { usePwa } from "../lib/use-pwa";
import type { usePush } from "../lib/use-push";
import { InstallGuide } from "./install-guide";
import { Icon } from "./icon";
import { SettingsLink, SettingHeading } from "./settings-support";
import { Button, Feedback } from "./ui";

const permissionLabels = { granted: "Permitida", denied: "Bloqueada", prompt: "Será solicitada ao usar", default: "Será solicitada ao usar" } as const;

function useDevicePermissions() {
  const [states, setStates] = useState<Partial<Record<"camera" | "geolocation", PermissionState>>>({});
  useEffect(() => {
    let active = true;
    const observers: (() => void)[] = [];
    for (const name of ["camera", "geolocation"] as const) {
      // query only reads a status. Some browsers reject descriptors they cannot report.
      void navigator.permissions?.query({ name }).then(permission => {
        if (!active) return;
        const update = () => setStates(previous => ({ ...previous, [name]: permission.state }));
        permission.addEventListener("change", update);
        observers.push(() => permission.removeEventListener("change", update));
        update();
      }).catch(() => {});
    }
    return () => { active = false; observers.forEach(stop => stop()); };
  }, []);
  return states;
}

export function PrivacySettings({ push }: { push: ReturnType<typeof usePush> }) {
  const { camera, geolocation } = useDevicePermissions();
  const rows = [
    { title: "Câmera", state: camera, detail: "Usada ao escolher fotografar um comprovante." },
    { title: "Localização", state: geolocation, detail: "Consultada quando você usa a assistência no Ponto. Você pode escolher quais informações ficam no registro." },
    { title: "Notificações", state: push.support === "supported" ? push.permission : undefined, detail: "Permite que o navegador mostre lembretes deste dispositivo." },
  ] as const;
  return <>
    <section className="settings-card settings-block" aria-labelledby="privacy-local">
      <SettingHeading id="privacy-local" icon="shield">Dados neste dispositivo</SettingHeading>
      <p>Registros, comprovantes e preferências ficam no armazenamento do navegador. O reconhecimento de texto dos comprovantes roda no dispositivo.</p>
      <SettingsLink id="privacy-backup-link" to="backup-export">Abrir Dados e armazenamento</SettingsLink>
    </section>
    <section className="settings-card settings-block" aria-labelledby="privacy-permissions">
      <SettingHeading id="privacy-permissions" icon="settings">Permissões do navegador</SettingHeading>
      <dl className="settings-status-list">{rows.map(({ title, state, detail }) => <div key={title}>
        <dt>{title}{state && <span>{permissionLabels[state]}</span>}</dt><dd>{detail}</dd>
      </div>)}</dl>
      <p className="muted">Gerencie permissões nas configurações do navegador ou do sistema. O caminho depende do seu dispositivo.</p>
      <SettingsLink id="privacy-location-link" to="tracking-location" icon="pin">Ajustes de localização</SettingsLink>
      <SettingsLink id="privacy-notifications-link" to="notification-device" icon="bell">Ajustes de notificações</SettingsLink>
    </section>
    <section className="settings-card settings-block" aria-labelledby="privacy-push">
      <SettingHeading id="privacy-push" icon="bell">Dados enviados para notificações</SettingHeading>
      <p>Ao ativar os avisos, o servidor recebe a inscrição deste navegador, identificadores e o plano de lembretes. O plano inclui datas, horários, tipos de atividade, valores necessários para agendar o Ponto e os títulos das datas importantes selecionadas.</p>
      <p>Para aniversários, o plano usa dia, mês, horário e um identificador aleatório. Nomes, fotos, leituras de comprovantes, coordenadas e anotações ficam neste dispositivo.</p>
    </section>
  </>;
}

function useOcrCache() {
  const [state, setState] = useState<"checking" | "ready" | "missing" | "unavailable">("checking");
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const matches = await Promise.all(ocrFiles.map(file => caches.match(`${ocrRoot}/${file}`, { cacheName: "jour-ocr-v1" })));
        if (active) setState(matches.every(response => response?.ok) ? "ready" : "missing");
      } catch { if (active) setState("unavailable"); }
    }
    void refresh();
    window.addEventListener("focus", refresh);
    return () => { active = false; window.removeEventListener("focus", refresh); };
  }, []);
  return state;
}

export function InstallationSettings({ pwa, pending }: { pwa: ReturnType<typeof usePwa>; pending: boolean }) {
  const ocr = useOcrCache();
  const offlineText = { checking: "Verificando o cache da agenda…", ready: "Agenda pronta para uso offline.", unavailable: "A agenda ainda não está pronta para uso offline neste navegador." }[pwa.offlineState];
  const ocrText = {
    checking: "Verificando os arquivos do leitor…", ready: pwa.offlineState === "ready" ? "OCR preparado para uso offline." : "Arquivos do OCR em cache. A agenda ainda precisa estar pronta para uso offline.",
    missing: "OCR ainda não preparado para uso offline.", unavailable: "O navegador não permitiu verificar o cache do OCR.",
  }[ocr];
  return <>
    <section className="settings-card settings-block" aria-labelledby="app-install">
      <SettingHeading id="app-install" icon="phone">Instalação do Jour</SettingHeading>
      <InstallGuide pwa={pwa} />
    </section>
    <section className="settings-card settings-block" aria-labelledby="app-offline">
      <SettingHeading id="app-offline" icon="offline">Disponibilidade offline</SettingHeading>
      <dl className="settings-status-list" aria-live="polite">
        <div><dt>Agenda</dt><dd>{offlineText}</dd></div><div><dt>Leitor de comprovantes</dt><dd>{ocrText}</dd></div>
      </dl>
      {ocr === "missing" && <SettingsLink id="app-ocr-link" to="tracking-receipts" icon="scan">Preparar o leitor em Ponto pessoal</SettingsLink>}
    </section>
    <section className="settings-card settings-block" aria-labelledby="app-updates">
      <SettingHeading id="app-updates" icon="download">Atualizações</SettingHeading>
      <Feedback>{pwa.applyingUpdate ? "Atualizando o aplicativo…" : pwa.updateAvailable ? "Atualização disponível." : "O Jour verifica atualizações quando está conectado."}</Feedback>
      <Feedback tone="error">{pwa.updateError}</Feedback>
      {pwa.updateAvailable && pwa.online && <Button variant="secondary" disabled={pending || !pwa.onUpdate}
        busyLabel={pwa.applyingUpdate ? "Atualizando…" : undefined} onClick={pwa.onUpdate}>Atualizar agora</Button>}
    </section>
    <section className="settings-card settings-block">
      <h3><Icon name="info" size={19} /> Conexão</h3>
      <p>{pwa.online ? "O navegador está conectado." : "O navegador está sem conexão."} A instalação, a preparação inicial do OCR, as atualizações e a sincronização de notificações dependem de conexão.</p>
    </section>
  </>;
}
