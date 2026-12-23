import "server-only";
import { md5Hex } from "./crypto";
import { setting as savedSetting } from "@/lib/settings/store";
import { getUser, type UserId } from "@/lib/users/registry";

/** Regional API clusters of the BYD overseas app. */
export const REGIONS: Record<string, { label: string; baseUrl: string }> = {
  eu: { label: "Europa", baseUrl: "https://dilinkappoversea-eu.byd.auto" },
  br: { label: "Brasil", baseUrl: "https://dilinkappoversea-br.byd.auto" },
  mx: { label: "México / América Latina", baseUrl: "https://dilinkappoversea-mx.byd.auto" },
  sg: { label: "Singapura / APAC", baseUrl: "https://dilinkappoversea-sg.byd.auto" },
  au: { label: "Austrália", baseUrl: "https://dilinkappoversea-au.byd.auto" },
  jp: { label: "Japão", baseUrl: "https://dilinkappoversea-jp.byd.auto" },
  uz: { label: "Uzbequistão", baseUrl: "https://dilinkappoversea-uz.byd.auto" },
  no: { label: "Oriente Médio / África", baseUrl: "https://dilinkappoversea-no.byd.auto" },
  id: { label: "Indonésia", baseUrl: "https://dilinkappoversea-id.byd.auto" },
  tr: { label: "Turquia", baseUrl: "https://dilinkappoversea-tr.byd.auto" },
  kr: { label: "Coreia", baseUrl: "https://dilinkappoversea-kr.byd.auto" },
  in: { label: "Índia", baseUrl: "https://dilinkappoversea-in.byd.auto" },
  vn: { label: "Vietnã", baseUrl: "https://dilinkappoversea-vn.byd.auto" },
  sa: { label: "Arábia Saudita", baseUrl: "https://dilinkappoversea-sa.byd.auto" },
  om: { label: "Omã", baseUrl: "https://dilinkappoversea-om.byd.auto" },
  kz: { label: "Cazaquistão", baseUrl: "https://dilinkappoversea-kz.byd.auto" },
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
  if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) throw new Error("BYD_BASE_URL tem de começar por https://");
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
  if (!username || !password) throw new Error("Define o e-mail e a palavra-passe da conta BYD em Configurações");
  const region = (setting("BYD_REGION") || "br").toLowerCase();
  const baseUrl = env.BYD_BASE_URL ?? REGIONS[region]?.baseUrl;
  if (!baseUrl) throw new Error(`Região BYD desconhecida: ${region}`);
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
