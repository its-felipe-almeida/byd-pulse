import { stored } from "@/lib/cloud/mirror";
import { vehicleParam } from "@/lib/byd/service";
import { parsePrice, setTripPrice } from "@/lib/history/trip-prices";
import { readJson } from "@/lib/security/request";

/**
 * Sets the price per kWh of one trip (PUT { key: "odo:<km>", price: 0.15 | "0,15" }), or clears it with
 * price null or "", so the trip goes back to the price in Definições. 0 is a real price (free charging).
 */
export const PUT = stored(async (req: Request, ctx: RouteContext<"/api/history/[vin]/trip-price">) => {
  const car = await vehicleParam(ctx.params);
  if ("denied" in car) return car.denied;
  const body = await readJson(req, 1024);
  const key = body?.key;
  if (typeof key !== "string" || !/^odo:\d{1,7}(\.\d)?$/.test(key) || !body || !("price" in body)) {
    return Response.json({ error: "Pedido inválido" }, { status: 400 });
  }
  const price = parsePrice(body.price);
  if ("error" in price) return Response.json({ error: price.error }, { status: 400 });
  try {
    setTripPrice(car.uid, car.vin, key, price.ok);
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Não foi possível guardar" }, { status: 400 });
  }
  return Response.json({ key, price: price.ok }, { headers: { "Cache-Control": "no-store" } });
});
