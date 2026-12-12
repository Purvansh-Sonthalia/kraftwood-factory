export function Card({
  className = "",
  children,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  return (
    <div
      className={`rounded-xl border border-border bg-card text-card-foreground shadow-sm ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={`border-b border-border px-5 py-4 ${className}`}>{children}</div>;
}

export function CardContent({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={`px-5 py-4 ${className}`}>{children}</div>;
}

export function CardTitle({
  className = "",
  children,
  ...props
}: React.ComponentPropsWithoutRef<"h2">) {
  return (
    <h2 className={`text-lg font-semibold text-card-foreground ${className}`} {...props}>
      {children}
    </h2>
  );
}
