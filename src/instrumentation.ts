/**
 * Closes personal files to other users, brings the data folder to the current
 * format and starts the background collectors that record charges and trips.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { CLOUD, cloudProblem } = await import("@/lib/cloud/queue");
  // On Vercel there is no disk to prepare and nothing runs between requests: a cron job calls /api/cron instead.
  if (CLOUD || cloudProblem()) return;
  const { protectDataFiles } = await import("@/lib/security/files");
  protectDataFiles();
  const { server } = await import("@/lib/users/registry");
  const { prepareData } = await import("@/lib/users/upgrade");
  prepareData();
  if (!server.ready) return;
  const { startCollectors } = await import("@/lib/history/collector");
  startCollectors();
}
