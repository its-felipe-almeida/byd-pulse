import { PublicPage } from "@/components/public-page";
import { publicMetadata } from "@/lib/site";

export const metadata = publicMetadata("pt");

export default function Page() {
  return <PublicPage lang="pt" />;
}
