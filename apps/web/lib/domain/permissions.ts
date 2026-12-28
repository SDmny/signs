/**
 * Matriz de permisos de la arquitectura ("Matriz de permisos").
 * En la beta real los permisos los aplica la base (RLS); aquí solo deciden qué
 * muestra la interfaz. Nunca confíes en esto como seguridad: es la misma tabla
 * que la base, para que la pantalla no ofrezca botones que la base rechazaría.
 */
import type { Role } from "./types.ts";

export type Capability =
  | "accounts.manage"
  | "catalog.edit"
  | "sample.record"
  | "sample.view_others"
  | "sample.review"
  | "sample.arbitrate"
  | "package.publish"
  | "audit.view"
  | "package.download";

const MATRIX: Record<Role, readonly Capability[]> = {
  admin: [
    "accounts.manage",
    "catalog.edit",
    "sample.record",
    "sample.view_others",
    "sample.arbitrate",
    "package.publish",
    "audit.view",
    "package.download",
  ],
  curator: ["catalog.edit", "sample.record", "sample.view_others", "sample.arbitrate", "package.publish", "package.download"],
  interpreter_validator: ["sample.record", "sample.review", "package.download"],
  deaf_validator: ["sample.record", "sample.review", "package.download"],
  contributor: ["sample.record", "package.download"],
  student: ["package.download"],
};

export function can(role: Role, capability: Capability): boolean {
  return MATRIX[role].includes(capability);
}

export function capabilities(role: Role): readonly Capability[] {
  return MATRIX[role];
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Administrador",
  curator: "Curador",
  interpreter_validator: "Intérprete validador",
  deaf_validator: "Validador sordo",
  contributor: "Contribuidor",
  student: "Estudiante",
};

export const ROLE_DESCRIPTION: Record<Role, string> = {
  admin: "Invita cuentas, asigna roles y ve la bitácora.",
  curator: "Edita el catálogo, arbitra desacuerdos y publica paquetes.",
  interpreter_validator: "Revisa tomas ajenas con la rúbrica, desde la mirada del intérprete.",
  deaf_validator: "Revisa tomas ajenas con la rúbrica, desde la mirada de la comunidad sorda.",
  contributor: "Graba tomas propias después de firmar su consentimiento.",
  student: "Practica en el simulador y con tarjetas; no ve el Studio.",
};

export const ROLES: readonly Role[] = [
  "admin",
  "curator",
  "interpreter_validator",
  "deaf_validator",
  "contributor",
  "student",
];

/** A dónde llega cada quien al iniciar sesión: directo a su trabajo (Historia 1.7). */
export function homePath(role: Role | null): string {
  if (role === "student") return "/sim";
  if (role === "interpreter_validator" || role === "deaf_validator") return "/studio/revision";
  return "/studio";
}

/** Los renglones de la matriz, en palabras, para la pestaña «Qué puede cada rol» y para Mi cuenta. */
export const CAPABILITY_LABEL: Record<Capability, string> = {
  "accounts.manage": "Invitar, cambiar roles y desactivar",
  "catalog.edit": "Editar el catálogo de señas",
  "sample.record": "Grabar tomas propias",
  "sample.view_others": "Ver tomas de otras personas",
  "sample.review": "Revisar tomas con la rúbrica",
  "sample.arbitrate": "Arbitrar desacuerdos",
  "package.publish": "Publicar paquetes",
  "audit.view": "Ver la bitácora",
  "package.download": "Usar paquetes publicados y practicar",
};
export const CAPABILITIES = Object.keys(CAPABILITY_LABEL) as Capability[];

/** Lo que se lee en cada celda. Quien revisa ve tomas ajenas, pero solo las que le asignan. */
export function permissionText(role: Role, capability: Capability): "Sí" | "No" | "Solo su bandeja" {
  if (can(role, capability)) return "Sí";
  return capability === "sample.view_others" && can(role, "sample.review") ? "Solo su bandeja" : "No";
}

/** El Studio es para quien graba, revisa o administra; el estudiante no entra. */
export function canEnterStudio(role: Role): boolean {
  return role !== "student";
}
