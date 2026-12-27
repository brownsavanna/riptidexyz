import { createRental } from "@/lib/agentApi";

export const POST = (request: Request) => createRental(request, Date.now());
