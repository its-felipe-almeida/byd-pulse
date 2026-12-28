import { pair, type Pair } from "@/lib/i18n/lang";

// BYD's codes: doors 1 open, 0 closed; locks 2 locked, 1 unlocked; windows 2 open, 1 closed. Any other says nothing.
export const OPEN_DOOR = 1;

export const LOCKED = 2;

export const UNLOCKED = 1;

export const OPEN_WINDOW = 2;

export const isDoorState = (v: unknown) => v === 0 || v === 1;

export const isLockState = (v: unknown) => v === 1 || v === 2;

export const isWindowState = isLockState;

/** Seat and steering wheel heating: 1 is off. */
export const isOff = (v: unknown) => Number(v) === 1;

export const DOORS: [Pair, string, string][] = [
  [pair("Front left", "Frente esq."), "leftFrontDoor", "leftFrontDoorLock"],
  [pair("Front right", "Frente dir."), "rightFrontDoor", "rightFrontDoorLock"],
  [pair("Rear left", "Trás esq."), "leftRearDoor", "leftRearDoorLock"],
  [pair("Rear right", "Trás dir."), "rightRearDoor", "rightRearDoorLock"],
];

export const WINDOWS: [Pair, string][] = [
  [pair("front left", "frente esq."), "leftFrontWindow"],
  [pair("front right", "frente dir."), "rightFrontWindow"],
  [pair("rear left", "trás esq."), "leftRearWindow"],
  [pair("rear right", "trás dir."), "rightRearWindow"],
  [pair("sunroof", "teto de abrir"), "skylight"],
];

export const SYSTEMS: [Pair, string][] = [
  [pair("Drive system", "Sistema de propulsão"), "powerSystem"],
  [pair("ABS brakes", "Travões ABS"), "abs"],
  [pair("Stability control (ESP)", "Controlo de estabilidade (ESP)"), "esp"],
  [pair("Power steering (EPS)", "Direção assistida (EPS)"), "eps"],
  [pair("Airbags (SRS)", "Airbags (SRS)"), "srs"],
  [pair("Service needed (SVS)", "Revisão necessária (SVS)"), "svs"],
  [pair("Coolant temperature", "Temperatura do arrefecimento"), "ect"],
  [pair("Tyre pressure", "Pressão dos pneus"), "tirepressureSystem"],
];
