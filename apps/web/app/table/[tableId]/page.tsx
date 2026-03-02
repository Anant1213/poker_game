import { LiveTable } from "@/components/poker/live-table";

export default async function TablePage({
  params
}: {
  params: Promise<{ tableId: string }>;
}) {
  const { tableId } = await params;
  return <LiveTable tableId={tableId} />;
}
