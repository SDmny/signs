import { GuidedRecording } from "@/components/studio/guided-recording";
import { WithParam } from "@/components/ui/route-param";

export default function RecordPage({ params }: PageProps<"/studio/grabar/[id]">) {
  return <WithParam params={params}>{({ id }) => <GuidedRecording id={id} />}</WithParam>;
}
