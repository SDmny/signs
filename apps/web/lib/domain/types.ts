/**
 * Tipos del dominio de la beta. Siguen las tablas de la arquitectura
 * (docs/initiative-beta-lsm/arch-spine-beta-lsm, "Tablas") para que, cuando la
 * Historia 1.1 conecte Supabase, las pantallas no cambien: solo la fuente de datos.
 *
 * Solo tipos y uniones de texto (sin enum) para que Node pueda correr las pruebas
 * quitando los tipos, sin compilar.
 */

export type Role =
  | "admin"
  | "curator"
  | "interpreter_validator"
  | "deaf_validator"
  | "contributor"
  | "student";

export type SampleState =
  | "borrador"
  | "en_revision"
  | "arbitraje"
  | "validado"
  | "validado_autor"
  | "rechazado"
  | "retirado";

export type Provenance = "beta" | "demo" | "real";

export type EntryKind = "phrase" | "sign";

/** Rasgo no manual que una frase exige (cejas, cabeza, boca). */
export type NonManual =
  | "pregunta_qu"
  | "pregunta_si_no"
  | "negacion"
  | "intensidad"
  | "inclinacion_cabeza"
  | "inclinacion_torso"
  | "mirada"
  | "gesto_boca";

/** Rasgo que se pide solo en una seña de la frase. */
export interface SegmentTrait {
  /** Posición de la seña en la glosa, desde 0. */
  segment: number;
  gloss: string;
  type: NonManual;
}

export type AnswerType =
  | "deletreo"
  | "numero"
  | "si_no"
  | "sentimiento"
  | "parte_cuerpo"
  | "tiempo"
  | "comida";

export type SignerProfile = "sordo" | "interprete" | "aprendiz" | "autor_beta";

export interface Profile {
  id: string;
  displayName: string;
  role: Role;
  signerProfile: SignerProfile;
  region: string;
  dominantHand: "derecha" | "izquierda";
  isDemo: boolean;
  /** Correo ficticio de la cuenta de demostración (nunca uno real). */
  email: string;
  active: boolean;
  /** De dónde viene la persona. Solo sirve para filtrar y contar (Historia 1.7). */
  institution: string | null;
}

/** Invitación que la persona todavía no usa. */
export interface Invitation {
  email: string;
  displayName: string;
  role: Role;
  signerProfile: SignerProfile;
  institution: string | null;
  isDemo: boolean;
  /** Hasta cuándo sirve su enlace; null si se creó con acceso directo a la base. */
  expiresAt: string | null;
}

export interface Package {
  id: string;
  name: string;
  category: string;
  description: string;
  /** Perfiles del simulador a los que aplica. */
  studentProfiles: StudentProfile[];
}

export interface Entry {
  id: string;
  kind: EntryKind;
  packageId: string;
  /** Glosa en mayúsculas, como se seña. */
  gloss: string;
  spanish: string;
  category: string;
  /** Rasgos obligatorios en toda la frase. */
  nonManual: NonManual[];
  /** Rasgos obligatorios solo en una seña. Ausente en datos guardados antes de la Historia 1.2. */
  segmentTraits?: SegmentTrait[];
  answerType?: AnswerType;
  notes: string;
  /** Señas sueltas que componen la frase, en orden (entry_signs). */
  signIds: string[];
  /** Tomas que se piden por entrada. */
  targetTakes: number;
}

export interface Variant {
  id: string;
  entryId: string;
  region: string;
  /** Ruta del video maestro en Storage; null si aún no se graba. */
  masterVideo: string | null;
}

export interface QualityMetrics {
  fps: number;
  /** Fracción de cuadros con cada mano detectada (0 a 1). */
  leftHand: number;
  rightHand: number;
  face: number;
  durationMs: number;
  sizeKb: number;
  /** Empezó o terminó con las manos arriba: la seña puede estar cortada. Solo en tomas grabadas. */
  startsHandsUp?: boolean;
  endsHandsUp?: boolean;
}

/** Dónde está el archivo de una toma grabada; «falta» es un borrador que se quedó en otro equipo (AD-11). */
export type TakeLocation = "equipo" | "nube" | "falta";

export interface Sample {
  id: string;
  entryId: string;
  variantId: string;
  signerId: string;
  consentId: string;
  provenance: Provenance;
  state: SampleState;
  createdAt: string;
  quality: QualityMetrics;
  path: string;
  sha256: string;
  /** Qué tramo de la original es este recorte, en ms; null si no es un recorte o si ya se leyó de la base. */
  trim: { startMs: number; endMs: number } | null;
  /** Toma de la que salió este recorte (Historia 1.5). */
  derivedFrom?: string;
  /** Solo en tomas grabadas de verdad (Historia 1.4); las de ejemplo no tienen archivo. */
  file?: TakeLocation;
  /** Falta registrarla en la base: no hubo conexión al terminar de extraerla. */
  unregistered?: boolean;
}

export type RubricDimension = "configuracion" | "movimiento" | "ubicacion" | "no_manual" | "naturalidad";

export type ReviewerType = "interprete" | "sordo";
export type Decision = "aprobar" | "rechazar";

export interface Review {
  id: string;
  sampleId: string;
  reviewerId: string;
  reviewerType: ReviewerType;
  scores: Record<RubricDimension, number>;
  decision: Decision;
  comment: string;
  createdAt: string;
}

export interface ConsentScopes {
  entrenamiento: boolean;
  publicacion_abierta: boolean;
  uso_comercial: boolean;
  video: boolean;
}

export interface Consent {
  id: string;
  profileId: string;
  textVersion: string;
  scopes: ConsentScopes;
  signedAt: string;
  revokedAt: string | null;
}

export interface PackageVersion {
  id: string;
  packageId: string;
  version: string;
  normVersion: number;
  notes: string;
  publishedBy: string;
  publishedAt: string;
  sampleIds: string[];
  manifestSha256: string;
}

export interface AuditEvent {
  id: string;
  actorId: string;
  action: string;
  entity: string;
  detail: string;
  at: string;
}

export type StudentProfile = "paramedico" | "recepcion" | "trabajo_social";

/** Papel que practica el estudiante: el personal pregunta, el paciente contesta. */
export type DialogRole = "personal" | "paciente";

/** Turno de un diálogo del simulador: una pregunta del personal y la respuesta del paciente. */
export interface DialogTurn {
  id: string;
  /** Pregunta del personal (entrada del catálogo). La seña el instructor o, si practica el papel de personal, el estudiante. */
  promptEntryId: string;
  /** La pregunta en español, como subtítulo. */
  subtitle: string;
  /** Qué se acepta como respuesta cuando el estudiante es el paciente. */
  answer: AnswerType | { entries: string[] };
  /** Indicación corta para contestar como paciente. */
  hint: string;
  /** Lo que contesta el paciente en video cuando el estudiante es el personal: señas del catálogo, en orden. */
  reply: { subtitle: string; signIds: string[] };
  next: string | null;
}

export interface Dialog {
  id: string;
  packageId: string;
  title: string;
  description: string;
  profiles: StudentProfile[];
  turns: DialogTurn[];
}
