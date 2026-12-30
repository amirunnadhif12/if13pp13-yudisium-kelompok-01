import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Spinner } from "@/components/ui/spinner"

const buttonVariants = cva(
  "control-focus group/button inline-flex min-h-[var(--control-min-height)] min-w-0 items-center justify-center rounded-md border border-transparent bg-clip-padding py-2 text-center text-sm font-semibold whitespace-normal motion-safe:transition-[background-color,border-color,color] select-none disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary-fill text-primary-foreground hover:bg-primary-fill-hover",
        outline:
          "border-[color:var(--button-border,var(--input))] bg-surface hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-selection-surface aria-expanded:bg-selection-surface",
        ghost: "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
        destructive: "bg-rejected-surface text-destructive hover:bg-destructive/15",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "gap-2 px-4",
        xs: "gap-1 px-2 text-[0.8125rem] [&_svg:not([class*='size-'])]:size-3",
        sm: "gap-1 px-3 text-[0.8125rem] [&_svg:not([class*='size-'])]:size-3.5",
        lg: "gap-2 px-6",
        icon: "min-w-[var(--control-min-height)] px-2",
        "icon-xs": "min-w-[var(--control-min-height)] px-2 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "min-w-[var(--control-min-height)] px-2 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-lg": "min-w-[var(--control-min-height)] px-2 [&_svg:not([class*='size-'])]:size-5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  pending,
  disabled,
  children,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants> & { pending?: boolean }) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
      disabled={disabled || pending}
      aria-busy={pending || props["aria-busy"]}
    >
      {pending ? <><Spinner aria-hidden />{children}</> : children}
    </ButtonPrimitive>
  )
}

export { Button, buttonVariants }
