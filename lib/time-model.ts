import { z } from "zod";
import { isCivilDate } from "./dates.ts";

export const dateField = z.string().refine(isCivilDate);
export const timeField = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const tolerance = z.number().int().min(0).max(120);
export const shiftSchema = z
  .object({ start: timeField, end: timeField, early: tolerance, late: tolerance })
  .refine((s) => s.end > s.start);
export type Shift = z.infer<typeof shiftSchema>;
export const normalShift: Shift = { start: "13:00", end: "17:00", early: 5, late: 5 };
export const sides = { entry: "Entrada", exit: "Saída" } as const;
export type Side = keyof typeof sides;
export const occurrences = [
  "Falta informada",
  "Falta justificada",
  "Dispensa informada",
  "Esquecimento no ponto oficial",
  "Esquecimento no Jour",
  "Problema no relógio",
  "Horário excepcional",
  "Outra ocorrência",
] as const;
const coord = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
const geoSchema = z.object({ state: z.string().max(80), coords: coord.optional() });
export type Geo = z.infer<typeof geoSchema>;
const mark = z.object({
  time: timeField,
  source: z.enum(["Rápido", "Manual", "Comprovante"]),
  checked: z.iso.datetime().optional(),
  location: geoSchema.optional(),
});
export type Mark = z.infer<typeof mark>;
const note = z.string().max(1000);
const stamp = z.iso.datetime();
const daySchema = z.object({
  shift: shiftSchema,
  title: note,
  officialStart: timeField.optional(),
  officialEnd: timeField.optional(),
  attachment: z.uuid().optional(),
  entry: mark.optional(),
  exit: mark.optional(),
  occurrence: z.enum(occurrences).optional(),
  note: note.optional(),
  checked: stamp.optional(),
  history: z.array(z.object({ at: stamp, action: note, reason: note })).max(10000),
});
export type Journey = z.infer<typeof daySchema>;
const id = z.uuid();
const imageIdentity = z.object({
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  mime: z.enum(["image/png", "image/jpeg", "image/webp"]),
  size: z.number().int().positive(),
});
const receiptSchema = z.object({
  id,
  date: dateField,
  time: timeField.optional(),
  resolution: z
    .object({ personal: timeField, proof: timeField, choice: z.enum(["accepted", "corrected"]) })
    .optional(),
  readDate: dateField.optional(),
  readTime: timeField.optional(),
  readNsr: z.string().regex(/^\d{1,20}$/).optional(),
  corrections: z.array(z.object({ at: stamp, reason: note })).max(10000).optional(),
  side: z.enum(["entry", "exit"]).optional(),
  nsr: z
    .string()
    .regex(/^\d{1,20}$/)
    .optional(),
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  mime: z.enum(["image/png", "image/jpeg", "image/webp"]),
  size: z.number().int().nonnegative(),
  linked: z.boolean(),
  photo: z.boolean(),
  absence: z.enum(["removed", "data-only", "omitted", "unavailable"]).optional(),
  attachedImage: imageIdentity.optional(),
  initiallyDataOnly: z.literal(true).optional(),
  storageHistory: z.array(z.object({
    at: stamp, action: z.enum(["removed", "attached"]), hash: imageIdentity.shape.hash,
    origin: z.enum(["individual", "batch"]), revision: id,
  })).max(10000).optional(),
  checked: z.boolean(),
  reason: note,
  added: stamp,
}).refine(r => !r.photo || !r.absence);
export type Receipt = z.infer<typeof receiptSchema>;
export const reminderNames = {
  entryBefore: "Entrada antecipada",
  entryOpen: "Início da tolerância de entrada",
  entryLast: "Último minuto de entrada",
  entryDue: "Entrada pendente",
  exitBefore: "Aviso antecipado de saída",
  exitOpen: "Início da tolerância de saída",
  exitLast: "Último minuto de saída",
  exitDue: "Saída pendente",
  weekly: "Conferência semanal",
  monthly: "Conferência mensal",
  old: "Pendências anteriores",
} as const;
export const rulesSchema = z.object({
  flags: z
    .array(
      z.enum(Object.keys(reminderNames) as [keyof typeof reminderNames, ...(keyof typeof reminderNames)[]]),
    )
    .max(11),
  before: z.number().int().min(1).max(120),
  review: timeField,
  /** When the weekly review reminder arrives. Absent: at the same time as the other reviews. */
  weekly: z.union([z.object({ after: z.number().int().min(0).max(600) }), z.object({ time: timeField })]).optional(),
});
const config = z.object({
  startDate: dateField.optional(),
  confirmStart: z.boolean().optional(),
  enabled: z.boolean(),
  today: z.boolean(),
  calendar: z.boolean(),
  shift: shiftSchema,
  exceptions: z.record(dateField, shiftSchema),
  geo: z.boolean(),
  workplace: coord.optional(),
  radius: z.number().int().min(10).max(10000),
  saveGeo: z.boolean(),
  exact: z.boolean(),
  rules: rulesSchema,
  images: z.boolean(),
  retention: z.enum(["photo", "data", "ask"]).optional(),
  grayscale: z.boolean(),
});
export type TimeConfig = z.infer<typeof config>;
export const trackerSchema = z
  .object({
    version: z.literal(1),
    config,
    days: z.record(dateField, daySchema),
    receipts: z.record(id, receiptSchema),
    reviews: z.record(dateField, stamp),
  })
  .refine(
    (t) =>
      Object.entries(t.receipts).every(
        ([key, r]) => key === r.id && (!r.linked || !!(r.side && t.days[r.date]?.[r.side])),
      ) && Object.entries(t.days).every(([d, j]) => !j.attachment || t.receipts[j.attachment]?.date === d),
  );
export type Tracker = z.infer<typeof trackerSchema>;
export const emptyTracker: Tracker = {
  version: 1,
  config: {
    enabled: false,
    today: true,
    calendar: true,
    shift: normalShift,
    exceptions: {},
    geo: false,
    radius: 150,
    saveGeo: false,
    exact: false,
    images: false,
    grayscale: true,
    rules: { flags: ["entryOpen", "exitOpen"], before: 10, review: "17:15" },
  },
  days: {},
  receipts: {},
  reviews: {},
};
export type PhotoChecks = Record<string, { size: number; mime: string } | null>;
export type WriteTracker = (
  update: (t: Tracker) => Tracker,
  photos?: Record<string, Blob>,
  checks?: PhotoChecks,
) => Promise<boolean>;
