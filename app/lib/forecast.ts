// Maintenance forecast: the model supplies the manufacturer schedule for THIS vehicle and says
// which of the owner's service records already covered each item; the app computes due
// mileage/date and priority itself, so status always follows the real service history.
// Pure module (no database or network) for unit tests.

export type ForecastRecord = { title: string; serviceType: string | null; serviceDate: Date; mileage: number | null };
export type ForecastVehicle = {
  label: string; mileage: number | null; transmission: string | null;
  specs: Record<string, string | null> | null;
};

export type ForecastItem = {
  id: string; name: string; category: string; interval: string;
  intervalMiles: number | null; intervalMonths: number | null; dueMileage: number | null; dueDate: string | null;
  estimatedCostDIY: number; estimatedCostShop: number;
  priority: "overdue" | "due-now" | "upcoming" | "ok";
  notes: string;
  doneAt: string | null; doneMileage: number | null;         // set only while the last service is still within its interval
  lastDoneAt: string | null; lastDoneMileage: number | null; // most recent matching record, if any
};

const SPEC_LABELS: Record<string, string> = {
  oilChangeInterval: "Oil change interval", engineOilType: "Engine oil", transmissionFluid: "Transmission fluid",
  transmissionService: "Transmission service", coolantType: "Coolant", sparkPlugBrand: "Spark plugs",
  brakeFluidType: "Brake fluid", powerSteeringFluid: "Power steering", diffFluid: "Differential / transfer case",
  airFilterInterval: "Air filter interval", timingBeltOrChain: "Timing belt or chain", batterySpec: "Battery",
};

export const MAX_RECORDS = 60;

export function buildForecastPrompt(v: ForecastVehicle, records: ForecastRecord[]) {
  const specLines = Object.entries(SPEC_LABELS)
    .map(([k, label]) => (v.specs?.[k] ? `- ${label}: ${v.specs[k]}` : null))
    .filter(Boolean);
  const history = records.slice(0, MAX_RECORDS).map((r, i) =>
    `[${i}] ${r.serviceDate.toISOString().slice(0, 10)}${r.mileage ? ` at ${r.mileage.toLocaleString("en-US")} mi` : ""}: ${r.title}${r.serviceType ? ` (${r.serviceType})` : ""}`);

  return `You are an expert automotive technician building the recurring maintenance schedule for ONE specific vehicle, following the manufacturer's schedule for normal driving.

Vehicle: ${v.label}
Current mileage: ${v.mileage ? v.mileage.toLocaleString("en-US") + " miles" : "unknown"}${v.transmission ? `\nTransmission: ${v.transmission}` : ""}
${specLines.length ? `Known specs for this vehicle:\n${specLines.join("\n")}` : "Known specs: none saved"}

Owner's service history (newest first; numbers in brackets are record ids):
${history.length ? history.join("\n") : "(no service records)"}

Rules:
- List 8 to 15 recurring services that THIS vehicle (this year, engine and drivetrain) actually needs, using the manufacturer's intervals. Use the known specs above when given.
- Leave out anything that does not apply to this vehicle. Examples: no power steering fluid service on electric power steering; no timing belt on a timing-chain engine; no differential/transfer case fluid on vehicles without a serviceable one; no separate fuel filter when it is a lifetime in-tank filter. Never list an item "just in case".
- Wear items (brake pads/rotors, tires, wiper blades, battery) are inspections, not replacements on a fixed mileage: name them as inspections (e.g. "Brake inspection") with the inspection interval.
- intervalMiles and intervalMonths: the manufacturer interval (whichever applies first); use null when there is none of that kind.
- matchedRecords: the ids of service records above that performed THIS service (an oil change record covers "Engine oil & filter"; a record must clearly be the same service). Empty array if none.
- Costs: typical US parts cost if done yourself, and typical independent-shop total.
- notes: one short, specific sentence for this vehicle (fluid spec, known issue, or why the interval is what it is).

Return ONLY a JSON object: {"items":[{"id":"short-slug","name":"short name","category":"Engine|Fluids|Brakes|Tires|Electrical|Suspension|Filters|Belts & Hoses|Inspection","intervalMiles":number|null,"intervalMonths":number|null,"estimatedCostDIY":number,"estimatedCostShop":number,"notes":"...","matchedRecords":[0]}]}`;
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
const RANK = { ok: 0, upcoming: 1, "due-now": 2, overdue: 3 } as const;
type Priority = keyof typeof RANK;

/** Turns the model's schedule + the real records into dated, prioritized forecast items. */
export function computeForecast(raw: any, records: ForecastRecord[], mileage: number | null, now = new Date()): ForecastItem[] {
  const list: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : [];
  const seen = new Set<string>();
  const out: ForecastItem[] = [];
  for (const it of list.slice(0, 20)) {
    const name = typeof it?.name === "string" ? it.name.trim().slice(0, 80) : "";
    if (!name) continue;
    let id = (typeof it.id === "string" && it.id.trim() ? it.id : name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "item";
    while (seen.has(id)) id += "-2";
    seen.add(id);
    const intervalMiles = num(it.intervalMiles);
    const intervalMonths = num(it.intervalMonths);
    if (!intervalMiles && !intervalMonths) continue; // not a recurring service

    // Most recent record the model matched to this service.
    const matched = (Array.isArray(it.matchedRecords) ? it.matchedRecords : [])
      .filter((i: unknown): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < Math.min(records.length, MAX_RECORDS))
      .map((i: number) => records[i])
      .sort((a: ForecastRecord, b: ForecastRecord) => b.serviceDate.getTime() - a.serviceDate.getTime());
    const last = matched[0] ?? null;
    const lastMiles = last ? matched.find((r: ForecastRecord) => r.mileage != null)?.mileage ?? null : null;

    // Due mileage: last service + interval; never recorded → the most recent interval mark passed.
    let dueMileage: number | null = null;
    if (intervalMiles) {
      if (lastMiles != null) dueMileage = lastMiles + intervalMiles;
      else if (!last && mileage != null) dueMileage = Math.max(intervalMiles, Math.floor(mileage / intervalMiles) * intervalMiles);
    }
    // Due date: last service + months (time-based items only when we know when it was done).
    let dueDate: Date | null = null;
    if (intervalMonths && last) { dueDate = new Date(last.serviceDate); dueDate.setUTCMonth(dueDate.getUTCMonth() + intervalMonths); }

    let p = "ok" as Priority; // widened: updated through bump()
    const bump = (q: Priority) => { if (RANK[q] > RANK[p]) p = q; };
    if (dueMileage != null && mileage != null) {
      const left = dueMileage - mileage;
      bump(left <= 0 ? "overdue" : left <= 1000 ? "due-now" : left <= 5000 ? "upcoming" : "ok");
    }
    if (dueDate) {
      const days = (dueDate.getTime() - now.getTime()) / 86_400_000;
      bump(days <= 0 ? "overdue" : days <= 30 ? "due-now" : days <= 90 ? "upcoming" : "ok");
    }
    if (dueMileage == null && !dueDate) bump("upcoming"); // no mileage and no history: worth a look

    // Never recorded: we can't know it was skipped, so don't shout "overdue".
    // - car with no service history at all → "upcoming" (ask the owner to add past services)
    // - inspections never recorded → at most "due-now"
    const isInspection = /inspect|check/i.test(name) || /inspection/i.test(String(it.category ?? ""));
    if (!last && records.length === 0 && RANK[p] > RANK.upcoming) p = "upcoming";
    if (!last && isInspection && p === "overdue") p = "due-now";

    const lastText = last
      ? `Last done ${last.serviceDate.toISOString().slice(0, 10)}${last.mileage ? ` at ${last.mileage.toLocaleString("en-US")} mi` : ""}.`
      : records.length === 0 ? "No service history yet: add past services so the forecast can track this." : "No record of this service yet.";
    const notes = [typeof it.notes === "string" ? it.notes.trim().slice(0, 240) : "", lastText].filter(Boolean).join(" ");
    const interval = [intervalMiles ? `every ${intervalMiles.toLocaleString("en-US")} miles` : null, intervalMonths ? `${intervalMiles ? "or " : "every "}${intervalMonths} months` : null].filter(Boolean).join(" ");

    out.push({
      id, name, category: typeof it.category === "string" ? it.category.slice(0, 30) : "Engine", interval,
      intervalMiles, intervalMonths, dueMileage, dueDate: dueDate ? dueDate.toISOString().slice(0, 10) : null,
      estimatedCostDIY: Math.round(num(it.estimatedCostDIY) ?? 0), estimatedCostShop: Math.round(num(it.estimatedCostShop) ?? 0),
      priority: p, notes,
      doneAt: last && p === "ok" ? last.serviceDate.toISOString().slice(0, 10) : null,
      doneMileage: last && p === "ok" ? last.mileage : null,
      lastDoneAt: last ? last.serviceDate.toISOString().slice(0, 10) : null,
      lastDoneMileage: last?.mileage ?? null,
    });
  }
  return out.sort((a, b) => RANK[b.priority] - RANK[a.priority]);
}
