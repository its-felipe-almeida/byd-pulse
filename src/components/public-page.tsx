import { headers } from "next/headers";
import { CLOUD } from "@/lib/cloud/queue";
import { PAGE_SIGNED_IN, type Lang } from "@/lib/i18n/lang";
import { structuredData } from "@/lib/site";
import { Landing } from "./landing";

/** The public page at one of its two addresses, with what search engines read about it. */
export async function PublicPage({ lang }: { lang: Lang }) {
  const signedIn = (await headers()).get(PAGE_SIGNED_IN) === "1";
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData(lang)) }} />
      <Landing signedIn={signedIn} anyCountry={!CLOUD} />
    </>
  );
}
