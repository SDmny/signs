import assert from "node:assert/strict";
import { test } from "node:test";
import {
  counts,
  DEFAULT_EXAMPLES,
  emptyDataset,
  examples,
  examplesFromSegment,
  readDataset,
  splice,
  splitBurst,
  splitTrainTest,
  writeDataset,
  type Segment,
} from "./dataset.ts";
import type { HandFrame } from "./hand.ts";
import { synthDataset, synthFrames, synthSegment } from "./synthetic.ts";
import { CLASSES, ENTRIES, entryById } from "./vocab.ts";

test("splitBurst corta una ráfaga en repeticiones y tolera huecos cortos de detección", () => {
  const a = synthFrames([{ label: "A", holdMs: 900 }], 1);
  const b = synthFrames([{ label: "A", holdMs: 900 }], 2, a.at(-1)!.t + 33);
  const frames: HandFrame[] = [...a, ...b];
  // Hueco de 2 cuadros (66 ms) en la primera repetición: no debe cortarla.
  frames[20] = { t: frames[20].t, lm: null };
  frames[21] = { t: frames[21].t, lm: null };
  // Un destello de mano de 3 cuadros: se descarta por corto.
  const blip: HandFrame[] = [0, 1, 2].map((i) => ({ t: b.at(-1)!.t + 400 + i * 33, lm: a[5].lm }));
  const reps = splitBurst([...frames, ...blip]);
  assert.equal(reps.length, 2);
  assert.equal(reps[0][0].t, 0);
  assert.ok(reps[0].some((f) => f.lm === null));
  assert.ok(reps.every((r) => r.at(-1)!.lm !== null));
});

test("de cada repetición salen ventanas con etiqueta y ventanas 'nada'", () => {
  const seg = synthSegment(entryById("doble:L")!, 1, 4);
  const ex = examplesFromSegment(seg);
  const label = CLASSES.indexOf("L");
  const none = CLASSES.indexOf("_");
  assert.equal(ex.filter((e) => e.y === label).length, 6);
  assert.equal(ex.filter((e) => e.y === none).length, 2);
  assert.deepEqual(examplesFromSegment({ entry: "desconocida", round: 1, frames: seg.frames }), []);
});

test("los empalmes juntan dos letras y etiquetan la segunda", () => {
  const x = synthSegment(entryById("A")!, 1, 1);
  const y = synthSegment(entryById("B")!, 1, 2);
  const sp = splice(x, y)!;
  assert.ok(sp.yStart > 0);
  const ts = sp.frames.map((f) => f.t);
  assert.deepEqual(ts, [...ts].sort((a, b) => a - b));
  const segs: Segment[] = ["A", "B", "C", "1", "2"].map((id, i) => synthSegment(entryById(id)!, 1, i));
  const all = examples(segs);
  const singles = segs.flatMap((s) => examplesFromSegment(s));
  assert.ok(all.length > singles.length);
});

test("ronda 1 entrena y ronda 2 evalúa; con una sola ronda, 1 de cada 4", () => {
  const ds = synthDataset(2, ENTRIES.slice(0, 3));
  const two = splitTrainTest(ds.segments);
  assert.equal(two.train.length, 6);
  assert.equal(two.test.length, 6);
  const one = splitTrainTest(synthDataset(4, ENTRIES.slice(0, 2)).segments.filter((s) => s.round === 1));
  assert.equal(one.test.length, 2);
  assert.equal(one.train.length, 6);
  assert.match(one.how, /optimista/);
});

test("el archivo .pc06.json.gz se vuelve a leer con error menor a 1e-4", async () => {
  const ds = synthDataset(1, ENTRIES.slice(0, 2));
  ds.attempts.push({
    at: "2026-12-09T00:00:00Z",
    mode: "deletreo",
    expected: "AB",
    recognized: "AB",
    fps: 12,
    letterLatencyMs: [300, 320],
    frames: synthFrames([{ label: "A", holdMs: 500 }], 3),
  });
  const bytes = await writeDataset(ds);
  const back = await readDataset(bytes);
  assert.equal(back.segments.length, ds.segments.length);
  assert.equal(back.attempts[0].expected, "AB");
  let err = 0;
  ds.segments.forEach((s, i) =>
    s.frames.forEach((f, j) => {
      const g = back.segments[i].frames[j];
      assert.equal(g.t, Math.round(f.t));
      f.lm?.forEach((v, k) => (err = Math.max(err, Math.abs(v - g.lm![k]))));
    }),
  );
  assert.ok(err <= 5e-5, `error ${err}`);
  assert.equal(back.attempts[0].frames.filter((f) => f.lm === null).length, ds.attempts[0].frames.filter((f) => f.lm === null).length);
  await assert.rejects(readDataset(await writeDataset(emptyDataset()).then(() => new Uint8Array([31, 139, 8, 0]))));
});

test("counts cuenta repeticiones por entrada y ronda", () => {
  const c = counts(synthDataset(3, ENTRIES.slice(0, 2)));
  assert.deepEqual(c.get("A"), [3, 3]);
});

test("girar la mano mantiene la muñeca, la distancia y z; los giros multiplican las ventanas", async () => {
  const { rotateHand, rotateSegment } = await import("./dataset.ts");
  const lm = [0.5, 0.5, 0, 0.6, 0.5, 0.01, 0.5, 0.4, -0.02];
  const r = rotateHand(lm, Math.PI / 2);
  assert.deepEqual(r.slice(0, 3), [0.5, 0.5, 0]);
  assert.ok(Math.abs(r[3] - 0.5) < 1e-12 && Math.abs(r[4] - 0.6) < 1e-12);
  assert.equal(r[5], 0.01);
  const seg = synthSegment(entryById("A")!, 1, 3);
  const rotated = rotateSegment({ ...seg, frames: [...seg.frames, { t: 99999, lm: null }] }, 0.1);
  assert.equal(rotated.frames.at(-1)!.lm, null);
  const plain = examples([seg], { ...DEFAULT_EXAMPLES, rotations: [], splices: 0 }).length;
  const more = examples([seg], { ...DEFAULT_EXAMPLES, splices: 0 }).length;
  assert.equal(more, plain * 3);
});
