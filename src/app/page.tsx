import { PublicPage } from "@/components/public-page";
import { publicMetadata } from "@/lib/site";

export const metadata = publicMetadata("en");

export default function Page() {
  return <PublicPage lang="en" />;
}
