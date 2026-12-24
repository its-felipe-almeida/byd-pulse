"use client";

import { useEffect, useState } from "react";
import { track } from "@/lib/analytics/track";
import { IconEye, IconEyeOff } from "./icons";
import { PRIVATE_KEY } from "./privacy-boot";


/**
 * Hide or show the car's data on screen (name, plate, numbers, map, raw data,
 * events), for screen sharing and screenshots. The layout stays as it is.
 */
export function PrivacyToggle() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setHidden(document.documentElement.dataset.private === "1"), 0);
    return () => clearTimeout(t);
  }, []);
  const toggle = () => {
    const next = !hidden;
    setHidden(next);
    track("privacy_toggle", { state: next ? "on" : "off" });
    if (next) document.documentElement.dataset.private = "1";
    else delete document.documentElement.dataset.private;
    try {
      localStorage.setItem(PRIVATE_KEY, next ? "1" : "0");
    } catch {}
  };
  const label = hidden ? "Mostrar os dados do carro" : "Esconder os dados do carro (para partilhar o ecrã)";
  return (
    <button onClick={toggle} className="tool" title={label} aria-label={label} aria-pressed={hidden}>
      {hidden ? <IconEyeOff size={21} /> : <IconEye size={21} />}
    </button>
  );
}
