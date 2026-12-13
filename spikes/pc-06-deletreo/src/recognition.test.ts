/**
 * Pruebas de punta a punta con datos inventados: entrenar, evaluar, decodificar
 * palabras y números, y armar el reporte. Se entrena una sola vez para todo el archivo.
 */
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { Decoder, decodeFrames } from "./decoder.ts";
import { classifier, editDistance, evaluateModel, percentile, suggestThreshold, trainAndEvaluate, wordTest, type Evaluation } from "./evaluate.ts";
import type { Mlp } from "./mlp.ts";
import { attemptCorrect, buildReport, compactMatrix } from "./report.ts";
import { synthDataset, synthFrames, synthSegment } from "./synthetic.ts";
import { allowedClasses, CLASSES, entryById, ENTRIES } from "./vocab.ts";
import { describeVerification, verifyFrames } from "./verify.ts";

const IDS = ["S", "A", "L", "M", "Z", "J", "B", "doble:L", "doble:S", "3", "1", "30", "12"];
let model: Mlp;
let evaluation: Evaluation;
const ds = synthDataset(5, ENTRIES.filter((e) => IDS.includes(e.id)));

before(async () => {
  const epochs: number[] = [];
  ({ model, evaluation } = await trainAndEvaluate(ds, { train: { epochs: 12, onEpoch: (e) => void epochs.push(e) } }));
  assert.ok(epochs.length >= 24, "entrena dos veces: para evaluar y el modelo final");
});

test("con repeticiones no vistas reconoce letras y números", () => {
  assert.match(evaluation.how, /ronda 2/);
  assert.equal(evaluation.testSegments, IDS.length * 5);
  const l = evaluation.byMode.deletreo!;
  const n = evaluation.byMode.numero!;
  assert.equal(l.correct, l.segments);
  assert.equal(n.correct, n.segments);
  assert.deepEqual(l.confusions, []);
  assert.equal(evaluation.sequence.letras.exact, evaluation.sequence.letras.segments);
  assert.equal(evaluation.sequence.dobles.exact, evaluation.sequence.dobles.segments);
  assert.equal(evaluation.sequence.numeros.exact, evaluation.sequence.numeros.segments);
});

test("el umbral de doble queda entre el arrastre de una sencilla y el de una doble", () => {
  const { singles, doubles, suggested } = evaluation.lateral;
  assert.ok(singles.length > 0 && doubles.length > 0);
  assert.ok(suggested! > percentile(singles, 95) && suggested! < percentile(doubles, 5));
  assert.equal(suggestThreshold([], [1]), null);
  assert.ok(Number.isNaN(percentile([], 50)));
});

test("deletrea una palabra con dobles grabadas y no grabadas (MM) sin bajar la mano", () => {
  const frames = synthFrames(
    [
      { label: "S", holdMs: 450 },
      { label: "A", holdMs: 450 },
      { label: "L", holdMs: 900, double: true },
      { label: "Z", holdMs: 700 },
      { label: "M", holdMs: 900, double: true },
      { label: "A", holdMs: 450 },
    ],
    99,
  );
  const d = decodeFrames(frames, classifier(model, "deletreo"));
  assert.equal(d.text(), "SALLZMMA");
  assert.ok(d.tokens.every((t) => t.latencyMs >= 150 && t.latencyMs < 700));
  assert.equal(d.tokens.filter((t) => t.double).length, 2);
});

test("la misma letra solo se repite si la mano sale del cuadro", () => {
  const sostenida = synthFrames([{ label: "A", holdMs: 1500 }], 5);
  assert.equal(decodeFrames(sostenida, classifier(model, "deletreo")).text(), "A");
  const dos = [...synthFrames([{ label: "A", holdMs: 600 }], 6), ...synthFrames([{ label: "A", holdMs: 600 }], 7, 3000)];
  assert.equal(decodeFrames(dos, classifier(model, "deletreo")).text(), "AA");
});

test("un número de dos cifras se reconoce en sus dos formas", () => {
  const decena = synthFrames([{ label: "30", holdMs: 500 }, { label: "1", holdMs: 500 }], 8);
  const digitos = synthFrames([{ label: "3", holdMs: 500 }, { label: "1", holdMs: 500 }], 9);
  const a = decodeFrames(decena, classifier(model, "numero")).number();
  const b = decodeFrames(digitos, classifier(model, "numero")).number();
  assert.deepEqual(a, { ok: true, value: 31, form: "decena + unidad" });
  assert.deepEqual(b, { ok: true, value: 31, form: "dígitos seguidos" });
});

test("si el modelo duda, no acepta nada", () => {
  const unsure = () => new Float32Array(CLASSES.length).fill(1 / CLASSES.length);
  const d = new Decoder(unsure);
  for (const f of synthFrames([{ label: "A", holdMs: 900 }], 10)) assert.equal(d.push(f), null);
  assert.equal(d.text(), "");
  assert.deepEqual(d.number(), { ok: false, reason: "no se reconoció ninguna seña de número" });
});

test("evaluateModel ignora repeticiones de entradas desconocidas", () => {
  const r = evaluateModel(model, [{ entry: "??", round: 2, frames: synthSegment(entryById("A")!, 2, 1).frames }]);
  assert.deepEqual(r.byMode, {});
});

test("el reporte trae datos, exactitud, matriz e intentos", () => {
  const attempts = [
    { at: "", mode: "deletreo" as const, expected: "Sala", recognized: "SALA", fps: 12.3, letterLatencyMs: [310, 330], frames: [] },
    { at: "", mode: "numero" as const, expected: "31", recognized: "3 1", fps: 11, letterLatencyMs: [300], frames: [] },
    { at: "", mode: "numero" as const, expected: "31", recognized: "30 2", fps: 11, letterLatencyMs: [], frames: [] },
  ];
  assert.deepEqual(attempts.map(attemptCorrect), [true, true, false]);
  const text = buildReport({ browser: "Chrome", gpu: "Intel UHD", delegate: "GPU", liveFps: 14.2, inferenceMs: 0.4 }, { ...ds, attempts }, evaluation);
  for (const s of ["### Datos", "Letras | 7 de 27", "Faltan:", "#### Letras: 100 %", "Sin confusiones.", "Deletreo: 1 de 1", "Números: 1 de 2", "14.2 fps"]) {
    assert.ok(text.includes(s), `falta "${s}" en el reporte`);
  }
  assert.ok(buildReport({ browser: "x", gpu: "y", delegate: "–", liveFps: null, inferenceMs: null }, ds, null).includes("Todavía no se entrena"));
});

test("la matriz compacta muestra solo las clases con errores", () => {
  const r = {
    segments: 4,
    correct: 2,
    perClass: {},
    confusions: [],
    matrix: { labels: ["A", "B", "C"], counts: [[1, 1, 0], [0, 1, 0], [0, 1, 0]] },
  };
  const rows = compactMatrix(r);
  assert.equal(rows[0], "| verdad \\ dijo | A | B | C |");
  assert.equal(rows.length, 5);
});

test("palabras armadas con repeticiones de prueba y distancia de edición", () => {
  assert.equal(evaluation.words, undefined, "con solo 7 letras no se arma ningún nombre de la lista");
  assert.equal(editDistance([..."SALA"], [..."SALA"]), 0);
  assert.equal(editDistance([..."CLA"], [..."HOLA"]), 2);
  assert.equal(editDistance([], [..."AB"]), 2);
  const r = wordTest(model, ds.segments.filter((s) => s.round === 2), {}, ["LAZ", "BAJA", "ÑU"], 2)!;
  assert.equal(r.words, 4);
  assert.ok(r.exact >= 3, `exactas ${r.exact}`);
  assert.ok(r.lettersOk <= r.letters);
  assert.equal(wordTest(model, [], {}, ["LA"]), undefined);
  const wrong = { ...r, exact: 0, examples: [{ expected: "LAZ", got: "LA" }] };
  const text = buildReport({ browser: "x", gpu: "y", delegate: "GPU", liveFps: 10, inferenceMs: 0.1 }, ds, { ...evaluation, words: wrong });
  assert.ok(text.includes('LAZ → "LA"'));
  assert.ok(text.includes("Palabras armadas"));
  assert.ok(text.includes("Verificando contra la palabra esperada"));
  assert.ok(r.verified >= 3 && r.unitsOk <= r.letters, `verificadas ${r.verified}`);
  assert.equal(r.swapped, 4);
  assert.ok(r.swappedAccepted <= 1, `letras cambiadas aceptadas ${r.swappedAccepted}`);
});

test("verificar contra lo esperado: da por buena la palabra correcta y señala la letra que no es", () => {
  const frames = synthFrames(
    [
      { label: "S", holdMs: 450 },
      { label: "A", holdMs: 450 },
      { label: "L", holdMs: 900, double: true },
      { label: "A", holdMs: 450 },
    ],
    41,
  );
  const letters = allowedClasses("deletreo");
  const ok = verifyFrames(frames, classifier(model, "deletreo"), "Salla", "deletreo", letters)!;
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.units.map((u) => u.expected), ["S", "A", "doble:L", "A"]);
  assert.ok(ok.units[2].lateral! > 0.8);
  assert.equal(describeVerification(ok), "4/4 ✅");

  const bad = verifyFrames(frames, classifier(model, "deletreo"), "SAMA", "deletreo", letters)!;
  assert.equal(bad.ok, false);
  assert.equal(bad.correct, 3);
  assert.equal(describeVerification(bad), "3/4 · M parece L");

  const noDrag = verifyFrames(synthFrames([{ label: "L", holdMs: 600 }], 42), classifier(model, "deletreo"), "LL", "deletreo", letters)!;
  assert.equal(describeVerification(noDrag), "0/1 · doble:L sin arrastre");
  assert.equal(verifyFrames(frames, classifier(model, "deletreo"), "123", "deletreo", letters), null);
  assert.equal(describeVerification(null), "–");
});

test("verificar un número acepta sus dos formas", () => {
  const numbers = allowedClasses("numero");
  for (const [poses, seed] of [[["30", "1"], 43], [["3", "1"], 44]] as const) {
    const frames = synthFrames(poses.map((label) => ({ label, holdMs: 500 })), seed);
    const v = verifyFrames(frames, classifier(model, "numero"), "31", "numero", numbers)!;
    assert.equal(v.ok, true, describeVerification(v));
    assert.deepEqual(v.units.map((u) => u.expected), [...poses]);
  }
  const wrong = verifyFrames(synthFrames([{ label: "12", holdMs: 500 }], 45), classifier(model, "numero"), "31", "numero", numbers)!;
  assert.equal(wrong.ok, false);
});

test("el reporte agrega la verificación de cada intento", () => {
  const attempts = [
    { at: "", mode: "deletreo" as const, expected: "Sala", recognized: "SAL", fps: 12, letterLatencyMs: [300], frames: [] },
    { at: "", mode: "deletreo" as const, expected: "", recognized: "A", fps: 12, letterLatencyMs: [300], frames: [] },
  ];
  const checks = [{ ok: true, correct: 4, total: 4, units: [] }, null];
  const text = buildReport({ browser: "x", gpu: "y", delegate: "GPU", liveFps: 10, inferenceMs: 0.1 }, { ...ds, attempts }, evaluation, checks);
  assert.ok(text.includes("| Verificación |"));
  assert.ok(text.includes("| 4/4 ✅ |"));
  assert.ok(text.includes("Deletreo: 0 de 2, verificados 1"));
});
