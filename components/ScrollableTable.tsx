"use client";

import type { ReactNode } from "react";

export function ScrollableTable({ children, label, className = "" }: {
  children: ReactNode;
  label: string;
  className?: string;
}) {
  return (
    <div
      aria-label={label}
      className={`table-scroll ${className}`}
      onKeyDown={(event) => {
        const region = event.currentTarget;
        if (event.target !== region || region.scrollWidth <= region.clientWidth) return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          region.scrollBy({ left: event.key === "ArrowLeft" ? -80 : 80 });
        }
      }}
      role="region"
      tabIndex={0}
    >
      {children}
    </div>
  );
}
