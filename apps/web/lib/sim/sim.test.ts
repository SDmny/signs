import { test } from "node:test";
import assert from "node:assert/strict";
import { composeNumber, numberGloss } from "./numbers.ts";
import { layerFeedback, levelFor, passed, simulatedScores } from "./feedback.ts";
import { advance, canRetry, counterpartDone, currentTurn, retry, startDialog, submitAttempt, summarize } from "./dialog.ts";
import { bestResult, otherRole } from "./student.ts";
import { createSeed, rng } from "../data/seed.ts";
import { buildDeck, deckEntries, recognitionOptions, shuffle } from "../vocab/deck.ts";

test("números con las reglas de SD", () => {
  assert.equal(composeNumber([7]), 7);
  assert.equal(composeNumber([15]), 15);
  assert.equal(composeNumber([30, 1]), 31);
  assert.equal(composeNumber([3, 1]), 31);
  assert.equal(composeNumber([1, 0, 0]), 100);
  assert.equal(composeNumber([]), null);
  assert.equal(composeNumber([25]), null);
  assert.equal(composeNumber([30, 10]), null);
  assert.equal(composeNumber([0, 5]), null);
  assert.equal(composeNumber([12, 3]), null);
  assert.equal(numberGloss(31), "31");
  assert.equal(numberGloss(30), "TREINTA");
  assert.equal(numberGloss(3), "TRES");
});

test("retroalimentación por capa según la frase", () => {
  const db = createSeed();
  const siNo = db.entries.find((e) => e.id === "phr_urg_006")!;
  const qu = db.entries.find((e) => e.id === "phr_urg_001")!;
  const sign = db.entries.find((e) => e.kind === "sign")!;
  const bad = { manos: 0.9, trayectoria: 0.6, rostro: 0.2 };
  const f = layerFeedback(siNo, bad);
  assert.deepEqual(f.map((x) => x.level), ["verde", "amarillo", "rojo"]);
  assert.match(f[2].message, /Sube las cejas/);
  assert.match(layerFeedback(qu, bad)[2].message, /Frunce las cejas/);
  assert.match(layerFeedback(sign, bad)[2].message, /video maestro/);
  assert.equal(passed(f), false);
  assert.equal(levelFor(0.75), "verde");
  const fixed = () => 0.5;
  assert.equal(passed(layerFeedback(qu, simulatedScores("correcta", fixed))), true);
  assert.equal(passed(layerFeedback(qu, simulatedScores("corregir_rostro", fixed))), false);
  assert.equal(passed(layerFeedback(qu, simulatedScores("corregir_manos", fixed))), true);
  assert.equal(passed(layerFeedback(qu, simulatedScores("no_reconocida", fixed))), false);
});

test("motor de diálogo como paciente: turnos, reintentos y resumen", () => {
  const dialog = createSeed().dialogs[0];
  let s = startDialog(dialog, "paciente");
  assert.equal(currentTurn(dialog, s)?.promptEntryId, "phr_urg_001");
  assert.equal(submitAttempt(s, { recognized: "x", passed: true, weakLayers: [] }), s);
  s = counterpartDone(dialog, s);
  assert.equal(counterpartDone(dialog, s), s);
  s = submitAttempt(s, { recognized: "AN", passed: false, weakLayers: ["manos"] });
  assert.ok(canRetry(s));
  s = retry(s);
  s = submitAttempt(s, { recognized: "ANA", passed: true, weakLayers: [] });
  assert.equal(canRetry(s), false);
  assert.equal(retry(s), s);
  for (let i = 0; i < 3; i++) {
    s = advance(dialog, s);
    s = counterpartDone(dialog, s);
    s = submitAttempt(s, { recognized: "1", passed: i !== 1, weakLayers: i === 1 ? ["rostro"] : [] });
  }
  assert.equal(advance(dialog, counterpartDone(dialog, startDialog(dialog, "paciente"))).phase, "intento");
  s = advance(dialog, s);
  assert.equal(s.phase, "fin");
  const sum = summarize(dialog, s);
  assert.deepEqual([sum.total, sum.passed, sum.firstTry, sum.toPractice.length], [4, 3, 2, 1]);
  assert.equal(startDialog({ ...dialog, turns: [] }, "paciente").phase, "fin");
});

test("motor de diálogo como personal: pregunta el estudiante y luego contesta el paciente", () => {
  const db = createSeed();
  const dialog = db.dialogs[0];
  let s = startDialog(dialog, "personal");
  assert.equal(s.phase, "intento", "el personal habla primero");
  assert.equal(counterpartDone(dialog, s), s);
  for (const turn of dialog.turns) {
    assert.equal(s.turnId, turn.id);
    s = submitAttempt(s, { recognized: turn.subtitle, passed: true, weakLayers: [] });
    s = advance(dialog, s);
    assert.equal(s.phase, "contraparte", "el paciente contesta antes de seguir");
    s = counterpartDone(dialog, s);
  }
  assert.equal(s.phase, "fin");
  assert.equal(summarize(dialog, s).passed, 4);
  for (const id of dialog.turns.flatMap((t) => t.reply.signIds)) assert.ok(db.entries.some((e) => e.id === id), `${id} existe en el catálogo`);
});

test("progreso separado por papel", () => {
  const history = [
    { dialogId: "d", at: "2026-12-13", passed: 2, total: 4 },
    { dialogId: "d", role: "personal" as const, at: "2026-12-27", passed: 0, total: 4 },
    { dialogId: "d", role: "paciente" as const, at: "2026-12-27", passed: 3, total: 4 },
  ];
  assert.equal(bestResult(history, "d", "paciente"), 0.75, "los registros viejos cuentan como paciente");
  assert.equal(bestResult(history, "d", "personal"), 0);
  assert.equal(bestResult(history, "otro", "personal"), null);
  assert.equal(otherRole("personal"), "paciente");
  assert.equal(otherRole("paciente"), "personal");
});

test("mazos y opciones de reconocimiento", () => {
  const db = createSeed();
  const urg = deckEntries(db.entries, "pkg_urgencias");
  assert.ok(urg.some((e) => e.id === "sgn_num_10"), "incluye señas que usan sus frases");
  assert.ok(!urg.some((e) => e.kind === "phrase"));
  assert.equal(buildDeck(db.entries, "pkg_deletreo").length, (27 + 8 + 28) * 2);
  const rand = rng(1);
  const target = urg.find((e) => e.category === "Sentimientos")!;
  const opts = recognitionOptions(target, urg, rand);
  assert.equal(opts.length, 4);
  assert.ok(opts.includes(target));
  assert.ok(opts.every((o) => o.category === "Sentimientos"));
  const few = recognitionOptions(target, [target, urg[20]], rand);
  assert.equal(few.length, 2);
  assert.deepEqual(shuffle([1, 2, 3], rng(3)).sort(), [1, 2, 3]);
});

import { HAND_EDGES } from "@signs/capture";
import { syntheticSign } from "../skeleton/synthetic.ts";

test("esqueleto sintético reproducible con índices de MediaPipe", () => {
  const a = syntheticSign("phr_urg_006", { brows: 1, frames: 30 });
  const b = syntheticSign("phr_urg_006", { brows: 1, frames: 30 });
  assert.equal(a.length, 30);
  assert.deepEqual(a[15], b[15]);
  assert.equal(a[15].pose?.length, 33);
  assert.equal(a[15].rightHand?.length, 21);
  assert.equal(a[0].rightHand, null, "empieza en pose neutra");
  assert.ok(Math.max(...HAND_EDGES.flat()) === 20);
  const qu = syntheticSign("phr_urg_001", { brows: -1, frames: 30 });
  const brow = (f: (typeof a)[number]) => f.face?.leftBrow[1][1] ?? 0;
  assert.ok(brow(qu[15]) > brow(a[15]), "cejas fruncidas más abajo que arriba");
});

import { describeAnswer, numberTokens } from "./answers.ts";

test("la respuesta del paciente encadena sus señas", () => {
  const [a, b] = createSeed().entries.filter((e) => e.kind === "sign");
  assert.equal(framesForSigns([a, b]).length, framesForEntry(a).length + framesForEntry(b).length);
});

test("respuestas reconocidas", () => {
  assert.deepEqual(describeAnswer("deletreo", "a-na"), { signs: "A · N · A", meaning: "ANA" });
  assert.deepEqual(describeAnswer("deletreo", "12"), { signs: "", meaning: "—" });
  assert.deepEqual(describeAnswer("numero", "34"), { signs: "TREINTA CUATRO", meaning: "34" });
  assert.deepEqual(describeAnswer("numero", "7"), { signs: "SIETE", meaning: "7" });
  assert.equal(describeAnswer("numero", "abc").meaning, "no es un número");
  assert.deepEqual(describeAnswer("parte_cuerpo", " pecho"), { signs: "PECHO", meaning: "PECHO" });
  assert.deepEqual(numberTokens(40), [40]);
  assert.deepEqual(numberTokens(15), [15]);
});

import { framesForEntry, framesForSigns } from "../skeleton/for-entry.ts";
import { formatDate, percent, seconds } from "../format.ts";

test("cuadros por entrada con caché y formato en español", () => {
  const db = createSeed();
  const siNo = db.entries.find((e) => e.id === "phr_urg_006")!;
  const sign = db.entries.find((e) => e.kind === "sign")!;
  assert.equal(framesForEntry(siNo), framesForEntry(siNo));
  assert.equal(framesForEntry(siNo).length, 120);
  assert.equal(framesForEntry(sign, "x").length, 75);
  assert.equal(framesForEntry(db.entries[0]).length, 120);
  assert.equal(seconds(1500), "1.5 s");
  assert.equal(percent(0.876), "88 %");
  assert.match(formatDate("2026-12-12T18:00:00.000Z"), /12 dic/);
});
