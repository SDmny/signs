import { StudySession } from "@/components/vocab/study-session";
import { WithParam } from "@/components/ui/route-param";

export default function DeckPage({ params }: PageProps<"/vocab/[mazo]">) {
  return <WithParam params={params}>{({ mazo }) => <StudySession packageId={mazo} />}</WithParam>;
}
