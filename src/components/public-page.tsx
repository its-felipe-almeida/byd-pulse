import type { Lang } from "@/lib/i18n/lang";
import { structuredData } from "@/lib/site";
import { Landing } from "./landing";

/** The public page at one of its two addresses, with what search engines read about it. */
export function PublicPage({ lang }: { lang: Lang }) {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData(lang)) }} />
      <Landing />
    </>
  );
}
