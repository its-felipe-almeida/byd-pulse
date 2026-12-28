/**
 * Minimal BYD overseas cloud client (the API behind the "BYD" mobile app).
 *
 * Wire format, per request:
 *   1. inner JSON  -> AES-128-CBC (key = MD5(encryToken)) -> hex  = `encryData`
 *   2. outer JSON (device fields, signature, checkcode)
 *   3. outer JSON  -> Bangcle white-box AES -> "F" + base64       = `{"request": ...}`
 * Responses go the same way back: `{"response": ...}` -> outer JSON with
 * `code` and an AES-encrypted `respondData`.
 *
 * Protocol details follow the reverse engineering in pneuma6/BYD-re and the
 * pyBYD client (https://github.com/jkaberg/pyBYD).
 */
import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { writePrivate } from "@/lib/security/files";
import { seal, unseal } from "@/lib/security/secret";
import { prepareUserDir, userFile, userState, type UserId } from "@/lib/users/registry";
import { decodeEnvelope, encodeEnvelope } from "./bangcle";
import type { BydConfig } from "./config";
import {
  aesDecryptUtf8,
  aesEncryptHex,
  asciiJson,
  buildSignString,
  computeCheckcode,
  md5Hex,
  pwdLoginKey,
  randomHex16,
  sha1Mixed,
} from "./crypto";
import { pair, type Pair } from "@/lib/i18n/lang";
import { Failure, type Said } from "@/lib/i18n/message";
import { plainByCode } from "./plain-error";

type Json = Record<string, unknown>;

const USER_AGENT = "okhttp/4.12.0";
const SESSION_EXPIRED_CODES = new Set(["1002", "1011", "3001", "3003", "1030"]);
const SESSION_TTL_MS = 12 * 3600 * 1000;
const USER_TYPE_OWNER = "0";
const USER_TYPE_GUEST = "1";

const ERROR_HINTS: Record<string, Pair> = {
  "1001": pair("Not supported for this vehicle", "Endpoint não suportado para este veículo"),
  "1003": pair("The clock differs from the server's", "Diferença de horário com o servidor"),
  "1008": pair("BYD's server is busy, try again in a moment", "Servidor BYD ocupado, tenta de novo em instantes"),
  "6002": pair("Vehicle out of reach: asleep or without signal", "Veículo inacessível: em repouso ou sem sinal"),
  "6051": pair("No GPS signal", "Sem sinal de GPS"),
  "8002": pair("No permission for this information", "Sem permissão para esta informação"),
};

/** Something BYD refused or didn't answer. People who don't run the dashboard read `plain`, without BYD's codes. */
export class BydApiError extends Failure {
  constructor(
    text: Said,
    readonly code: string,
    readonly endpoint: string,
  ) {
    // A text stored by an older version stays as it is: old-text.ts knows what it means.
    super(typeof text === "string" ? text : { plain: plainByCode(code), ...text });
    this.name = "BydApiError";
  }
}

interface Session {
  userId: string;
  contentKey: string; // MD5(encryToken)
  signKey: string; // MD5(signToken)
  signToken: string; // raw, needed for the MQTT password
  createdAt: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Each person's BYD session is kept on disk (data/users/<id>/byd-session,
 * encrypted), so a server restart reuses it instead of logging in again. BYD
 * throttles logins (code 1033 "Rede ocupada"), so after a failed login no new
 * attempt is made for a while: 5 min, then 15, 30 and at most 60 min.
 */
const BACKOFF_MIN = [5, 15, 30, 60];

type LoginBlock = { until: number; failures: number; error: BydApiError; key: string };
const gLogin = globalThis as unknown as {
  /** Failed logins of accounts that are not users yet, by credentials. Memory only. */
  bydGuestBlocks?: Map<string, LoginBlock>;
  /** Until when BYD is assumed to be refusing logins from this address (1033 for anybody here). */
  byd1033Until?: number;
  bydLoginQueue?: Promise<unknown>;
};
const guestBlocks = (gLogin.bydGuestBlocks ??= new Map());
const blockFile = (uid: UserId) => userFile(uid, "byd-login-block.json");
const ownBlock = (uid: UserId) => userState<{ loaded: boolean; block?: LoginBlock }>(uid, "login-block", () => ({ loaded: false }));

function note1033(block: LoginBlock): void {
  if (block.error.code === "1033") gLogin.byd1033Until = Math.max(gLogin.byd1033Until ?? 0, block.until);
}

/** The block survives a server restart, so a restart never fires a login BYD would refuse. */
function currentBlock(c: BydConfig): LoginBlock | undefined {
  if (!c.userId) return guestBlocks.get(credentialsKey(c));
  const own = ownBlock(c.userId);
  if (!own.loaded) {
    own.loaded = true;
    try {
      const file = blockFile(c.userId);
      if (existsSync(/*turbopackIgnore: true*/ file)) {
        const b = JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as {
          until: number; failures: number; key: string; message: Said; code: string; endpoint: string;
        };
        // A 1033 block is kept after its pause too: only a person retries it.
        if (b.until > Date.now() || b.code === "1033") {
          own.block = { until: b.until, failures: b.failures, key: b.key, error: new BydApiError(b.message, b.code, b.endpoint) };
          note1033(own.block);
        }
      }
    } catch {
      // Unreadable: no block.
    }
  }
  return own.block;
}

function setBlock(c: BydConfig, block: LoginBlock | undefined): void {
  if (block) note1033(block);
  if (!c.userId) {
    for (const [k, b] of guestBlocks) if (b.until < Date.now() - 24 * 3600_000) guestBlocks.delete(k);
    if (block) guestBlocks.set(block.key, block);
    else guestBlocks.delete(credentialsKey(c));
    return;
  }
  const own = ownBlock(c.userId);
  own.block = block;
  own.loaded = true;
  try {
    prepareUserDir(c.userId);
    const data = block
      ? { until: block.until, failures: block.failures, key: block.key, message: block.error.text, code: block.error.code, endpoint: block.error.endpoint }
      : {};
    writePrivate(blockFile(c.userId), JSON.stringify(data));
  } catch {
    // Not fatal: the block still lives in memory.
  }
}

/** Logins of different people go one at a time, a few seconds apart: BYD sees them all coming from this address. */
const LOGIN_GAP_MS = 5_000;
function inLoginQueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = (gLogin.bydLoginQueue ?? Promise.resolve()).then(fn);
  gLogin.bydLoginQueue = run.then(
    () => sleep(LOGIN_GAP_MS),
    () => sleep(LOGIN_GAP_MS),
  );
  return run;
}

function accountKey(c: BydConfig): string {
  return md5Hex(`${c.username.toLowerCase()}|${c.baseUrl}|${c.identifierType}`);
}

const sessionFile = (uid: UserId) => userFile(uid, "byd-session");

function loadSession(c: BydConfig): Session | null {
  if (!c.userId) return null;
  try {
    const file = sessionFile(c.userId);
    if (!existsSync(/*turbopackIgnore: true*/ file)) return null;
    const plain = unseal(readFileSync(/*turbopackIgnore: true*/ file, "utf8"), `${c.userId}:session`);
    if (plain === null) return null;
    const saved = JSON.parse(plain) as { account?: string; session?: Session };
    // Keyed by e-mail AND password: a wrong password never reuses the saved session.
    if (saved.account !== credentialsKey(c) || !saved.session) return null;
    return Date.now() - saved.session.createdAt < SESSION_TTL_MS ? saved.session : null;
  } catch {
    return null;
  }
}

function saveSession(c: BydConfig, session: Session | null): void {
  if (!c.userId) return;
  try {
    prepareUserDir(c.userId);
    writePrivate(sessionFile(c.userId), seal(JSON.stringify(session ? { account: credentialsKey(c), session } : {}), `${c.userId}:session`));
  } catch {
    // Not fatal: the session still lives in memory.
  }
}

/** Identifies the credentials a failed login used: a block only applies to the same ones. */
/** Bump when the login request changes: a pause from the old format no longer applies. */
const LOGIN_FORMAT = 2; // 2: no appName (2026-12-22)

function credentialsKey(c: BydConfig): string {
  return md5Hex(`${accountKey(c)}|${md5Hex(c.password)}|v${LOGIN_FORMAT}`);
}

/**
 * Whether the background (collector, MQTT) may log in by itself. After BYD
 * throttled the account (1033), it never does: the next login waits for a
 * person (opening the page, Refresh or the login page), after the pause.
 * A 1033 of anybody here also holds the background logins of the others until
 * that pause ends, because BYD may be refusing this address.
 */
export function autoLoginAllowed(c: BydConfig): boolean {
  const b = currentBlock(c);
  if (Date.now() < (gLogin.byd1033Until ?? 0)) return false;
  if (!b || b.key !== credentialsKey(c)) return true;
  return Date.now() >= b.until && b.error.code !== "1033";
}

/** When the next login may be tried, if logins are paused for these credentials. */
export function loginBlockedUntil(c: BydConfig): number | null {
  const b = currentBlock(c);
  return b && Date.now() < b.until && b.key === credentialsKey(c) ? b.until : null;
}

export class BydClient {
  private session: Session | null = null;
  private loginPromise: Promise<Session> | null = null;
  private cookies = new Map<string, string>();
  private clockOffsetMs = 0;
  private guestVins = new Map<string, boolean>();

  constructor(readonly config: BydConfig) {}

  /** True when a usable session is in memory or on disk (no login needed). */
  hasSession(): boolean {
    if (this.session && Date.now() - this.session.createdAt < SESSION_TTL_MS) return true;
    return loadSession(this.config) !== null;
  }

  private now(): number {
    return Date.now() + this.clockOffsetMs;
  }

  // ------------------------------------------------------------------ transport

  private storeCookies(res: Response): void {
    const setCookies = res.headers.getSetCookie?.() ?? [];
    for (const raw of setCookies) {
      const [pair] = raw.split(";");
      const eq = pair.indexOf("=");
      if (eq > 0) this.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
  }

  private async postSecure(endpoint: string, outer: Json): Promise<Json> {
    const headers: Record<string, string> = {
      "accept-encoding": "identity",
      "content-type": "application/json; charset=UTF-8",
      "user-agent": USER_AGENT,
    };
    if (this.cookies.size) {
      headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    }
    const res = await fetch(this.config.baseUrl + endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({ request: encodeEnvelope(asciiJson(outer)) }),
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
      redirect: "error", // never follow BYD to another address
    });
    this.storeCookies(res);
    const date = res.headers.get("date");
    if (date) {
      const drift = new Date(date).getTime() - Date.now();
      this.clockOffsetMs = Math.abs(drift) > 30_000 ? drift : 0;
    }
    const text = await res.text();
    if (!res.ok) throw new BydApiError(pair(`HTTP ${res.status} from ${endpoint}`, `HTTP ${res.status} em ${endpoint}`), `http_${res.status}`, endpoint);
    let body: { response?: unknown };
    try {
      body = JSON.parse(text);
    } catch {
      throw new BydApiError(pair(`Invalid answer from ${endpoint}`, `Resposta inválida de ${endpoint}`), "invalid_json", endpoint);
    }
    if (typeof body.response !== "string" || !body.response.trim()) {
      throw new BydApiError(pair(`Empty answer from ${endpoint}`, `Resposta vazia de ${endpoint}`), "empty", endpoint);
    }
    let decoded = decodeEnvelope(body.response).trim();
    if (decoded.startsWith("F{") || decoded.startsWith("F[")) decoded = decoded.slice(1);
    return JSON.parse(decoded) as Json;
  }

  private deviceOuterFields(): Json {
    const d = this.config.device;
    return { ostype: d.ostype, imei: d.imei, mac: d.mac, model: d.model, sdk: d.sdk, mod: d.mod };
  }

  // ---------------------------------------------------------------------- login

  private async login(): Promise<Session> {
    const c = this.config;
    const reqTimestamp = String(this.now());
    const inner: Record<string, string> = {
      agreeStatus: "0",
      agreementType: "[1,2]",
      appInnerVersion: c.appInnerVersion,
      appVersion: c.appVersion,
      deviceName: `${c.device.mobileBrand}${c.device.mobileModel}`,
      deviceType: c.device.deviceType,
      imeiMD5: c.device.imeiMd5,
      isAuto: c.isAuto,
      mobileBrand: c.device.mobileBrand,
      mobileModel: c.device.mobileModel,
      networkType: c.device.networkType,
      osType: c.device.osType,
      osVersion: c.device.osVersion,
      random: randomHex16(),
      softType: c.softType,
      timeStamp: reqTimestamp,
      timeZone: c.timeZone,
    };
    // Since ~2026-12-18 BYD refuses logins that carry appName with code 1033
    // (pyBYD "fix(login): stop sending appName", 2026-12-22). BYD_SEND_APP_NAME=1 puts it back.
    const appName = process.env.BYD_SEND_APP_NAME === "1" ? { appName: c.appName } : {};
    const signFields = {
      ...inner,
      ...appName,
      countryCode: c.countryCode,
      functionType: "pwdLogin",
      identifier: c.username,
      identifierType: c.identifierType,
      language: c.language,
      reqTimestamp,
    };
    const outer: Json = {
      ...appName,
      countryCode: c.countryCode,
      encryData: aesEncryptHex(asciiJson(inner), pwdLoginKey(c.password)),
      functionType: "pwdLogin",
      identifier: c.username,
      identifierType: c.identifierType,
      imeiMD5: c.device.imeiMd5,
      isAuto: c.isAuto,
      language: c.language,
      reqTimestamp,
      sign: sha1Mixed(buildSignString(signFields, md5Hex(c.password))),
      signKey: c.password,
      ...this.deviceOuterFields(),
      serviceTime: String(Date.now()),
    };
    outer.checkcode = computeCheckcode(outer);

    this.cookies.clear();
    const response = await this.postSecure("/app/account/login", outer);
    const code = String(response.code ?? "");
    if (code !== "0") {
      const said = `code=${code} ${String(response.message ?? "")}`;
      const hint = code === "3008" || code === "1033" ? plainByCode(code) : null;
      const failed = pair(`BYD login failed: ${said}`, `Falha no login BYD: ${said}`);
      throw new BydApiError(hint ? pair(`${failed.en} | ${hint.en}`, `${failed.pt} | ${hint.pt}`) : failed, code, "/app/account/login");
    }
    const data = JSON.parse(aesDecryptUtf8(String(response.respondData), pwdLoginKey(c.password)));
    const token = data?.token;
    if (!token?.userId || !token?.signToken || !token?.encryToken) {
      throw new BydApiError(pair("Login without a token in the answer", "Login sem token na resposta"), "no_token", "/app/account/login");
    }
    return {
      userId: String(token.userId),
      contentKey: md5Hex(String(token.encryToken)),
      signKey: md5Hex(String(token.signToken)),
      signToken: String(token.signToken),
      createdAt: Date.now(),
    };
  }

  /** Sign in with an account that is not saved yet. Throws when BYD refuses it; the saved account is not touched. */
  async checkLogin(): Promise<void> {
    await this.ensureSession(false);
  }

  /** Keep the session checkLogin() got, now that the account is saved for this person: no second login. */
  keepSession(uid: UserId): void {
    if (this.session) saveSession({ ...this.config, userId: uid }, this.session);
  }

  private async ensureSession(save = true): Promise<Session> {
    if (this.session && Date.now() - this.session.createdAt < SESSION_TTL_MS) return this.session;
    const saved = loadSession(this.config);
    if (saved) return (this.session = saved);
    const block = currentBlock(this.config);
    if (block && Date.now() < block.until && block.key === credentialsKey(this.config)) {
      const at = new Date(block.until).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" });
      const { text, code, endpoint } = block.error;
      const waiting = pair(`${text.en} (the dashboard only tries to sign in again at ${at}, so that BYD doesn't block it)`, `${text.pt} (o painel só volta a tentar o login às ${at}, para não ser bloqueado pela BYD)`);
      const plain = pair(`BYD is limiting this account's logins. The dashboard tries again at ${at}.`, `A BYD está a limitar os logins desta conta. O painel volta a tentar às ${at}.`);
      throw new BydApiError({ ...waiting, plain }, code, endpoint);
    }
    if (!this.loginPromise) {
      this.loginPromise = inLoginQueue(() => this.login())
        .then((s) => {
          gLogin.byd1033Until = undefined; // BYD is accepting logins
          if (currentBlock(this.config)) setBlock(this.config, undefined);
          if (save) saveSession(this.config, s);
          return (this.session = s);
        })
        .catch((err: unknown) => {
          if (err instanceof BydApiError) {
            const key = credentialsKey(this.config);
            const prevBlock = currentBlock(this.config);
            // A failed try with other credentials never lifts the pause of the saved account.
            const active = prevBlock && (Date.now() < prevBlock.until || prevBlock.error.code === "1033");
            if (!save && active && prevBlock.key !== key) throw err;
            const prev = prevBlock?.key === key ? prevBlock.failures : 0;
            const failures = prev + 1;
            const minutes = BACKOFF_MIN[Math.min(failures, BACKOFF_MIN.length) - 1];
            setBlock(this.config, { until: Date.now() + minutes * 60_000, failures, error: err, key });
          }
          throw err;
        })
        .finally(() => (this.loginPromise = null));
    }
    return this.loginPromise;
  }

  // ------------------------------------------------------- token-auth requests

  private innerBase(extra: Record<string, string | number | undefined> = {}): Record<string, string | number> {
    const inner: Record<string, string | number> = {
      deviceType: this.config.device.deviceType,
      imeiMD5: this.config.device.imeiMd5,
      networkType: this.config.device.networkType,
      random: randomHex16(),
      timeStamp: String(this.now()),
      version: this.config.appInnerVersion,
    };
    for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== "") inner[k] = v;
    return inner;
  }

  private async postTokenOnce(endpoint: string, inner: Json, userType?: string): Promise<unknown> {
    const session = await this.ensureSession();
    const c = this.config;
    const reqTimestamp = String(this.now());
    const signFields: Json = {
      ...inner,
      countryCode: c.countryCode,
      identifier: session.userId,
      imeiMD5: c.device.imeiMd5,
      language: c.language,
      reqTimestamp,
    };
    if (userType !== undefined) signFields.userType = userType;
    const outer: Json = {
      countryCode: c.countryCode,
      encryData: aesEncryptHex(asciiJson(inner), session.contentKey),
      identifier: session.userId,
      imeiMD5: c.device.imeiMd5,
      language: c.language,
      reqTimestamp,
      sign: sha1Mixed(buildSignString(signFields, session.signKey)),
      ...this.deviceOuterFields(),
      serviceTime: String(Date.now()),
    };
    if (userType !== undefined) outer.userType = userType;
    outer.checkcode = computeCheckcode(outer);

    const response = await this.postSecure(endpoint, outer);
    const code = String(response.code ?? "");
    if (code !== "0") {
      const said = `${endpoint}: code=${code} ${String(response.message ?? "")}`.trim();
      const hint = ERROR_HINTS[code];
      throw new BydApiError(hint ? pair(`${said} (${hint.en})`, `${said} (${hint.pt})`) : pair(said, said), code, endpoint);
    }
    const respondData = response.respondData;
    if (typeof respondData !== "string" || !respondData) return {};
    const plain = aesDecryptUtf8(respondData, session.contentKey);
    return plain.trim() ? JSON.parse(plain) : {};
  }

  /** Token request with one transparent re-login when the session expired. */
  private async postToken(endpoint: string, inner: Json, userType?: string): Promise<unknown> {
    try {
      return await this.postTokenOnce(endpoint, inner, userType);
    } catch (err) {
      if (err instanceof BydApiError && SESSION_EXPIRED_CODES.has(err.code)) {
        this.session = null;
        saveSession(this.config, null);
        return this.postTokenOnce(endpoint, { ...inner, random: randomHex16(), timeStamp: String(this.now()) }, userType);
      }
      throw err;
    }
  }

  /**
   * Vehicle requests must declare whether the account owns the car (userType 0)
   * or had it shared with it (userType 1). Try our best guess and flip once on
   * the codes that mean "wrong userType" (1001 / 8003).
   */
  private async postVehicle(endpoint: string, inner: Json, vin: string): Promise<unknown> {
    const guest = this.guestVins.get(vin) ?? false;
    try {
      return await this.postToken(endpoint, inner, guest ? USER_TYPE_GUEST : USER_TYPE_OWNER);
    } catch (err) {
      const wrong = guest ? "8003" : "1001";
      if (!(err instanceof BydApiError) || err.code !== wrong) throw err;
      try {
        const retry = { ...inner, random: randomHex16(), timeStamp: String(this.now()) };
        const result = await this.postToken(endpoint, retry, guest ? USER_TYPE_OWNER : USER_TYPE_GUEST);
        this.guestVins.set(vin, !guest);
        return result;
      } catch {
        throw err;
      }
    }
  }

  // ---------------------------------------------------------------------- MQTT

  /**
   * Connection details for the BYD push broker. Pushes are AES-encrypted
   * (hex) with the same content key as `respondData`.
   */
  async mqttBootstrap(): Promise<{ url: string; clientId: string; username: string; password: string; topic: string; contentKey: string }> {
    const data = (await this.postToken("/app/emqAuth/getEmqBrokerIp", this.innerBase())) as Json;
    const raw = String(data.emqBorker ?? data.emqBroker ?? "").trim();
    if (!raw) throw new BydApiError(pair("BYD didn't say which MQTT server to use", "Servidor MQTT não informado pela BYD"), "no_broker", "/app/emqAuth/getEmqBrokerIp");
    let hostPort = raw.includes("://") ? raw.split("://")[1] : raw;
    hostPort = hostPort.split("/")[0];
    if (!/:\d+$/.test(hostPort)) hostPort += ":8883";
    const session = await this.ensureSession();
    const clientId = `oversea_${this.config.device.imeiMd5.toUpperCase()}`;
    const ts = String(Math.floor(Date.now() / 1000));
    return {
      url: `mqtts://${hostPort}`,
      clientId,
      username: session.userId,
      password: ts + md5Hex(`${session.signToken}${clientId}${session.userId}${ts}`),
      topic: `oversea/res/${session.userId}`,
      contentKey: session.contentKey,
    };
  }

  // ------------------------------------------------------------------ data API

  async getVehicles(): Promise<Json[]> {
    const data = await this.postToken("/app/account/getAllListByUserId", this.innerBase());
    const list = Array.isArray(data) ? (data as Json[]) : [];
    for (const v of list) {
      const vin = String(v.vin ?? "");
      if (vin && !this.guestVins.has(vin)) this.guestVins.set(vin, Boolean(v.empowerId) || Number(v.empowerType ?? 0) < 0);
    }
    return list;
  }

  /** Trigger a request on the car and poll its result endpoint until `isReady`. */
  private async triggerAndPoll(
    vin: string,
    trigger: string,
    poll: string,
    extra: Record<string, string>,
    isReady: (d: Json) => boolean,
  ): Promise<Json> {
    const first = (await this.postVehicle(trigger, this.innerBase({ vin, ...extra }), vin)) as Json;
    if (isReady(first)) return first;
    let serial = typeof first.requestSerial === "string" ? first.requestSerial : undefined;
    if (!serial) return first;
    let latest = first;
    let unavailable = 0;
    for (const delay of [1500, 1500, 2000, 2000, 2500, 2500, 3000, 3000, 4000, 4000]) {
      await sleep(delay);
      try {
        const res = (await this.postVehicle(poll, this.innerBase({ vin, requestSerial: serial, ...extra }), vin)) as Json;
        if (res && typeof res === "object") latest = res;
        if (typeof res.requestSerial === "string") serial = res.requestSerial;
        if (isReady(res)) return res;
        unavailable = 0;
      } catch (err) {
        if (err instanceof BydApiError && ["6002", "6051"].includes(err.code)) {
          if (++unavailable >= 2) break;
          continue;
        }
        throw err;
      }
    }
    return latest;
  }

  getRealtime(vin: string, energyType = 0): Promise<Json> {
    return this.triggerAndPoll(
      vin,
      "/vehicleInfo/vehicle/vehicleRealTimeRequest",
      "/vehicleInfo/vehicle/vehicleRealTimeResult",
      { energyType: String(energyType), tboxVersion: this.config.tboxVersion },
      (d) => {
        if (!d || d.onlineState === 0) return false;
        const tires = ["leftFrontTirepressure", "rightFrontTirepressure", "leftRearTirepressure", "rightRearTirepressure"];
        if (tires.some((k) => Number(d[k] ?? 0) > 0)) return true;
        return Number(d.time ?? 0) > 0 || Number(d.enduranceMileage ?? 0) > 0;
      },
    );
  }

  async getGps(vin: string): Promise<Json> {
    const raw = await this.triggerAndPoll(vin, "/control/getGpsInfo", "/control/getGpsInfoResult", {}, (d) => {
      if (!d || Object.keys(d).every((k) => k === "requestSerial")) return false;
      return String(d.res ?? "") !== "1";
    });
    const nested = raw.data && typeof raw.data === "object" ? (raw.data as Json) : {};
    return { ...raw, ...nested };
  }

  async getEnergyConsumption(vin: string, powerType = 0, modelName?: string): Promise<Json> {
    const inner = this.innerBase({ vin, powerType: String(powerType), requestType: 0, autoModelNameOut: modelName });
    return (await this.postToken("/vehicleInfo/vehicle/getEnergyConsumption", inner)) as Json;
  }

  async getChargingHome(vin: string): Promise<Json> {
    return (await this.postToken("/control/smartCharge/homePage", this.innerBase({ vin }))) as Json;
  }

  /**
   * Unread messages from the account inbox (charging started/stopped, alerts).
   * The cloud only exposes *unread* ones; read them in the phone app and they are gone.
   */
  async getNotifications(group = 1): Promise<Json[]> {
    const data = await this.postToken("/app/messageCenter/getUnReadMessageList", this.innerBase({ messageGroup: String(group) }));
    if (Array.isArray(data)) return data as Json[];
    const obj = (data ?? {}) as Json;
    for (const k of ["list", "messageList", "rows", "records"]) if (Array.isArray(obj[k])) return obj[k] as Json[];
    return [];
  }

  async getMaintenance(vin: string): Promise<Json[]> {
    const decoded = (await this.postToken(
      "/maintenance?s=App.AppMaintenance.getInfoFromOthers",
      this.innerBase({ vin }),
    )) as Json;
    const data = (decoded?.data && typeof decoded.data === "object" ? decoded.data : decoded) as Json;
    const list = Array.isArray(data?.list) ? (data.list as Json[]) : [];
    // Drop personal data (owner e-mail, workshop contact/location).
    const personal = new Set(["customer_email", "shop_address", "shop_phone", "latitude", "longitude"]);
    return list.map((item) => Object.fromEntries(Object.entries(item).filter(([k]) => !personal.has(k))));
  }
}
