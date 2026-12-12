export function BrandLogo({
  className = "h-8 w-8",
  alt = "Kraftwood",
}: {
  className?: string;
  alt?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/kraftwood_logo.svg" alt={alt} className={className} />
  );
}
