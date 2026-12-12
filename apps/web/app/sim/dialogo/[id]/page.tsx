import { DialogRunner } from "@/components/sim/dialog-runner";
import { WithParam } from "@/components/ui/route-param";

export default function DialogPage({ params }: PageProps<"/sim/dialogo/[id]">) {
  return <WithParam params={params}>{({ id }) => <DialogRunner id={id} />}</WithParam>;
}
