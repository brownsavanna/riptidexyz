import { listOffers } from "@/lib/agentApi";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => listOffers(new URL(request.url), Date.now());
