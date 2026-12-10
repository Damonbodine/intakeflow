import { ApplyFlow } from "@/components/apply/apply-flow";
import { ApplySearchParams, readApplyParams } from "../search-params";

export default async function ApplyForProgramPage({
  params,
  searchParams,
}: {
  params: Promise<{ programId: string }>;
  searchParams: ApplySearchParams;
}) {
  const { programId } = await params;
  const { embed, lang } = await readApplyParams(searchParams);
  // The id is checked by the public getProgram query; anything else shows the
  // general form with a short note.
  return <ApplyFlow programId={programId.slice(0, 64)} embed={embed} initialLang={lang} />;
}
