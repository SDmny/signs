import { EntryDetail } from "@/components/studio/entry-detail";
import { WithParam } from "@/components/ui/route-param";

export default function EntryPage({ params }: PageProps<"/studio/frases/[id]">) {
  return <WithParam params={params}>{({ id }) => <EntryDetail id={id} />}</WithParam>;
}
