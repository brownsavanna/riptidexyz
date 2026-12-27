import { handle } from "@/server/app";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const answer = (request: Request) => handle(request, Date.now());
export { answer as GET, answer as POST, answer as OPTIONS, answer as PUT, answer as PATCH, answer as DELETE };
