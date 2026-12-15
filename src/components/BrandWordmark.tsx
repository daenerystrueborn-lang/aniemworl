import type { HTMLAttributes } from "react";

export default function BrandWordmark({ className = "", ...props }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      aria-label="Animeastral"
      className={`inline-flex items-baseline whitespace-nowrap font-black leading-none tracking-[-0.075em] ${className}`}
      {...props}
    >
      <span className="text-foreground">Anime</span>
      <span className="text-accent">astral</span>
    </span>
  );
}
