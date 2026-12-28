import type { ButtonHTMLAttributes } from "react";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "accent" | "ghost";
}

const variants = {
  default: "border border-white/8 bg-white/[0.04] text-fg hover:bg-white/[0.08]",
  accent: "bg-accent text-accent-fg shadow-accent hover:brightness-110",
  ghost: "text-fg-muted hover:bg-surface-3 hover:text-fg",
} as const;

export function Button({
  variant = "default",
  className = "",
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex h-8 items-center gap-1.5 rounded-control px-3 text-sm font-medium transition-[background-color,color,transform,filter] duration-150 ease-[var(--ease-standard)] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 ${variants[variant]} ${className}`}
      {...rest}
    />
  );
}
