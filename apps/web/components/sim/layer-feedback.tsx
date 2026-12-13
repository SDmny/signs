import { LAYER_LABEL, type LayerFeedback } from "@/lib/sim/feedback.ts";

const LAYER_COLOR = { manos: "#d97706", trayectoria: "#0284c7", rostro: "#c026d3" };
const LEVEL = {
  verde: { box: "bg-emerald-50 ring-emerald-300", text: "Bien", icon: "✓" },
  amarillo: { box: "bg-amber-50 ring-amber-300", text: "Casi", icon: "!" },
  rojo: { box: "bg-rose-50 ring-rose-300", text: "Corregir", icon: "✕" },
};
const DOT = { verde: "bg-emerald-600", amarillo: "bg-amber-500", rojo: "bg-rose-600" };

/** Retroalimentación por capa: cada capa con su color fijo y un semáforo. */
export function LayerFeedbackList({ feedback }: { feedback: LayerFeedback[] }) {
  return (
    <ul className="flex flex-col gap-2" aria-label="Retroalimentación por capa">
      {feedback.map((f) => (
        <li key={f.layer} className={`flex items-start gap-3 rounded-xl p-3 ring-1 ${LEVEL[f.level].box}`}>
          <span aria-hidden className={`grid size-7 shrink-0 place-items-center rounded-full font-bold text-white ${DOT[f.level]}`}>{LEVEL[f.level].icon}</span>
          <span className="flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-bold" style={{ color: LAYER_COLOR[f.layer] }}>{LAYER_LABEL[f.layer]}</span>
              <span className="text-sm font-semibold text-slate-700">{LEVEL[f.level].text} · {Math.round(f.score * 100)} %</span>
            </span>
            <span className="block text-slate-800">{f.message}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
