/** Starts the background collector that records charges and trips. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { flag } = await import("@/lib/settings/store");
  if (!flag("BYD_COLLECTOR")) return;
  const { isDemoMode } = await import("@/lib/byd/config");
  if (isDemoMode()) return;
  const { startCollector } = await import("@/lib/history/collector");
  startCollector();
}
