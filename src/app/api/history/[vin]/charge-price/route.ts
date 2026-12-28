import { stored } from "@/lib/cloud/mirror";
import { vehicleParam } from "@/lib/byd/service";
import { isPriceKey, parsePrice, setPrice } from "@/lib/history/trip-prices";
import { readJson } from "@/lib/security/request";
import { pair } from "@/lib/i18n/lang";
import { failureText } from "@/lib/i18n/message";

/**
 * Sets the price per kWh of one charge (PUT { key: "at:<ms>", price: 0.15 | "0,15" }), or clears it with
 * price null or "", so the charge goes back to the price in Settings. 0 is a real price (free charging).
 */
export const PUT = stored(async (req: Request, ctx: RouteContext<"/api/history/[vin]/charge-price">) => {
  const car = await vehicleParam(ctx.params);
  if ("denied" in car) return car.denied;
  const body = await readJson(req, 1024);
  const key = body?.key;
  if (!isPriceKey("charge", key) || !body || !("price" in body)) {
    return Response.json({ error: pair("Invalid request", "Pedido inválido") }, { status: 400 });
  }
  const price = parsePrice(body.price);
  if ("error" in price) return Response.json({ error: price.error }, { status: 400 });
  try {
    setPrice("charge", car.uid, car.vin, key, price.ok);
  } catch (err) {
    return Response.json({ error: failureText(err) ?? pair("Couldn't save", "Não foi possível guardar") }, { status: 400 });
  }
  return Response.json({ key, price: price.ok }, { headers: { "Cache-Control": "no-store" } });
});
