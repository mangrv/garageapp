import test from "node:test";
import assert from "node:assert/strict";
import { buildForecastPrompt, computeForecast, type ForecastRecord } from "./forecast.ts";

const d = (s: string) => new Date(s + "T12:00:00Z");
const records: ForecastRecord[] = [
  { title: "Oil change", serviceType: "oil_change", serviceDate: d("2026-10-01"), mileage: 124000 },
  { title: "Coolant flush", serviceType: "maintenance", serviceDate: d("2024-03-10"), mileage: 104000 },
  { title: "Oil change", serviceType: "oil_change", serviceDate: d("2026-04-01"), mileage: 119000 },
];
const NOW = d("2026-11-28");

test("prompt carries specs and numbered history", () => {
  const p = buildForecastPrompt({ label: "2005 Ford Mustang GT", mileage: 126004, transmission: "manual", specs: { powerSteeringFluid: "Mercon V (hydraulic)", timingBeltOrChain: "Chain" } }, records);
  for (const s of ["126,004 miles", "Transmission: manual", "Power steering: Mercon V", "Timing belt or chain: Chain", "[0] 2026-10-01 at 124,000 mi: Oil change", "[1] 2024-03-10", "Leave out anything that does not apply"]) assert.ok(p.includes(s), s);
});

test("status follows the real records, not the model", () => {
  const items = computeForecast({ items: [
    { id: "oil", name: "Engine oil & filter", intervalMiles: 7500, intervalMonths: 12, matchedRecords: [2, 0] },
    { id: "coolant", name: "Coolant flush", intervalMiles: 100000, intervalMonths: 120, matchedRecords: [1] },
    { id: "plugs", name: "Spark plugs", intervalMiles: 100000, intervalMonths: null, matchedRecords: [] },
    { id: "brakes", name: "Brake inspection", intervalMiles: 15000, intervalMonths: 12, matchedRecords: [] },
  ] }, records, 126004, NOW);
  const by = Object.fromEntries(items.map((i) => [i.id, i]));
  assert.equal(by.oil.dueMileage, 131500, "uses the LATEST matched record");
  assert.equal(by.oil.priority, "ok");
  assert.equal(by.oil.doneAt, "2026-10-01");
  assert.equal(by.coolant.dueMileage, 204000);
  assert.equal(by.coolant.priority, "ok", "done at 104k, so not overdue at 126k");
  assert.equal(by.plugs.dueMileage, 100000);
  assert.equal(by.plugs.priority, "overdue", "never recorded and past the interval mark");
  assert.match(by.plugs.notes, /No record of this service yet/);
  assert.equal(by.brakes.dueMileage, 120000);
  assert.equal(by.brakes.priority, "due-now", "never-recorded inspection is not shouted as overdue");
  assert.equal(items[0].priority, "overdue", "most urgent first");
});

test("time-based due dates and bad model output", () => {
  const items = computeForecast({ items: [
    { name: "Brake fluid", intervalMiles: null, intervalMonths: 24, matchedRecords: [1] },          // done 2024-03 → overdue by date
    { name: "Wipers", intervalMiles: null, intervalMonths: null, matchedRecords: [] },               // not recurring → dropped
    { name: "", intervalMiles: 5000 },                                                             // no name → dropped
    { name: "Air filter", intervalMiles: 30000, matchedRecords: [99, "x", -1] },                    // bad ids ignored
  ] }, records, 126004, NOW);
  assert.equal(items.length, 2);
  const bf = items.find((i) => i.name === "Brake fluid")!;
  assert.equal(bf.priority, "overdue");
  assert.equal(bf.dueDate, "2026-03-10");
  const af = items.find((i) => i.name === "Air filter")!;
  assert.equal(af.lastDoneAt, null);
  assert.equal(af.dueMileage, 120000);
  assert.equal(af.priority, "overdue");
  assert.equal(computeForecast("garbage", records, 1000).length, 0);
});

test("unknown mileage and no history → upcoming, never a fake date", () => {
  const [i] = computeForecast([{ name: "Oil", intervalMiles: 5000 }], [], null, NOW);
  assert.equal(i.dueMileage, null);
  assert.equal(i.priority, "upcoming");
});

test("car with no service history: nothing is 'overdue' by assumption", () => {
  const items = computeForecast({ items: [{ name: "Engine oil & filter", intervalMiles: 7500, intervalMonths: 6 }, { name: "Spark plugs", intervalMiles: 100000 }] }, [], 55120, NOW);
  const oil = items.find((i) => i.name.startsWith("Engine"))!;
  assert.equal(oil.priority, "upcoming");
  assert.equal(oil.dueMileage, 52500);
  assert.match(oil.notes, /add past services/);
  assert.equal(items.find((i) => i.name === "Spark plugs")!.priority, "ok");
});
