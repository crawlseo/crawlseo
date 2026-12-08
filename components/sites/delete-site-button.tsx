"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { TrashIcon } from "@/components/icons";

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
    try {
      const res = await fetch(`/api/sites/${siteId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete site");
      router.push("/sites");
      router.refresh();
    } catch (err) {
      console.error(err);
      setLoading(false);
    }
  }

  if (!confirming) {
    return (
      <Button ref={deleteRef} variant="danger" size="sm" onClick={() => setConfirming(true)}>
        <TrashIcon />
        Delete site
      </Button>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <p className="text-sm text-danger">
        Delete <strong>{domain}</strong> and all data?
      </p>
      <Button
        variant="danger"
        size="sm"
        onClick={handleDelete}
        disabled={loading}
      >
        {loading ? "Deleting..." : "Yes, delete"}
      </Button>
      <Button
        ref={cancelRef}
        variant="ghost"
        size="sm"
        onClick={() => {
          returnFocus.current = true;
          setConfirming(false);
        }}
      >
        Cancel
      </Button>
    </div>
  );
}
