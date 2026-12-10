"use client";

import { useState, useSyncExternalStore } from "react";
import { CloseIcon } from "@/components/icons";
import { cloudAppUrl } from "@/lib/cloud-hints";

const STORAGE_KEY = "crawlseo-cloud-hint-hidden";
const HIDE_EVENT = "crawlseo-cloud-hint-hidden";

/**
 * One muted line on the Google AI card pointing to crawlseo.cloud. A plain
 * link whose only extra is utm_ parameters naming the place (ai-card with
 * data, ai-empty before there is any): no request, no image. Hidden for good
 * per browser with the close button (localStorage, shared by both lines), or
 * for the whole instance with CRAWLSEO_HIDE_CLOUD_HINT=true or
 * CRAWLSEO_HIDE_CLOUD_PROMO=true (the server leaves it out).
 */
function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(HIDE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(HIDE_EVENT, onChange);
  };
}

function storedHidden() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    // Storage blocked: show the line; the close button still works for this page view.
    return false;
  }
}

export function CloudHint({ empty = false }: { empty?: boolean }) {
  // The server renders nothing and the browser decides after reading storage,
  // so a dismissed line never flashes.
  const stored = useSyncExternalStore(subscribe, storedHidden, () => true);
  const [hiddenNow, setHiddenNow] = useState(false);
  if (stored || hiddenNow) return null;

  function hide() {
    setHiddenNow(true);
    try {
      localStorage.setItem(STORAGE_KEY, "true");
      window.dispatchEvent(new Event(HIDE_EVENT));
    } catch {
      // Not remembered when storage is blocked; hidden until the next load.
    }
  }

  return (
    <div className="flex items-start justify-between gap-2 border-t border-border-soft pt-3">
      <p className="text-caption text-muted-foreground">
        {empty
          ? "AI answer tracking for ChatGPT, Perplexity and Gemini: "
          : "This shows clicks from Google AI. To see what ChatGPT, Perplexity and Gemini answer about your brand, try "}
        <a
          href={cloudAppUrl(empty ? "ai-empty" : "ai-card")}
          target="_blank"
          rel="noopener noreferrer"
          className="text-link"
        >
          crawlseo.cloud
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
      <button
        type="button"
        aria-label="Hide this hint"
        onClick={hide}
        className="-m-3 flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-text-strong"
      >
        <CloseIcon aria-hidden />
      </button>
    </div>
  );
}
