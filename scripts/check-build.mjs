/** Before the tests, which start the built dashboard: without a build they would wait for a server that never comes. */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const [major, minor] = process.versions.node.split(".").map(Number);
const problems = [];
if (major < 22 || (major === 22 && minor < 18)) problems.push(`The tests need Node.js 22.18 or later, and this is ${process.versions.node}.`);
if (!existsSync(fileURLToPath(new URL("../.next/BUILD_ID", import.meta.url)))) problems.push("Build the dashboard first: npm run build");
if (problems.length) {
  console.error(`\n${problems.join("\n")}\n`);
  process.exit(1);
}
