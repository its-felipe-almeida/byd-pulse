/** Closes personal files to other users and starts the background collector that records charges and trips. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { protectDataFiles } = await import("@/lib/security/files");
  protectDataFiles();
  const { flag } = await import("@/lib/settings/store");
  if (!flag("BYD_COLLECTOR")) return;
  const { isDemoMode } = await import("@/lib/byd/config");
  if (isDemoMode()) return;
  const { startCollector } = await import("@/lib/history/collector");
  startCollector();
}
