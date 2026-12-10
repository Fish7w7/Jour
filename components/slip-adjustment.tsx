import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { imageDefaults, processedImage, type SlipOptions } from "../lib/slip-image";
import type { ProofReading } from "../lib/slip-ocr";
import { DisclosureTitle } from "./disclosure-title";
import { Icon } from "./icon";

export function Photo({ blob, alt, zoom = false, onError }: { blob?: Blob; alt: string; zoom?: boolean; onError?: () => void }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const src = blob && URL.createObjectURL(blob);
    setUrl(src);
    return () => { if (src) URL.revokeObjectURL(src); };
  }, [blob]);
  if (!url) return null;
  const image = <img className="slip-photo" src={url} alt={alt} onError={onError} />;
  return zoom ? (
    <a className="original-photo" href={url} target="_blank" rel="noopener noreferrer" aria-label="Ampliar fotografia em nova aba">
      {image}<span><Icon name="plus" size={16} /></span>
    </a>
  ) : image;
}

type Crop = Pick<SlipOptions, "left" | "top" | "right" | "bottom">;
function position(event: PointerEvent<HTMLDivElement>) {
  const box = event.currentTarget.getBoundingClientRect();
  const percent = (value: number) => Math.max(0, Math.min(100, Math.round(value * 100)));
  return { x: percent((event.clientX - box.left) / box.width), y: percent((event.clientY - box.top) / box.height) };
}
function selection(start: ReturnType<typeof position>, end: ReturnType<typeof position>): Crop {
  return { left: Math.min(start.x, end.x), right: Math.max(start.x, end.x), top: Math.min(start.y, end.y), bottom: Math.max(start.y, end.y) };
}

export function SlipAdjustment({ file, gray, adjustment, manual, onManual, onAutomatic, disabled, actions }: {
  file: Blob;
  gray: boolean;
  adjustment?: ProofReading["adjustment"];
  manual?: SlipOptions;
  onManual: (value: SlipOptions) => void;
  onAutomatic: () => void;
  disabled: boolean;
  actions?: ReactNode;
}) {
  const [original, setOriginal] = useState(false);
  const [preview, setPreview] = useState<{ file: Blob; options: SlipOptions; blob?: Blob }>();
  const [draft, setDraft] = useState<Crop>();
  const start = useRef<ReturnType<typeof position> | null>(null);
  const applied = manual ?? adjustment?.options ?? { ...imageDefaults, gray };
  // When an outline was found but not applied, the manual tools start from it.
  const suggestion = manual ? undefined : adjustment?.suggestion;
  const options = suggestion ? { ...applied, ...suggestion } : applied;
  const box = draft ?? options;
  const recognizedPreview = !manual || adjustment?.options === manual ? adjustment?.preview : undefined;
  const manualPreview = preview?.file === file && preview.options === manual ? preview : undefined;
  const adjusted = recognizedPreview ?? manualPreview?.blob;

  useEffect(() => {
    setOriginal(false);
  }, [file, adjustment]);
  useEffect(() => {
    if (!manual || recognizedPreview) return;
    let current = true;
    const timer = window.setTimeout(() => {
      void processedImage(file, manual).then(
        blob => { if (current) setPreview({ file, options: manual, blob }); },
        () => { if (current) setPreview({ file, options: manual }); },
      );
    }, 100);
    return () => { current = false; window.clearTimeout(timer); };
  }, [file, manual, recognizedPreview]);

  return <>
    <div className="slip-review-media">
      <figure className="slip-review-preview">
        <Photo blob={original ? file : adjusted ?? file} zoom alt={!original && adjusted ? "Imagem ajustada" : "Foto original"} />
      </figure>
      <div className="slip-media-controls">
        {adjusted ? <div className="slip-image-choice" role="group" aria-label="Versão da fotografia">
          <button type="button" aria-pressed={original} onClick={() => setOriginal(true)}>Original</button>
          <button type="button" aria-pressed={!original} onClick={() => setOriginal(false)}>Ajustada</button>
        </div> : <small>Foto original</small>}
        {adjustment?.automatic && !manual && <small>
          {adjustment.crop === "papel" ? "Recorte pelo contorno do papel" : adjustment.crop === "texto"
            ? "Recorte pela região de texto" : "Sem enquadramento seguro. Foto mantida inteira."}
          {adjustment.options.rotation ? ` · Rotação de ${adjustment.options.rotation}°` : ""}
          {adjustment.rectified ? " · Perspectiva corrigida" : ""}
        </small>}
        {(adjustment || manual) && <button type="button" className="text-button" disabled={disabled} onClick={onAutomatic}>Auto ajustar</button>}
      </div>
    </div>
    {manualPreview && !manualPreview.blob && <p role="status">Não foi possível preparar a prévia. Confira as margens ou use o ajuste automático.</p>}
    <div className="slip-review-actions">
      {actions}
    </div>
    <details className="slip-manual-tools">
      <DisclosureTitle>Ajustar manualmente</DisclosureTitle>
      <p>{suggestion
        ? "A área marcada é uma sugestão. Confira se o comprovante está inteiro dentro dela."
        : "Arraste sobre a foto para selecionar a área do comprovante ou ajuste as margens."}</p>
      {suggestion && <button type="button" className="secondary-button" disabled={disabled} onClick={() => onManual(options)}>
        Usar área sugerida
      </button>}
      <div className="crop-original"
        onPointerDown={event => {
          if (disabled || !event.isPrimary) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          start.current = position(event);
        }}
        onLostPointerCapture={() => { start.current = null; setDraft(undefined); }}
        onPointerMove={event => {
          if (event.isPrimary && start.current) setDraft(selection(start.current, position(event)));
        }}
        onPointerUp={event => {
          if (!event.isPrimary || !start.current) return;
          const crop = selection(start.current, position(event));
          start.current = null;
          setDraft(undefined);
          if (!disabled && crop.right - crop.left >= 5 && crop.bottom - crop.top >= 5) onManual({ ...options, ...crop });
        }}>
        <Photo blob={file} alt="Original para recorte" />
        <i style={{ left: `${box.left}%`, top: `${box.top}%`, width: `${box.right - box.left}%`, height: `${box.bottom - box.top}%` }} />
      </div>
      <fieldset disabled={disabled} className="form-stack">
        <button type="button" className="text-button" onClick={() => onManual({ ...imageDefaults, gray: options.gray, brightness: options.brightness, contrast: options.contrast })}>
          Restaurar enquadramento
        </button>
        <button type="button" className="secondary-button" onClick={() => onManual({ ...options, rotation: (options.rotation + 90) % 360 })}>
          Girar 90°
        </button>
        {([
          ["left", "Margem esquerda", 0, options.right - 5], ["right", "Margem direita", options.left + 5, 100],
          ["top", "Margem superior", 0, options.bottom - 5], ["bottom", "Margem inferior", options.top + 5, 100],
          ["tilt", "Ajuste de inclinação", -12, 12], ["brightness", "Brilho", 50, 180], ["contrast", "Contraste", 60, 220],
        ] as const).map(([key, label, min, max]) => <label key={key}>
          {label} · {options[key]}{key === "tilt" ? "°" : "%"}
          <input type="range" min={min} max={max} value={options[key]} onChange={e => onManual({ ...options, [key]: +e.target.value })} />
        </label>)}
        <label className="check-row">
          <input type="checkbox" checked={options.gray} onChange={e => onManual({ ...options, gray: e.target.checked })} />
          Escala de cinza
        </label>
      </fieldset>
    </details>
  </>;
}
