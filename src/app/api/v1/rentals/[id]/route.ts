import { getRental } from "@/lib/agentApi";

export const GET = async (_request: Request, { params }: { params: Promise<{ id: string }> }) => getRental((await params).id, Date.now());
