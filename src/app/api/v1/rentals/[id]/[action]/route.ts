import { changeRental } from "@/lib/agentApi";

export const POST = async (_request: Request, { params }: { params: Promise<{ id: string; action: string }> }) => {
  const { id, action } = await params;
  return changeRental(id, action, Date.now());
};
