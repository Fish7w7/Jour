import assert from "node:assert/strict";
import { test } from "node:test";
import { searchSettings } from "../lib/settings-search.ts";
import { changedSettings, mergeSettings, SettingsConflict } from "../lib/settings-persistence.ts";

test("busca de ajustes combina termos em português, acentos e caminho", () => {
  const ids = query => searchSettings(query, true).map(item => item.id);
  assert.equal(ids("TOLERÂNCIA")[0], "tracking-tolerance");
  assert.deepEqual(ids("tolerancia"), ids("TOLERÂNCIA"));
  assert.equal(searchSettings("ponto tolerância", true)[0].path, "Ponto pessoal › Jornada prevista");
  assert.equal(ids("tema")[0], "appearance-theme");
  assert.equal(ids("foto")[0], "photo-manager");
  assert(ids("foto").includes("tracking-receipts"));
  assert.equal(ids("somente dados")[0], "tracking-retention");
  assert(ids("backup").includes("backup-export") && ids("backup").includes("backup-restore"));
  assert(ids("cor").includes("appearance-accent") && ids("cor").includes("calendar-colors"));
  assert(ids("lembrete").includes("notification-daily"));
  assert.deepEqual(ids("opção inexistente"), []);
});

test("busca omite a data de início quando o módulo Ponto está desativado", () => {
  assert(!searchSettings("início do acompanhamento", false).some(result => result.id === "tracking-start"));
  assert(searchSettings("início do acompanhamento", true).some(result => result.id === "tracking-start"));
});

test("salvamento isolado mantém alterações de campos independentes e rejeita conflito", () => {
  const base = { showSummary: true, defaultView: "month", lastView: "agenda", gestures: true };
  const current = { ...base, gestures: false, lastView: "week" };
  assert.deepEqual(mergeSettings(current, base, { showSummary: false }), { ...current, showSummary: false });
  assert.throws(() => mergeSettings({ ...current, defaultView: "agenda" }, base, { defaultView: "week" }), SettingsConflict);
  assert.deepEqual(mergeSettings({ ...current, defaultView: "week" }, base, { defaultView: "week" }), { ...current, defaultView: "week" });
});

test("edição complexa inclui remoções de opções e preserva as demais", () => {
  const base = { hospital: "original", senac: "lavender" };
  const draft = { senac: "lavender" };
  const patch = changedSettings(base, draft);
  assert.deepEqual(patch, { hospital: undefined });
  assert.deepEqual(mergeSettings({ ...base, senac: "sage" }, base, patch), { hospital: undefined, senac: "sage" });
});
