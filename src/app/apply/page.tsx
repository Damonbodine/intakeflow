import { ApplyFlow } from "@/components/apply/apply-flow";
import { ApplySearchParams, readApplyParams } from "./search-params";

export default async function ApplyPage({ searchParams }: { searchParams: ApplySearchParams }) {
  const { embed, lang } = await readApplyParams(searchParams);
  return <ApplyFlow embed={embed} initialLang={lang} />;
}
