const sameValue = (left: unknown, right: unknown) => Object.is(left, right) || JSON.stringify(left) === JSON.stringify(right);

export class SettingsConflict extends Error {
  constructor(message = "Este ajuste mudou em outra aba. Descarte o rascunho ou reabra a tela para revisar os valores atuais.") { super(message); }
}

export function changedSettings<T extends object>(base: T, draft: T): Partial<T> {
  const patch: Partial<T> = {};
  for (const key of Object.keys({ ...base, ...draft }) as (keyof T)[]) {
    if (!sameValue(base[key], draft[key])) patch[key] = draft[key];
  }
  return patch;
}

export function mergeSettings<T extends object>(current: T, base: T, patch: Partial<T>): T {
  for (const key of Object.keys(patch) as (keyof T)[]) {
    if (!sameValue(current[key], base[key]) && !sameValue(current[key], patch[key])) {
      throw new SettingsConflict();
    }
  }
  return { ...current, ...patch };
}
