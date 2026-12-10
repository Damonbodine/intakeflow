import { isLang, Lang } from "@/lib/i18n/intake";

export type ApplySearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** ?embed=1 for minimal chrome, ?lang=es to start in Spanish. */
export async function readApplyParams(searchParams: ApplySearchParams): Promise<{ embed: boolean; lang: Lang }> {
  const params = await searchParams;
  const lang = first(params.lang);
  return { embed: first(params.embed) === "1", lang: isLang(lang) ? lang : "en" };
}
