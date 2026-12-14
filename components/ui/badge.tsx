type BadgeVariant = "default" | "success" | "warning" | "danger" | "info";

const styles: Record<BadgeVariant, string> = {
  default: "bg-elevated text-foreground",
  success:
    "bg-green-100 text-green-800 dark:bg-green-950/60 dark:text-green-300",
  warning:
    "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200",
  danger: "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300",
  info: "bg-accent-muted text-accent-muted-foreground dark:bg-sky-950/60 dark:text-sky-200",
};

export function Badge({
  variant = "default",
  className = "",
  children,
}: {
  variant?: BadgeVariant;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[variant]} ${className}`}
    >
      {children}
    </span>
  );
}
