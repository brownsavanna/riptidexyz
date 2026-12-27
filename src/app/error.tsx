"use client";

import { PageTitle } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <>
      <PageTitle title="Something went wrong">This page could not be shown. Nothing in your wallet has changed.</PageTitle>
      <button type="button" className="btn btn-primary" onClick={reset}>Try again</button>
    </>
  );
}
