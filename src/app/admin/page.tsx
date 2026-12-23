import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AdminPage } from "@/components/admin-page";
import { currentUser } from "@/lib/auth/session";
import { pullDocs } from "@/lib/cloud/mirror";
import { isAdmin } from "@/lib/users/registry";

export const metadata = { title: "Administração" };

/** Nothing of this page is sent before the account is checked. */
export const instant = false;

/** Only for the administrator, decided here on the server. Anybody else goes to their own car. */
export default async function Page() {
  await connection(); // never made at build time
  await pullDocs(); // in the cloud, proxy.ts can run on another server
  const user = await currentUser();
  if (!user || !isAdmin(user)) redirect("/home");
  return <AdminPage />;
}
