import { Card } from "@/components/ui/primitives";
import { CAPABILITIES, CAPABILITY_LABEL, permissionText, ROLE_LABEL, ROLES } from "@/lib/domain/permissions.ts";

/** Solo de consulta: los permisos los aplica la base de datos. */
export function RoleMatrix() {
  return (
    <>
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left">
          <thead className="bg-slate-50 text-sm text-slate-600">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">Acción</th>
              {ROLES.map((r) => <th key={r} scope="col" className="px-4 py-3 font-semibold">{ROLE_LABEL[r]}</th>)}
            </tr>
          </thead>
          <tbody>
            {CAPABILITIES.map((c) => (
              <tr key={c} className="border-t border-slate-200">
                <th scope="row" className="px-4 py-3 font-semibold">{CAPABILITY_LABEL[c]}</th>
                {ROLES.map((r) => {
                  const text = permissionText(r, c);
                  return <td key={r} className={`px-4 py-3 ${text === "Sí" ? "font-bold text-teal-800" : "text-slate-600"}`}>{text}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="mt-3 text-slate-700">Nadie puede revisar sus propias tomas, tampoco quien administra. Las cuentas demo solo ven y crean tomas demo.</p>
    </>
  );
}
