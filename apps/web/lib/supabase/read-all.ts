/** La API entrega como máximo 1000 filas por consulta. */
const PAGE = 1000;

interface Page {
  data: unknown[] | null;
  error: { code?: string; message?: string } | null;
}

/** Junta todas las páginas de una consulta ordenada. Lanza el error de la base si una falla. */
export async function readAll<T>(page: (from: number, to: number) => PromiseLike<Page>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error) throw error;
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < PAGE) return rows;
  }
}
