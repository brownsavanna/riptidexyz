import Link from "next/link";
import { PageTitle } from "@/components/ui";

export default function NotFound() {
  return (
    <>
      <PageTitle title="Page not found">The page may have moved, or the address may be wrong.</PageTitle>
      <Link href="/" className="btn btn-primary">Go to the dashboard</Link>
    </>
  );
}
