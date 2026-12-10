/** PC-04 · Las entradas de la prueba (las mismas que `ml/lsm_pc04/synthetic.py`). Grabar no necesita el modelo. */
export const LABELS = ["phr_urg_001", "phr_urg_003", "phr_urg_006", "other"] as const;
export const GLOSSES: Record<string, string> = {
  phr_urg_001: "TU NOMBRE CUÁL",
  phr_urg_003: "TÚ SENTIR CÓMO",
  phr_urg_006: "TÚ FIEBRE TENER",
  other: "OTRA-COSA",
};
