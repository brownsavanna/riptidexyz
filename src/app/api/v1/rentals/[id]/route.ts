import { getRental } from "@/lib/agentApi";

export const GET = async (request: Request, { params }: { params: Promise<{ id: string }> }) => getRental((await params).id, Date.now(), request.headers);
