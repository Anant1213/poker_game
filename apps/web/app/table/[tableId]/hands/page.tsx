import { TableHands } from "@/components/poker/table-hands";

export default async function TableHandsPage({
  params
}: {
  params: Promise<{ tableId: string }>;
}) {
  const { tableId } = await params;
  return <TableHands tableId={tableId} />;
}
