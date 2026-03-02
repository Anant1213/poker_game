import { HandReplay } from "@/components/poker/hand-replay";

export default async function HandReplayPage({
  params
}: {
  params: Promise<{ handId: string }>;
}) {
  const { handId } = await params;
  return <HandReplay handId={handId} />;
}
