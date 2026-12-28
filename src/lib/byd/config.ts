import "server-only";
import { md5Hex } from "./crypto";
import { setting as savedSetting } from "@/lib/settings/store";
import { getUser, type UserId } from "@/lib/users/registry";
import { pair } from "@/lib/i18n/lang";
import { Failure } from "@/lib/i18n/message";

/** Regional API clusters of the BYD overseas app. Their names are in lib/settings/schema.ts. */
const REGIONS: Record<string, { baseUrl: string }> = {
  eu: { baseUrl: "https://dilinkappoversea-eu.byd.auto" },
  br: { baseUrl: "https://dilinkappoversea-br.byd.auto" },
  mx: { baseUrl: "https://dilinkappoversea-mx.byd.auto" },
  sg: { baseUrl: "https://dilinkappoversea-sg.byd.auto" },
  au: { baseUrl: "https://dilinkappoversea-au.byd.auto" },
  jp: { baseUrl: "https://dilinkappoversea-jp.byd.auto" },
  uz: { baseUrl: "https://dilinkappoversea-uz.byd.auto" },
  no: { baseUrl: "https://dilinkappoversea-no.byd.auto" },
  id: { baseUrl: "https://dilinkappoversea-id.byd.auto" },
  tr: { baseUrl: "https://dilinkappoversea-tr.byd.auto" },
  kr: { baseUrl: "https://dilinkappoversea-kr.byd.auto" },
  in: { baseUrl: "https://dilinkappoversea-in.byd.auto" },
  vn: { baseUrl: "https://dilinkappoversea-vn.byd.auto" },
  sa: { baseUrl: "https://dilinkappoversea-sa.byd.auto" },
  om: { baseUrl: "https://dilinkappoversea-om.byd.auto" },
  kz: { baseUrl: "https://dilinkappoversea-kz.byd.auto" },
};

export interface DeviceProfile {
  ostype: string;
  imei: string;
  mac: string;
  model: string;
  sdk: string;
  mod: string;
  imeiMd5: string;
  mobileBrand: string;
  mobileModel: string;
  deviceType: string;
  networkType: string;
  osType: string;
  osVersion: string;
}

export interface BydConfig {
  /** Whose account it is. Null while somebody signs in for the first time: nothing is saved for them yet. */
  userId: UserId | null;
  username: string;
  password: string;
  baseUrl: string;
  countryCode: string;
  language: string;
  timeZone: string;
  appVersion: string;
  appInnerVersion: string;
  appName: string;
  softType: string;
  tboxVersion: string;
  isAuto: string;
  identifierType: string;
  device: DeviceProfile;
}

/** Whether there is a BYD account to sign in with (somebody can have asked to forget theirs). */
export function hasAccount(uid: UserId): boolean {
  return !!savedSetting(uid, "BYD_USERNAME")?.trim() && !!savedSetting(uid, "BYD_PASSWORD")?.trim();
}

/** The BYD cloud is only ever contacted over HTTPS (plain HTTP: a test server on this computer). */
function checkedBaseUrl(raw: string): string {
  const u = new URL(raw);
  const local = u.hostname === "127.0.0.1" || u.hostname === "localhost";
  if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) throw new Failure(pair("BYD_BASE_URL must start with https://", "BYD_BASE_URL tem de começar por https://"));
  return raw.replace(/\/+$/, "");
}

/** A person's saved account, or the one in `changes` when it is still to be checked. */
export function loadConfig(uid: UserId | null, changes: Record<string, string | null> = {}): BydConfig {
  const setting = (key: string) => changes[key] ?? savedSetting(uid, key);
  const env = process.env;
  // BYD tells devices apart by this id: one set in .env.local is only for the owner, or people would disconnect each other.
  const ownDevice = !uid || getUser(uid)?.role === "owner";
  const username = (setting("BYD_USERNAME") ?? "").trim();
  // A password set on the page wins; otherwise BYD_PASSWORD_BASE64 (which
  // avoids Next.js mangling "$" and "#") and then BYD_PASSWORD from .env.local.
  const password = (setting("BYD_PASSWORD") ?? "").trim();
  if (!username || !password) throw new Failure(pair("Set the BYD account's e-mail and password in Settings", "Define o e-mail e a palavra-passe da conta BYD em Configurações"));
  const region = (setting("BYD_REGION") || "br").toLowerCase();
  const baseUrl = env.BYD_BASE_URL ?? REGIONS[region]?.baseUrl;
  if (!baseUrl) throw new Failure(pair(`Unknown BYD region: ${region}`, `Região BYD desconhecida: ${region}`));
  return {
    userId: uid,
    username,
    password,
    baseUrl: checkedBaseUrl(baseUrl),
    countryCode: setting("BYD_COUNTRY_CODE") || "BR",
    language: setting("BYD_LANGUAGE") || "pt",
    timeZone: setting("BYD_TIME_ZONE") || "America/Sao_Paulo",
    appVersion: env.BYD_APP_VERSION ?? "3.6.0",
    appInnerVersion: env.BYD_APP_INNER_VERSION ?? "363",
    appName: env.BYD_APP_NAME ?? "BYDDashboard+0.1.0",
    softType: "0",
    tboxVersion: env.BYD_TBOX_VERSION ?? "3",
    isAuto: "1",
    identifierType: setting("BYD_IDENTIFIER_TYPE") || "0",
    device: {
      ostype: "and",
      imei: (ownDevice ? env.BYD_IMEI : undefined) ?? "BANGCLE01234",
      mac: "00:00:00:00:00:00",
      model: env.BYD_MOBILE_MODEL ?? "POCO F1",
      sdk: "35",
      mod: "Xiaomi",
      imeiMd5: (ownDevice ? env.BYD_IMEI_MD5 : undefined) ?? md5Hex(username),
      mobileBrand: "XIAOMI",
      mobileModel: env.BYD_MOBILE_MODEL ?? "POCO F1",
      deviceType: "0",
      networkType: "wifi",
      osType: "15",
      osVersion: "35",
    },
  };
}
