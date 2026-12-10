import type { Metadata } from "next";

// The public application form. No sign-in (see src/middleware.ts).
// "no-referrer" keeps resume links out of the Referer header sent to other sites.
export const metadata: Metadata = {
  title: "Apply for help | Solicite ayuda",
  description: "Apply for services online. Aplique en línea.",
  referrer: "no-referrer",
};

export default function ApplyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
