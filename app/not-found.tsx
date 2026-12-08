import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found" };

/** Any URL with no page, signed in or not. Laid out like the sign-in page. */
export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-bg-soft px-5">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center text-text-strong">
          <Logo className="h-8" />
        </div>
        <div className="panel p-8">
          <h1 className="text-title font-medium">Page not found</h1>
          <p className="mt-2 text-body text-muted-foreground">
            The address may be mistyped, or the page has moved.
          </p>
          <Link href="/sites" className={buttonVariants({ variant: "secondary", className: "mt-6" })}>
            Go to your sites
          </Link>
        </div>
      </div>
    </main>
  );
}
