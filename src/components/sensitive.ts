"use client";

import { useEffect, useState } from "react";

/**
 * Fields that identify the car, its owner or where it is: hidden by the eye
 * button on Agora (privacy mode). Matched by field name, at any depth.
 */
export const SENSITIVE = /(^|[._])(vin|autoPlate|plate|latitude|longitude|lat|lon|address|autoBoughtTime|yunActiveTime|userId|identifier|email|phone|mobile|imei\w*|uuid|sign)$/i;

export function isSensitive(key: string): boolean {
  return SENSITIVE.test(key);
}

/** Copy of a JSON value with every sensitive field replaced by "•••". */
export function maskJson(value: unknown, key = ""): unknown {
  if (key && isSensitive(key)) return "•••";
  if (Array.isArray(value)) return value.map((v) => maskJson(v));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, maskJson(v, k)]));
  return value;
}

/** Whether privacy mode is on (the <html data-private> flag set by the eye button). */
export function usePrivate(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const html = document.documentElement;
    const read = () => setOn(html.dataset.private === "1");
    const t = setTimeout(read, 0);
    const obs = new MutationObserver(read);
    obs.observe(html, { attributes: true, attributeFilter: ["data-private"] });
    return () => {
      clearTimeout(t);
      obs.disconnect();
    };
  }, []);
  return on;
}
