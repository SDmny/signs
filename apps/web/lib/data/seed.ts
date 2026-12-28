/**
 * Datos de ejemplo de la beta. El catálogo es el real (frases-beta.md, versión
 * final del 2026-12-09); las tomas, revisiones y versiones son inventadas para
 * mostrar el flujo y se marcan como ejemplo en la interfaz.
 *
 * Todo se genera con una semilla fija para que la demo se vea igual cada vez.
 */
import type {
  AuditEvent,
  Consent,
  Dialog,
  Entry,
  Invitation,
  Package,
  PackageVersion,
  Profile,
  Review,
  RubricDimension,
  Sample,
  SampleState,
  Variant,
} from "../domain/types.ts";

export const BETA_REGION = "MX-BETA";

export interface Db {
  profiles: Profile[];
  invitations: (Invitation & { code: string })[];
  packages: Package[];
  entries: Entry[];
  variants: Variant[];
  samples: Sample[];
  reviews: Review[];
  consents: Consent[];
  packageVersions: PackageVersion[];
  audit: AuditEvent[];
  dialogs: Dialog[];
}

/** Generador con semilla (mulberry32), el mismo de PC-03. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PKG_URG = "pkg_urgencias";
const PKG_DEL = "pkg_deletreo";

const packages: Package[] = [
  {
    id: PKG_URG,
    name: "Urgencias y primer contacto",
    category: "Salud",
    description: "Diez preguntas del día a día y de una cita médica, con su vocabulario.",
    studentProfiles: ["paramedico", "recepcion", "trabajo_social"],
  },
  {
    id: PKG_DEL,
    name: "Deletreo y números",
    category: "Base",
    description: "Alfabeto manual de 27 letras, letras dobles y números. Lo reutiliza cualquier frase.",
    studentProfiles: ["paramedico", "recepcion", "trabajo_social"],
  },
];

function sign(id: string, gloss: string, spanish: string, category: string, packageId = PKG_URG, targetTakes = 30): Entry {
  return { id, kind: "sign", packageId, gloss, spanish, category, nonManual: [], notes: "", signIds: [], targetTakes };
}

const vocab: Entry[] = [
  ...[
    ["BIEN", "Bien"],
    ["MAL", "Mal"],
    ["CANSADO", "Cansado"],
    ["TRISTE", "Triste"],
    ["CONTENTO", "Contento"],
    ["ENOJADO", "Enojado"],
    ["PREOCUPADO", "Preocupado"],
    ["NERVIOSO", "Nervioso"],
  ].map(([g, s]) => sign(`sgn_sen_${g.toLowerCase()}`, g, s, "Sentimientos")),
  ...[
    ["CABEZA", "Cabeza"],
    ["GARGANTA", "Garganta"],
    ["PECHO", "Pecho"],
    ["ESTÓMAGO", "Estómago"],
    ["ESPALDA", "Espalda"],
    ["BRAZO", "Brazo"],
    ["PIERNA", "Pierna"],
  ].map(([g, s]) => sign(`sgn_cue_${slug(g)}`, g, s, "Partes del cuerpo")),
  ...[
    ["DOLOR", "Dolor"],
    ["FIEBRE", "Fiebre"],
    ["TOS", "Tos"],
    ["MAREO", "Mareo"],
    ["VÓMITO", "Vómito"],
  ].map(([g, s]) => sign(`sgn_sin_${slug(g)}`, g, s, "Síntomas")),
  ...[
    ["SÍ", "Sí"],
    ["NO", "No"],
    ["NO-SABER", "No sé"],
    ["NADA", "Nada"],
  ].map(([g, s]) => sign(`sgn_res_${slug(g)}`, g, s, "Respuestas")),
  ...[
    ["HORA", "Hora"],
    ["DÍA", "Día"],
    ["SEMANA", "Semana"],
    ["MES", "Mes"],
    ["AÑO", "Año"],
    ["AYER", "Ayer"],
    ["HOY", "Hoy"],
  ].map(([g, s]) => sign(`sgn_tie_${slug(g)}`, g, s, "Tiempo")),
  ...[
    ["DESAYUNO", "Desayuno"],
    ["COMIDA", "Comida"],
    ["CENA", "Cena"],
    ["AGUA", "Agua"],
    ["PAN", "Pan"],
    ["FRUTA", "Fruta"],
  ].map(([g, s]) => sign(`sgn_com_${slug(g)}`, g, s, "Comida")),
];

export const LETTERS = "ABCDEFGHIJKLMNÑOPQRSTUVWXYZ".split("");
export const DOUBLE_LETTERS = ["L", "R", "C", "E", "O", "N", "S", "Z"];
export const NUMBERS = [...Array.from({ length: 20 }, (_, i) => i), 20, 30, 40, 50, 60, 70, 80, 90];

const spelling: Entry[] = [
  ...LETTERS.map((l) => sign(`sgn_let_${slug(l)}`, l, `Letra ${l}`, "Alfabeto manual", PKG_DEL, 20)),
  ...DOUBLE_LETTERS.map((l) => sign(`sgn_dbl_${slug(l)}`, `${l}${l}`, `Letra doble ${l}${l}`, "Letras dobles", PKG_DEL, 20)),
  ...NUMBERS.map((n) => sign(`sgn_num_${n}`, String(n), `Número ${n}`, "Números", PKG_DEL, 20)),
  { ...sign("sgn_otra_cosa", "OTRA-COSA", "Movimientos sin significado", "Otra cosa", PKG_DEL, 60), notes: "Clase de rechazo del reconocedor." },
];

function phrase(
  n: number,
  spanish: string,
  gloss: string,
  nonManual: Entry["nonManual"],
  answerType: Entry["answerType"],
  signIds: string[],
): Entry {
  return {
    id: `phr_urg_${String(n).padStart(3, "0")}`,
    kind: "phrase",
    packageId: PKG_URG,
    gloss,
    spanish,
    category: n <= 2 ? "Datos personales" : n === 3 ? "Sentimientos" : n === 10 ? "Día a día" : "Médicas",
    nonManual,
    answerType,
    notes: "",
    signIds,
    targetTakes: 30,
  };
}

const phrases: Entry[] = [
  phrase(1, "¿Cuál es tu nombre?", "TU NOMBRE ¿CUÁL?", ["pregunta_qu"], "deletreo", []),
  phrase(2, "¿Cuántos años tienes?", "TU EDAD CUÁNTOS", ["pregunta_qu"], "numero", []),
  phrase(3, "¿Cómo te sientes?", "TÚ SENTIR CÓMO", ["pregunta_qu"], "sentimiento", []),
  phrase(4, "¿Dónde te duele?", "TÚ DOLOR DÓNDE", ["pregunta_qu"], "parte_cuerpo", ["sgn_sin_dolor"]),
  phrase(5, "¿Desde cuándo te sientes así?", "TÚ SENTIR ASÍ DESDE-CUÁNDO", ["pregunta_qu"], "tiempo", []),
  phrase(6, "¿Tienes fiebre?", "TÚ FIEBRE TENER", ["pregunta_si_no"], "si_no", ["sgn_sin_fiebre"]),
  phrase(7, "¿Tomas algún medicamento?", "TÚ MEDICINA TOMAR", ["pregunta_si_no"], "si_no", []),
  phrase(8, "¿Eres alérgico a algo?", "TÚ ALERGIA TENER", ["pregunta_si_no"], "si_no", []),
  phrase(9, "Del 1 al 10, ¿cuánto te duele?", "DOLOR UNO HASTA DIEZ CUÁNTO", ["pregunta_qu"], "numero", [
    "sgn_sin_dolor",
    "sgn_num_1",
    "sgn_num_10",
  ]),
  phrase(10, "¿Qué comiste hoy?", "HOY TÚ COMER QUÉ", ["pregunta_qu"], "comida", ["sgn_tie_hoy"]),
];

export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/ñ/g, "nn")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_");
}

const profiles: Profile[] = [
  {
    id: "u_autor",
    displayName: "Autor de la beta",
    role: "admin",
    signerProfile: "autor_beta",
    region: BETA_REGION,
    dominantHand: "derecha",
    isDemo: false,
    email: "autor@beta.local",
    active: true,
    institution: "Beta",
  },
  demo("u_curador", "Curador demo", "curator", "interprete"),
  demo("u_interprete", "Intérprete demo", "interpreter_validator", "interprete"),
  demo("u_sordo", "Validador sordo demo", "deaf_validator", "sordo"),
  demo("u_contrib", "Contribuidor demo", "contributor", "aprendiz"),
  demo("u_estudiante", "Estudiante demo", "student", "aprendiz"),
];

function demo(id: string, displayName: string, role: Profile["role"], signerProfile: Profile["signerProfile"]): Profile {
  return {
    id,
    displayName,
    role,
    signerProfile,
    region: BETA_REGION,
    dominantHand: "derecha",
    isDemo: true,
    email: `${id.slice(2)}@demo.local`,
    active: true,
    institution: "Institución de ejemplo",
  };
}

const consents: Consent[] = profiles
  .filter((p) => p.role !== "student")
  .map((p) => ({
    id: `con_${p.id.slice(2)}`,
    profileId: p.id,
    textVersion: "1.0-beta",
    scopes: { entrenamiento: true, publicacion_abierta: p.id === "u_autor", uso_comercial: false, video: p.id === "u_autor" },
    signedAt: "2026-12-08T17:00:00.000Z",
    revokedAt: null,
  }));

const RUBRIC: RubricDimension[] = ["configuracion", "movimiento", "ubicacion", "no_manual", "naturalidad"];

function buildSamples(entries: Entry[]) {
  const rand = rng(2026);
  const samples: Sample[] = [];
  const reviews: Review[] = [];
  let n = 0;
  const base = Date.parse("2026-12-09T16:00:00.000Z");

  const make = (entry: Entry, signerId: string, provenance: Sample["provenance"], state: SampleState): Sample => {
    n += 1;
    const id = `smp_${String(n).padStart(4, "0")}`;
    const durationMs = entry.kind === "phrase" ? 3500 + Math.round(rand() * 2500) : 1500 + Math.round(rand() * 1500);
    return {
      id,
      entryId: entry.id,
      variantId: `var_${entry.id}`,
      signerId,
      consentId: `con_${signerId.slice(2)}`,
      provenance,
      state,
      createdAt: new Date(base + n * 37 * 60_000).toISOString(),
      quality: {
        fps: 28 + Math.round(rand() * 2),
        leftHand: 0.82 + rand() * 0.18,
        rightHand: 0.9 + rand() * 0.1,
        face: 0.95 + rand() * 0.05,
        durationMs,
        sizeKb: Math.round(durationMs * 0.03),
      },
      path: `samples/${signerId}/${id}.lsm.json.gz`,
      sha256: Array.from({ length: 64 }, () => "0123456789abcdef"[Math.floor(rand() * 16)]).join(""),
      trim: null,
    };
  };

  const review = (sample: Sample, reviewerId: string, type: Review["reviewerType"], decision: Review["decision"], comment: string) => {
    const scores = Object.fromEntries(
      RUBRIC.map((d) => [d, decision === "aprobar" ? 4 + Math.round(rand()) : 2 + Math.round(rand())]),
    ) as Review["scores"];
    reviews.push({
      id: `rev_${reviews.length + 1}`,
      sampleId: sample.id,
      reviewerId,
      reviewerType: type,
      scores,
      decision,
      comment,
      createdAt: new Date(Date.parse(sample.createdAt) + 3 * 3600_000).toISOString(),
    });
  };

  // Tomas de ejemplo del autor (beta): algunas frases y letras ya "grabadas".
  const progress: Record<string, number> = {
    phr_urg_001: 12,
    phr_urg_002: 8,
    phr_urg_003: 30,
    phr_urg_004: 5,
    phr_urg_006: 30,
    sgn_let_a: 20,
    sgn_let_b: 20,
    sgn_let_c: 14,
    sgn_num_1: 20,
    sgn_num_2: 9,
    sgn_sin_dolor: 6,
  };
  for (const entry of entries) {
    const count = progress[entry.id] ?? 0;
    for (let i = 0; i < count; i++) samples.push(make(entry, "u_autor", "beta", i < count - 2 ? "validado_autor" : "borrador"));
  }

  // Tomas demo para mostrar la doble revisión (nunca entran a un paquete).
  const byId = new Map(entries.map((e) => [e.id, e]));
  const e = (id: string) => byId.get(id) as Entry;
  const pending = [make(e("phr_urg_001"), "u_contrib", "demo", "en_revision"), make(e("phr_urg_006"), "u_contrib", "demo", "en_revision")];
  const halfReviewed = make(e("phr_urg_003"), "u_contrib", "demo", "en_revision");
  review(halfReviewed, "u_interprete", "interprete", "aprobar", "Clara y con buena expresión.");
  const disputed = make(e("phr_urg_004"), "u_contrib", "demo", "arbitraje");
  review(disputed, "u_interprete", "interprete", "aprobar", "Bien en general.");
  review(disputed, "u_sordo", "sordo", "rechazar", "DÓNDE va con cejas fruncidas; aquí casi no se ven.");
  const approved = make(e("phr_urg_002"), "u_contrib", "demo", "validado");
  review(approved, "u_interprete", "interprete", "aprobar", "Correcta.");
  review(approved, "u_sordo", "sordo", "aprobar", "Natural.");
  const rejected = make(e("sgn_sin_fiebre"), "u_contrib", "demo", "rechazado");
  review(rejected, "u_interprete", "interprete", "rechazar", "La mano sale del cuadro.");
  review(rejected, "u_sordo", "sordo", "rechazar", "No se entiende el movimiento.");
  const draft = make(e("phr_urg_009"), "u_contrib", "demo", "borrador");
  samples.push(...pending, halfReviewed, disputed, approved, rejected, draft);

  return { samples, reviews };
}

const urgDialog: Dialog = {
  id: "dlg_urgencias_1",
  packageId: PKG_URG,
  title: "Primer contacto en urgencias",
  description: "Una persona sorda llega a urgencias. La conversación pasa por su nombre, su edad, dónde le duele y cuánto.",
  profiles: ["paramedico", "recepcion", "trabajo_social"],
  turns: [
    {
      id: "t1",
      promptEntryId: "phr_urg_001",
      subtitle: "¿Cuál es tu nombre?",
      answer: "deletreo",
      hint: "Deletrea despacio, una letra a la vez, sin bajar la mano entre letras.",
      reply: { subtitle: "Ana", signIds: ["sgn_let_a", "sgn_let_n", "sgn_let_a"] },
      next: "t2",
    },
    {
      id: "t2",
      promptEntryId: "phr_urg_002",
      subtitle: "¿Cuántos años tienes?",
      answer: "numero",
      hint: "Desde el 20 puedes usar decena y unidad (TREINTA CUATRO) o dígitos (TRES CUATRO).",
      reply: { subtitle: "34 años", signIds: ["sgn_num_30", "sgn_num_4"] },
      next: "t3",
    },
    {
      id: "t3",
      promptEntryId: "phr_urg_004",
      subtitle: "¿Dónde te duele?",
      answer: "parte_cuerpo",
      hint: "Seña la parte del cuerpo o señálala en ti.",
      reply: { subtitle: "El estómago", signIds: ["sgn_cue_estomago"] },
      next: "t4",
    },
    {
      id: "t4",
      promptEntryId: "phr_urg_009",
      subtitle: "Del 1 al 10, ¿cuánto te duele?",
      answer: "numero",
      hint: "Responde con un solo número del 1 al 10.",
      reply: { subtitle: "7", signIds: ["sgn_num_7"] },
      next: null,
    },
  ],
};

export function createSeed(): Db {
  const entries = [...phrases, ...vocab, ...spelling];
  const variants: Variant[] = entries.map((e) => ({
    id: `var_${e.id}`,
    entryId: e.id,
    region: BETA_REGION,
    masterVideo: ["phr_urg_001", "phr_urg_003", "phr_urg_006"].includes(e.id) ? `master/${e.id}.mp4` : null,
  }));
  const { samples, reviews } = buildSamples(entries);
  const firstVersionSamples = samples.filter((s) => s.provenance === "beta" && s.state === "validado_autor" && s.entryId.startsWith("sgn_let_")).map((s) => s.id);
  const packageVersions: PackageVersion[] = [
    {
      id: "pv_1",
      packageId: PKG_DEL,
      version: "0.0.1-beta",
      normVersion: 1,
      notes: "Primera versión de prueba: letras A, B y C.",
      publishedBy: "u_autor",
      publishedAt: "2026-12-11T18:00:00.000Z",
      sampleIds: firstVersionSamples,
      manifestSha256: "9f2c4e1ab07d3c55e8f1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f7",
    },
  ];
  const audit: AuditEvent[] = [
    { id: "a1", actorId: "u_autor", action: "consent.sign", entity: "con_autor", detail: "Consentimiento 1.0-beta firmado", at: "2026-12-08T17:00:00.000Z" },
    { id: "a2", actorId: "u_autor", action: "account.invite", entity: "u_curador", detail: "Invitó a Curador demo como Curador", at: "2026-12-08T17:10:00.000Z" },
    { id: "a3", actorId: "u_autor", action: "account.invite", entity: "u_interprete", detail: "Invitó a Intérprete demo", at: "2026-12-08T17:11:00.000Z" },
    { id: "a4", actorId: "u_autor", action: "account.invite", entity: "u_sordo", detail: "Invitó a Validador sordo demo", at: "2026-12-08T17:12:00.000Z" },
    { id: "a5", actorId: "u_interprete", action: "sample.review", entity: "toma demo", detail: "Aprobó una toma de ¿Dónde te duele?", at: "2026-12-10T12:00:00.000Z" },
    { id: "a6", actorId: "u_sordo", action: "sample.review", entity: "toma demo", detail: "Rechazó una toma de ¿Dónde te duele?: pasa a Arbitraje", at: "2026-12-10T12:30:00.000Z" },
    { id: "a7", actorId: "u_autor", action: "package.publish", entity: "pv_1", detail: "Publicó Deletreo y números 0.0.1-beta", at: "2026-12-11T18:00:00.000Z" },
  ];
  return { profiles, invitations: [], packages, entries, variants, samples, reviews, consents, packageVersions, audit, dialogs: [urgDialog] };
}
