import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Tooltip } from "radix-ui";

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Accessible name and tooltip text. */
  label: string;
  /** Keyboard shortcut shown in the tooltip. */
  shortcut?: string;
  pressed?: boolean;
  children: ReactNode;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, shortcut, pressed, className = "", children, ...rest },
  ref,
) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button
          ref={ref}
          type="button"
          aria-label={label}
          aria-pressed={pressed}
          className={`inline-flex size-8 items-center justify-center rounded-control text-fg-muted transition-[background-color,color,transform] duration-150 ease-[var(--ease-standard)] hover:bg-white/8 hover:text-fg active:scale-95 disabled:pointer-events-none disabled:opacity-40 aria-pressed:bg-accent-soft aria-pressed:text-accent ${className}`}
          {...rest}
        >
          {children}
        </button>
      </Tooltip.Trigger>
      {/* The entry animation only while open: a closing tooltip that kept it stayed mounted under
          load (Radix waited for an exit animation) and swallowed Escape (owner review 11). */}
      <Tooltip.Portal>
        <Tooltip.Content
          side="top"
          sideOffset={6}
          className="glass-strong z-50 flex animate-pop data-[state=closed]:animate-none items-center gap-2 rounded-control px-2 py-1 text-xs text-fg"
        >
          {label}
          {shortcut && (
            <kbd className="rounded border border-border-strong px-1 font-sans text-[10px] text-fg-muted">
              {shortcut}
            </kbd>
          )}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
});
