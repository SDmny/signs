import { test } from "node:test";
import assert from "node:assert/strict";
import {
  arbitrateSample,
  consentIsValid,
  eligibleForPackage,
  nextBetaVersion,
  qualityProblems,
  reviewSample,
  samplesForPackage,
  samplesToRetire,
  retireSample,
  submitSample,
  trimOf,
  trimProblem,
} from "./samples.ts";
import { can, canEnterStudio, capabilities } from "./permissions.ts";
import type { Consent, Review, Sample } from "./types.ts";

const consent: Consent = {
  id: "c1",
  profileId: "u1",
  textVersion: "1",
  scopes: { entrenamiento: true, publicacion_abierta: false, uso_comercial: false, video: false },
  signedAt: "2026-12-01",
  revokedAt: null,
};

function sample(over: Partial<Sample> = {}): Sample {
  return {
    id: "s1",
    entryId: "e1",
    variantId: "v1",
    signerId: "u1",
    consentId: "c1",
    provenance: "demo",
    state: "borrador",
    createdAt: "2026-12-01",
    quality: { fps: 30, leftHand: 0.9, rightHand: 0.95, face: 0.99, durationMs: 4000, sizeKb: 120 },
    path: "p",
    sha256: "x",
    trim: null,
    ...over,
  };
}

function review(over: Partial<Review>): Review {
  return {
    id: "r",
    sampleId: "s1",
    reviewerId: "u2",
    reviewerType: "interprete",
    scores: { configuracion: 5, movimiento: 5, ubicacion: 5, no_manual: 5, naturalidad: 5 },
    decision: "aprobar",
    comment: "",
    createdAt: "2026-12-01",
    ...over,
  };
}

test("enviar: demo va a revisión y beta a validado por el autor", () => {
  assert.deepEqual(submitSample(sample(), consent, "derecha"), { ok: true, value: "en_revision" });
  assert.deepEqual(submitSample(sample({ provenance: "beta" }), consent, "derecha"), { ok: true, value: "validado_autor" });
});

test("enviar: exige borrador, consentimiento vigente y calidad", () => {
  assert.equal(submitSample(sample({ state: "validado" }), consent, "derecha").ok, false);
  assert.equal(submitSample(sample(), { ...consent, revokedAt: "2026-12-02" }, "derecha").ok, false);
  assert.equal(submitSample(sample(), undefined, "derecha").ok, false);
  const bad = sample({ quality: { fps: 12, leftHand: 0.3, rightHand: 0.5, face: 0.4, durationMs: 4000, sizeKb: 1 } });
  const r = submitSample(bad, consent, "derecha");
  assert.equal(r.ok, false);
  assert.equal(qualityProblems(bad, "derecha").length, 3);
  assert.equal(qualityProblems(bad, "izquierda").length, 3);
  assert.equal(consentIsValid({ ...consent, scopes: { ...consent.scopes, entrenamiento: false } }), false);
});

test("revisar: reglas de doble revisión y arbitraje", () => {
  const s = sample({ state: "en_revision" });
  const first = reviewSample(s, [], "u2", "interpreter_validator");
  assert.ok(first.ok);
  if (first.ok) {
    assert.equal(first.value.nextState("aprobar"), "en_revision");
    assert.equal(first.value.reviewerType, "interprete");
  }
  const second = reviewSample(s, [review({})], "u3", "deaf_validator");
  assert.ok(second.ok);
  if (second.ok) {
    assert.equal(second.value.nextState("aprobar"), "validado");
    assert.equal(second.value.nextState("rechazar"), "arbitraje");
  }
  const both = reviewSample(s, [review({ decision: "rechazar" })], "u3", "deaf_validator");
  if (both.ok) assert.equal(both.value.nextState("rechazar"), "rechazado");
});

test("revisar: impide revisar propias, repetir tipo, roles sin revisión o tomas fuera de revisión", () => {
  const s = sample({ state: "en_revision" });
  assert.equal(reviewSample(s, [], "u1", "interpreter_validator").ok, false);
  assert.equal(reviewSample(s, [review({})], "u9", "interpreter_validator").ok, false);
  assert.equal(reviewSample(s, [review({ reviewerType: "sordo" })], "u2", "interpreter_validator").ok, false);
  assert.equal(reviewSample(s, [], "u2", "curator").ok, false);
  assert.equal(reviewSample(sample(), [], "u2", "deaf_validator").ok, false);
});

test("arbitrar: solo Curador o Administrador y solo en arbitraje", () => {
  const s = sample({ state: "arbitraje" });
  assert.deepEqual(arbitrateSample(s, "curator", "aprobar"), { ok: true, value: "validado" });
  assert.deepEqual(arbitrateSample(s, "admin", "rechazar"), { ok: true, value: "rechazado" });
  assert.equal(arbitrateSample(s, "deaf_validator", "aprobar").ok, false);
  assert.equal(arbitrateSample(sample(), "curator", "aprobar").ok, false);
});

test("revocar y paquetes", () => {
  const list = [sample(), sample({ id: "s2", state: "retirado" }), sample({ id: "s3", consentId: "otro" })];
  assert.deepEqual(samplesToRetire(list, "c1"), ["s1"]);
  assert.equal(eligibleForPackage(sample({ state: "validado" }), "beta"), false);
  assert.equal(eligibleForPackage(sample({ provenance: "beta", state: "validado_autor" }), "beta"), true);
  assert.equal(eligibleForPackage(sample({ provenance: "beta", state: "validado_autor" }), "real"), false);
  assert.equal(eligibleForPackage(sample({ provenance: "real", state: "validado" }), "real"), true);
  assert.equal(eligibleForPackage(sample({ provenance: "beta", state: "borrador" }), "beta"), false);
});

test("tomas de un paquete: solo beta validadas, con consentimiento y sin la original de un recorte", () => {
  const beta = (id: string, over: Partial<Sample> = {}) => sample({ id, provenance: "beta", state: "validado_autor", ...over });
  const list = [
    beta("a"),
    beta("otra-entrada", { entryId: "e2" }),
    beta("sin-consentimiento", { consentId: "c2" }),
    sample({ id: "demo", state: "validado_autor" }),
    beta("c1"),
    beta("c2", { derivedFrom: "c1", state: "rechazado" }), // un recorte descartado, recortado otra vez
    beta("c3", { derivedFrom: "c2" }),
    beta("d1"),
    beta("d2", { derivedFrom: "d1", state: "borrador" }), // el recorte aún no se valida: vale la original
  ];
  assert.deepEqual(samplesForPackage(list, [consent], new Set(["e1"])).map((s) => s.id), ["a", "c3", "d1"]);
});

test("versiones beta", () => {
  assert.equal(nextBetaVersion([]), "0.0.1-beta");
  assert.equal(nextBetaVersion([], "minor"), "0.1.0-beta");
  assert.equal(nextBetaVersion(["0.0.1-beta", "0.0.2-beta"]), "0.0.3-beta");
  assert.equal(nextBetaVersion(["0.0.2-beta", "0.1.0-beta"], "minor"), "0.2.0-beta");
  assert.equal(nextBetaVersion(["basura"]), "0.0.1-beta");
});

test("permisos de la matriz de la arquitectura", () => {
  assert.equal(can("admin", "audit.view"), true);
  assert.equal(can("curator", "audit.view"), false);
  assert.equal(can("admin", "sample.review"), false);
  assert.equal(can("deaf_validator", "sample.review"), true);
  assert.equal(can("student", "sample.record"), false);
  assert.ok(capabilities("student").includes("package.download"));
  assert.equal(canEnterStudio("student"), false);
  assert.equal(canEnterStudio("contributor"), true);
});

test("recorte: tramo válido, estados y original con recorte vigente", () => {
  const s = sample({ file: "equipo" });
  assert.equal(trimProblem(s, 500, 3500), null);
  assert.equal(trimProblem(sample({ state: "validado_autor", file: "nube" }), 0, 3500), null);
  assert.match(trimProblem(s, 0, 4000) ?? "", /Mueve/);
  for (const [a, b] of [[-1, 2000], [0, 4001], [1000, 1399], [Number.NaN, 2000]]) assert.match(trimProblem(s, a, b) ?? "", /0\.4 s/);
  for (const over of [{ file: "falta" }, { state: "rechazado" }, { state: "retirado" }] as Partial<Sample>[]) assert.match(trimProblem(sample(over), 500, 3500) ?? "", /disponible/);
  const cut = sample({ id: "s2", derivedFrom: "s1" });
  assert.equal(trimOf([s, cut], "s1"), cut);
  assert.equal(trimOf([s, { ...cut, state: "rechazado" }], "s1"), undefined); // al descartar el recorte, la original vuelve a contar
});

test("retirar: solo tomas validadas por su autor", () => {
  assert.deepEqual(retireSample(sample({ state: "validado_autor" })), { ok: true, value: "retirado" });
  assert.equal(retireSample(sample({ state: "en_revision" })).ok, false);
});
