import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DeployView } from "@/components/views/DeployView";

export const metadata: Metadata = { title: "Deploy the Vault", robots: { index: false } };
export const dynamic = "force-dynamic";

/** A setup tool for the project owner. Only `npm run deploy:page` switches it on, so the public website answers 404. */
export default function Page() {
  if (process.env.SHOW_DEPLOY_PAGE !== "1") notFound();
  return <DeployView />;
}
