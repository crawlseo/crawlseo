"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { PlusIcon, TrashIcon } from "@/components/icons";

const INPUT_CLASS =
  "h-8 rounded-lg border border-input bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-brand-500 focus:outline-none";

/**
 * Says something to screen reader users from a region that outlives the
 * component: a removed keyword's row, and its button, are gone after the
 * refresh, so a region inside them would never be read.
 */
function announce(message: string) {
  if (typeof document === "undefined") return;
  let region = document.getElementById("saved-keyword-announcer");
  if (!region) {
    region = document.createElement("div");
    region.id = "saved-keyword-announcer";
    region.setAttribute("role", "status");
    region.className = "sr-only";
    document.body.appendChild(region);
  }
  // A change of text is what gets announced: clear first so the same message twice is read twice.
  region.textContent = "";
  const target = region;
  window.setTimeout(() => {
    target.textContent = message;
  }, 50);
}

/** The accessible name of a remove button: which keyword it removes. */
export function removeKeywordLabel(query: string): string {
  return `Remove saved keyword "${query}"`;
}

/** The message for a failed request: the server's error when it sent one. */
async function failureText(res: Response, fallback: string): Promise<string> {
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  return data?.error ? `${fallback}: ${data.error}` : `${fallback} (HTTP ${res.status}).`;
}

/** One request to the saved keywords API: null when it worked, else what to tell the user. */
export async function savedKeywordRequest(
  siteId: string,
  method: "POST" | "DELETE",
  body: { query: string; notes?: string }
): Promise<string | null> {
  const verb = method === "POST" ? "save" : "remove";
  try {
    const res = await fetch(`/api/sites/${siteId}/saved-keywords`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.ok ? null : await failureText(res, `Could not ${verb} "${body.query}"`);
  } catch {
    return `Could not ${verb} "${body.query}": the server did not answer.`;
  }
}

export function SaveKeywordForm({ siteId, defaultOpen = false }: { siteId: string; defaultOpen?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [query, setQuery] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const queryId = useId();
  const notesId = useId();

  // The form replaces the trigger, so focus follows: back to Save keyword when the form closes.
  const triggerRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  useEffect(() => {
    if (!open && returnFocus.current) {
      returnFocus.current = false;
      triggerRef.current?.focus();
    }
  }, [open]);

  function close() {
    returnFocus.current = true;
    setError(null);
    setOpen(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setLoading(true);
    setError(null);
    setStatus(null);
    const failed = await savedKeywordRequest(siteId, "POST", { query: q, notes: notes.trim() || undefined });
    setLoading(false);
    if (failed) {
      setError(failed);
      return;
    }
    setQuery("");
    setNotes("");
    setStatus(`Saved "${q}".`);
    close();
    router.refresh();
  }

  return (
    <div className="flex flex-col items-end">
      {!open ? (
        <Button
          ref={triggerRef}
          size="sm"
          onClick={() => {
            setStatus(null);
            setOpen(true);
          }}
        >
          <PlusIcon />
          Save keyword
        </Button>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor={queryId} className="mb-1 block text-[11px] text-muted-foreground">
              Query
            </label>
            <input
              id={queryId}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. seo tools"
              className={INPUT_CLASS}
              required
              aria-invalid={error ? true : undefined}
              autoFocus
            />
          </div>
          <div>
            <label htmlFor={notesId} className="mb-1 block text-[11px] text-muted-foreground">
              Notes (optional)
            </label>
            <input
              id={notesId}
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Target page, intent..."
              className={INPUT_CLASS}
            />
          </div>
          <Button size="sm" type="submit" disabled={loading || !query.trim()}>
            {loading ? "Saving..." : "Save"}
          </Button>
          <Button size="sm" variant="ghost" type="button" onClick={close}>
            Cancel
          </Button>
        </form>
      )}
      {/* Both regions stay in the page whether the form is open or not, so what is put in them is announced. */}
      <p role="status" className="sr-only">
        {status}
      </p>
      <p role="alert" className="mt-1 text-xs text-danger empty:mt-0">
        {error}
      </p>
    </div>
  );
}

export function DeleteKeywordButton({ siteId, query }: { siteId: string; query: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = removeKeywordLabel(query);

  async function handleDelete() {
    setLoading(true);
    setError(null);
    const failed = await savedKeywordRequest(siteId, "DELETE", { query });
    setLoading(false);
    if (failed) {
      setError(failed);
      return;
    }
    announce(`Removed "${query}" from saved keywords.`);
    router.refresh();
  }

  return (
    <span className="inline-flex items-center gap-2">
      <span role="alert" className="text-xs text-danger">
        {error}
      </span>
      <button
        type="button"
        onClick={handleDelete}
        disabled={loading}
        aria-label={label}
        title={label}
        className="rounded-md p-1.5 text-muted-foreground transition hover:bg-danger-bg hover:text-danger disabled:opacity-50"
      >
        <TrashIcon />
      </button>
    </span>
  );
}
