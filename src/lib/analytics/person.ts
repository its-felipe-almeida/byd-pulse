import { createHash } from "node:crypto";
import type { UserId } from "@/lib/users/registry";

/**
 * The code Google Analytics receives as the User-ID. It comes from the random id each account gets when it is created,
 * so it says nothing about the e-mail or the car, and that id itself never goes to Google, which forbids an e-mail
 * here. Somebody removed and authorised again gets a new one.
 */
export function analyticsCode(id: UserId): string {
  return createHash("sha256").update(`byd-pulse analytics ${id}`).digest("hex").slice(0, 12);
}
