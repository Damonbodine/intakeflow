import type { Metadata } from "next";
import { ApplyFlow } from "@/components/apply/apply-flow";
import { ApplySearchParams, readApplyParams } from "../../search-params";

// Resume links are private: never index them.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function ResumeApplicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: ApplySearchParams;
}) {
  const { token } = await params;
  const { embed, lang } = await readApplyParams(searchParams);
  // A malformed token just shows the "expired" screen.
  return <ApplyFlow initialToken={token.slice(0, 100)} embed={embed} initialLang={lang} />;
}
