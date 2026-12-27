import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Notice } from "@/components/ui";
import { DeployView } from "@/components/views/DeployView";

export const metadata: Metadata = { title: "Deploy the contracts", robots: { index: false } };
export const dynamic = "force-dynamic";

/** A setup tool for the project owner. Only `npm run deploy:page` switches it on, so the public website answers 404. */
export default function Page() {
  if (process.env.SHOW_DEPLOY_PAGE !== "1") notFound();
  return (
    <>
      <div className="mb-6 max-w-2xl">
        <Notice tone="warn">This page is for the project owner, on their own computer. Keep it switched off in production: never set SHOW_DEPLOY_PAGE on Vercel.</Notice>
      </div>
      <DeployView />
    </>
  );
}
