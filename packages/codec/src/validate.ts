/**
 * Validador del esquema 1.1.0 con Ajv (JSON Schema 2020-12). El de Python
 * (`ml/lsm_ml/schema.py`) lee los mismos archivos de `@signs/schema/json`.
 */
import { Ajv2020, type ErrorObject } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import { modelSchema, packageSchema, sampleSchema } from "@signs/schema";

// ajv-formats se publica como CommonJS: según quién lo importe, la función llega directa o en `default`.
const addFormats = ((addFormatsModule as unknown as { default?: unknown }).default ?? addFormatsModule) as (ajv: Ajv2020) => Ajv2020;

// strictTypes apagado: los if/then del esquema repiten "properties" sin "type", que es JSON Schema válido.
const ajv = new Ajv2020({ allErrors: true, strict: true, strictTypes: false, strictRequired: false });
addFormats(ajv);

const validators = {
  sample: ajv.compile(sampleSchema),
  package: ajv.compile(packageSchema),
  model: ajv.compile(modelSchema),
};

export type SchemaName = keyof typeof validators;

export interface ValidationResult {
  valid: boolean;
  /** Un renglón por error, con la ruta del campo: "/capture: falta la propiedad device". */
  errors: string[];
}

function describe(e: ErrorObject): string {
  const where = e.instancePath || "/";
  if (e.keyword === "required") return `${where}: falta ${(e.params as { missingProperty: string }).missingProperty}`;
  return `${where}: ${e.message ?? e.keyword}`;
}

export function validate(name: SchemaName, doc: unknown): ValidationResult {
  const check = validators[name];
  const valid = check(doc);
  return { valid, errors: valid ? [] : (check.errors ?? []).filter((e) => e.keyword !== "if").map(describe) };
}

/** Lanza un error legible si el documento no cumple el esquema. */
export function assertValid(name: SchemaName, doc: unknown): void {
  const { valid, errors } = validate(name, doc);
  if (!valid) throw new Error(`No cumple el esquema ${name} 1.1.0:\n- ${errors.join("\n- ")}`);
}
