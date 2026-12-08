import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

/**
 * The one button. Four variants, three sizes, Inter 500 in sentence case,
 * 6px radius (docs/design/system.md). Primary is --button-primary with a
 * white label (4.28:1, the one accepted exception); there is one primary
 * per view. A link that looks like a button uses buttonVariants() on <Link>.
 */
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-md border font-sans font-medium whitespace-nowrap no-underline transition-colors duration-150 outline-none select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        /** The main action of a view. */
        primary:
          "border-transparent bg-button-primary text-primary-foreground hover:bg-button-primary-hover",
        /** Every other action: white with a 1px border. */
        secondary:
          "border-line-strong bg-surface-panel text-text-strong hover:bg-surface-hover",
        /** Quiet actions in toolbars, menus and table rows. */
        ghost:
          "border-transparent bg-transparent text-text-strong hover:bg-surface-hover",
        /** Deletes or ends something. */
        danger:
          "border-danger/40 bg-surface-panel text-danger hover:bg-danger-bg",
      },
      size: {
        sm: "h-8 gap-1.5 px-3 text-small [&_svg:not([class*='size-'])]:size-3.5",
        md: "h-9 gap-2 px-4 text-body [&_svg:not([class*='size-'])]:size-4",
        lg: "h-10 gap-2 px-5 text-body [&_svg:not([class*='size-'])]:size-4",
      },
      /** Square, for a button that shows only an icon (give it an aria-label). */
      icon: {
        true: "px-0",
        false: "",
      },
    },
    compoundVariants: [
      { icon: true, size: "sm", className: "w-8" },
      { icon: true, size: "md", className: "w-9" },
      { icon: true, size: "lg", className: "w-10" },
    ],
    defaultVariants: {
      variant: "primary",
      size: "md",
      icon: false,
    },
  }
)

type ButtonVariantProps = VariantProps<typeof buttonVariants>

function Button({
  className,
  variant,
  size,
  icon,
  ...props
}: ButtonPrimitive.Props & ButtonVariantProps) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, icon, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants, type ButtonVariantProps }
