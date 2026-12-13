import { SampleDetail } from "@/components/studio/sample-detail";
import { WithParam } from "@/components/ui/route-param";

export default function SamplePage({ params }: PageProps<"/studio/tomas/[id]">) {
  return <WithParam params={params}>{({ id }) => <SampleDetail id={id} />}</WithParam>;
}
