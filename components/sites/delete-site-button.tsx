"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { TrashIcon } from "@/components/icons";

/** Deletes the site: null when it worked, else what to tell the user. */
export async function deleteSiteRequest(siteId: string, domain: string): Promise<string | null> {
  try {
    const res = await fetch(`/api/sites/${siteId}`, { method: "DELETE" });
    if (res.ok) return null;
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    return `Could not delete ${domain}: ${data?.error ?? `HTTP ${res.status}`}.`;
  } catch {
    return `Could not delete ${domain}: the server did not answer.`;
  }
}

export function DeleteSiteButton({
  siteId,
  domain,
}: {
  siteId: string;
  domain: string;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The confirm row replaces the button, so focus follows it: to Cancel when
  // it opens, back to Delete site when it is cancelled.
  const deleteRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
    else if (returnFocus.current) {
      returnFocus.current = false;
      deleteRef.current?.focus();
    }
  }, [confirming]);

  async function handleDelete() {
    setLoading(true);
    setError(null);
    setStatus(`Deleting ${domain}…`);
    const failed = await deleteSiteRequest(siteId, domain);
    if (failed) {
      setStatus(null);
      setError(failed);
      setLoading(false);
      return;
    }
    setStatus(`Deleted ${domain}. Going to All sites.`);
    router.push("/sites");
    router.refresh();
  }

  return (
    <div className="flex flex-col items-start">
      {!confirming ? (
        <Button ref={deleteRef} variant="danger" size="sm" onClick={() => setConfirming(true)}>
          <TrashIcon />
          Delete site
        </Button>
      ) : (
        <div className="flex items-center gap-3">
          <p className="text-sm text-danger">
            Delete <strong>{domain}</strong> and all data?
          </p>
          <Button variant="danger" size="sm" onClick={handleDelete} disabled={loading}>
            {loading ? "Deleting..." : "Yes, delete"}
          </Button>
          <Button
            ref={cancelRef}
            variant="ghost"
            size="sm"
            onClick={() => {
              returnFocus.current = true;
              setError(null);
              setConfirming(false);
            }}
          >
            Cancel
          </Button>
        </div>
      )}
      {/* Both regions stay in the page in either state, so what is put in them is announced. */}
      <p role="status" className="sr-only">
        {status}
      </p>
      <p role="alert" className="mt-2 text-sm text-danger empty:mt-0">
        {error}
      </p>
    </div>
  );
}
