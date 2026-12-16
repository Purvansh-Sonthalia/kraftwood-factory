import { Suspense, type ReactNode } from "react";
import FactoryApp from "@/components/factory-app";
import "../factory.css";

export default function FactoryLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<p>Loading Factory…</p>}>
      <FactoryApp />
      {children}
    </Suspense>
  );
}
