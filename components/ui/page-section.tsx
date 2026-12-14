export function PageSection({
  title,
  description,
  children,
  className = "",
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`space-y-4 ${className}`}>
      <div>
        <h1 className="break-words text-2xl font-semibold tracking-tight text-foreground">
          {title}
        </h1>
        {description ? (
          <p className="mt-1 break-words text-sm text-muted">{description}</p>
        ) : null}
      </div>
      {children}
    </section>
  );
}
