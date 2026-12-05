import type * as React from "react";
import { cn } from "@/lib/utils";

/**
 * AI Elements surface hierarchy.
 *
 * Shell > Surface > Inset. Surfaces separate by background and a quiet border,
 * not by heavy shadows. These primitives are the shared frame for every app
 * page as the full UI moves onto the AI Elements visual system.
 */
export function Surface({
  className,
  ...props
}: React.ComponentProps<"section">) {
  return (
    <section
      data-slot="surface"
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border/70 bg-card/60",
        className
      )}
      {...props}
    />
  );
}

export function SurfaceHeader({
  icon,
  title,
  subtitle,
  aside,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  icon?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <div
      data-slot="surface-header"
      className={cn("flex items-start gap-3 px-4 py-3", className)}
      {...props}
    >
      {icon ? (
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground [&_svg:not([class*='size-'])]:size-4"
        >
          {icon}
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{title}</div>
        {subtitle ? (
          <div className="truncate text-xs text-muted-foreground">{subtitle}</div>
        ) : null}
        {children}
      </div>
      {aside ? <div className="flex shrink-0 items-center gap-2">{aside}</div> : null}
    </div>
  );
}

export function SurfaceBody({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="surface-body"
      className={cn("min-w-0 px-4 pb-4", className)}
      {...props}
    />
  );
}

export function SurfaceFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="surface-footer"
      className={cn(
        "flex items-center gap-2 border-t border-border/60 px-4 py-2",
        className
      )}
      {...props}
    />
  );
}

export function SurfaceInset({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="surface-inset"
      className={cn("rounded-xl bg-muted/50 px-3 py-2", className)}
      {...props}
    />
  );
}
