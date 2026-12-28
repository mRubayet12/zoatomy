import type { ButtonHTMLAttributes } from "react";

export function Chip({
  className = "",
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={`inline-flex max-w-full items-center truncate rounded-pill border border-white/8 bg-white/[0.04] px-2.5 py-0.5 text-xs text-fg-muted transition-[border-color,color,background-color] duration-150 hover:border-accent/70 hover:bg-accent/10 hover:text-fg ${className}`}
      {...rest}
    />
  );
}
