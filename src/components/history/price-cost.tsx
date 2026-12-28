"use client";

import { useState } from "react";
import { track } from "@/lib/analytics/track";
import type { ChargeSession, Trip } from "@/lib/history/types";
import { type I18n, problem } from "@/lib/i18n";
import { Failure, type Said } from "@/lib/i18n/message";
import { useI18n } from "../language";
import { cleanNumber } from "../number-input";

/** Price shown with the language's decimal separator, without currency: what the person types back. */
function priceText(v: number, { locale }: I18n): string {
  return v.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

/**
 * The cost of a trip or charge, with the price it used: its own (set here) or the default from Settings. A click
 * opens a small editor to set, change or clear its price. 0 is a real price (free charging); empty means default.
 */
export function PriceCost({ kind, item, currency, vin, onSaved }: { kind: "trip" | "charge"; item: Trip | ChargeSession; currency: string; vin: string; onSaved: () => void }) {
  const loc = useI18n();
  const { money, say, t } = loc;
  const trip = kind === "trip";
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Said | null>(null);
  const unit = `${money(item.priceKwh, currency)}/kWh`;
  if (!item.key) return <span>{money(item.cost, currency)}</span>;

  const save = (price: string | null) => {
    const action = price === null || price.trim() === "" ? "default" : "set";
    setBusy(true);
    setError(null);
    fetch(`/api/history/${encodeURIComponent(vin)}/${kind}-price`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: item.key, price }),
    })
      .then((r) => r.json())
      .then((j: { error?: Said }) => {
        if (j.error) throw new Failure(j.error);
        track("price_save", { item: kind, action, result: "success" });
        setEditing(false);
        onSaved();
      })
      .catch((e: Error) => {
        track("price_save", { item: kind, action, result: "error" });
        setError(problem(e));
      })
      .finally(() => setBusy(false));
  };

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          setValue(item.ownPrice && item.priceKwh !== null ? priceText(item.priceKwh, loc) : "");
          setError(null);
          setEditing(true);
        }}
        className="inline-flex flex-col items-end text-right hover:underline pointer-coarse:py-1"
        title={trip ? t("Change the kWh price of this trip", "Mudar o preço do kWh desta viagem") : t("Change the kWh price of this charge", "Mudar o preço do kWh desta carga")}
      >
        <span className="font-medium text-ink">{money(item.cost, currency)}</span>
        <span className="text-[11px] text-ink-3">
          {item.priceKwh === null ? t("no price · set", "sem preço · definir") : item.ownPrice ? trip ? t(`${unit} · this trip`, `${unit} · desta viagem`) : t(`${unit} · this charge`, `${unit} · desta carga`) : t(`${unit} · default`, `${unit} · padrão`)}
        </span>
      </button>
    );
  }
  return (
    <form
      className="inline-flex flex-col items-end gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        save(value);
      }}
    >
      <label className="flex items-center gap-1 text-xs text-ink-2">
        <span className="sr-only">{trip ? t("kWh price of this trip", "Preço do kWh desta viagem") : t("kWh price of this charge", "Preço do kWh desta carga")}</span>
        <input
          autoFocus
          inputMode="decimal"
          autoComplete="off"
          value={cleanNumber(value, 4, loc.decimal)}
          onChange={(e) => setValue(cleanNumber(e.target.value, 4, loc.decimal))}
          placeholder={item.priceKwh !== null && !item.ownPrice ? priceText(item.priceKwh, loc) : t("0.15", "0,15")}
          className="w-20 rounded-md border border-line bg-surface-1 px-2 py-1 text-right text-sm text-ink pointer-coarse:py-2"
          aria-invalid={error ? true : undefined}
        />
        <span>{currency === "EUR" ? "€" : currency}/kWh</span>
      </label>
      <div className="flex items-center gap-2 text-xs">
        <button type="submit" disabled={busy} className="font-semibold text-accent hover:underline disabled:opacity-50 pointer-coarse:py-2">
          {t("Save", "Guardar")}
        </button>
        {item.ownPrice ? (
          <button type="button" disabled={busy} onClick={() => save(null)} className="text-ink-2 hover:underline disabled:opacity-50 pointer-coarse:py-2">
            {t("Use the default", "Usar o padrão")}
          </button>
        ) : null}
        <button type="button" disabled={busy} onClick={() => setEditing(false)} className="text-ink-3 hover:underline pointer-coarse:py-2">
          {t("Cancel", "Cancelar")}
        </button>
      </div>
      {error ? <span className="max-w-48 text-[11px] text-critical">{say(error)}</span> : null}
    </form>
  );
}
