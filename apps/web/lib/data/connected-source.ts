/**
 * Fuente de datos con Supabase. La Historia 1.2 conecta el catálogo; lo demás (tomas,
 * revisiones, paquetes) sigue en los datos de ejemplo hasta que llegue su historia.
 *
 * Concepto: envuelve la fuente simulada y cambia solo su parte. Las pantallas siguen
 * leyendo `state.db` y no saben de dónde viene cada tabla.
 */
import { validateEntry, videoProblem } from "../domain/entry-rules.ts";
import type { Result } from "../domain/samples.ts";
import type { Entry } from "../domain/types.ts";
import type { Catalog } from "./catalog-rows.ts";
import type { CatalogStatus, DataSource, State } from "./mock-source.ts";

/** Lo que la fuente necesita de Supabase; en las pruebas se cambia por uno falso. */
export interface CatalogGateway {
  load(): Promise<Result<Catalog>>;
  save(entry: Entry, create: boolean): Promise<Result<null>>;
  /** Sube el archivo, lo liga a la variante y borra el anterior. Devuelve la ruta nueva. */
  uploadMasterVideo(variantId: string, previousPath: string | null, file: File, onProgress: (fraction: number) => void): Promise<Result<string>>;
  signedUrl(path: string): Promise<Result<string>>;
}

export const LOADING_CATALOG: CatalogStatus = { origin: "supabase", status: "loading" };

const fail = <T>(error: string): Result<T> => ({ ok: false, error });

export function createConnectedSource(base: DataSource, gateway: CatalogGateway): DataSource {
  let catalog: Catalog | null = null;
  let status = LOADING_CATALOG;
  const listeners = new Set<() => void>();

  const merge = (): State => {
    const state = base.getState();
    const db = catalog ? { ...state.db, packages: catalog.packages, entries: catalog.entries, variants: catalog.variants } : state.db;
    return { ...state, db, catalog: status };
  };
  // useSyncExternalStore pide el mismo objeto mientras nada cambie: se arma solo al cambiar algo.
  let state = merge();
  const refresh = () => {
    state = merge();
    for (const l of listeners) l();
  };
  base.subscribe(refresh);

  const setCatalog = (next: Catalog) => {
    catalog = next;
    status = { origin: "supabase", status: "ready", counts: next.counts };
    refresh();
  };

  const loadCatalog = async () => {
    // Al recargar se conserva lo que ya se ve; solo la primera carga muestra el esqueleto.
    if (!catalog && status.status !== "loading") {
      status = LOADING_CATALOG;
      refresh();
    }
    const result = await gateway.load();
    if (result.ok) setCatalog(result.value);
    else if (!catalog) {
      status = { origin: "supabase", status: "error", error: result.error };
      refresh();
    }
  };

  return {
    ...base,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    loadCatalog,

    async saveEntry(entry) {
      if (!catalog) return fail("El catálogo todavía no carga.");
      const problem = Object.values(validateEntry(entry))[0];
      if (problem) return fail(problem);
      const create = !catalog.entries.some((e) => e.id === entry.id);
      const result = await gateway.save(entry, create);
      if (!result.ok) return result;
      const entries = create ? [...catalog.entries, entry] : catalog.entries.map((e) => (e.id === entry.id ? entry : e));
      const variants = create ? [...catalog.variants, { id: `${entry.id}-v1`, entryId: entry.id, region: "MX-BETA", masterVideo: null }] : catalog.variants;
      setCatalog({ ...catalog, entries, variants });
      return { ok: true, value: entry };
    },

    async setMasterVideo(entryId, file, onProgress = () => {}) {
      const problem = videoProblem(file);
      if (problem) return fail(problem);
      const variant = catalog?.variants.find((v) => v.entryId === entryId);
      if (!variant) return fail("Esa entrada no tiene variante. Recarga el catálogo.");
      const result = await gateway.uploadMasterVideo(variant.id, variant.masterVideo, file, onProgress);
      if (!result.ok || !catalog) return result;
      setCatalog({ ...catalog, variants: catalog.variants.map((v) => (v.id === variant.id ? { ...v, masterVideo: result.value } : v)) });
      return result;
    },

    masterVideoUrl: (path) => gateway.signedUrl(path),
  };
}
