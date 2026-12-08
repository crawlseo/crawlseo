import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

/**
 * tailwind-merge told about the named tokens in app/globals.css, so a type
 * step (text-small) is not mistaken for a colour (text-text-strong) and
 * dropped when both are on one element.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["meta", "caption", "small", "body", "section", "title", "page", "stat"],
      spacing: ["card", "stack", "section"],
      container: ["page", "narrow", "copy"],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
