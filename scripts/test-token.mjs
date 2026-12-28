/** Prints the service_role token of the test database, signed with the secret its PostgREST was started with. */
import { createHmac } from "node:crypto";

const secret = process.argv[2];
if (!secret) {
  console.error("Usage: node scripts/test-token.mjs <secret>");
  process.exit(1);
}
const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role: "service_role" })}`;
console.log(`${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`);
