import { ReviewSample } from "@/components/studio/review-sample";
import { WithParam } from "@/components/ui/route-param";

export default function ReviewPage({ params }: PageProps<"/studio/revision/[id]">) {
  return <WithParam params={params}>{({ id }) => <ReviewSample id={id} />}</WithParam>;
}
