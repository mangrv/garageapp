// Static example report for the public /check page (no AI call). Based on a real Mechanic test case.
import type { MechanicReport } from "./mechanic-report";

export const SAMPLE_VEHICLE = "2015 Ford F-150 5.0L V8 · 98,000 mi";
export const SAMPLE_INTAKE = {
  description: "Check engine light came on and was flashing. The truck shakes at idle and when I accelerate.",
  shopSaid: "Needs a new catalytic converter and a tune-up.",
  quote: 3200,
};

export const SAMPLE_REPORT: MechanicReport = {
  offTopic: false,
  summary:
    "A flashing check-engine light with shaking means the engine is misfiring right now: one cylinder isn't burning fuel properly. The most common cause on this engine is a failed ignition coil, which is an inexpensive part.",
  safety: {
    level: "stop",
    source: "rules",
    message:
      "Based on what you described, don't keep driving it. A flashing check-engine light can overheat and damage the catalytic converter and engine. Drive only as far as a safe place or a nearby shop.",
  },
  causes: [
    {
      name: "Ignition coil failure",
      likelihood: "high",
      why: "Coils (the part that makes the spark for each cylinder) commonly fail on the 5.0L V8 and cause exactly this shake and flashing light.",
      howToConfirm: "A free code scan at a parts store will show a P0301–P0308 code naming the misfiring cylinder.",
      partsCostLow: 40, partsCostHigh: 80, laborHoursLow: 0.5, laborHoursHigh: 1,
      diyDifficulty: 2, diyTime: "30–60 minutes", tools: ["Socket set", "Ratchet extension"],
      diyNotes: "Each coil is held by one bolt. Swapping the suspect coil to another cylinder and rescanning confirms it.",
      safetyCritical: false,
    },
    {
      name: "Worn spark plugs",
      likelihood: "medium",
      why: "At 98,000 miles the original plugs are near their replacement interval, and a worn plug can cause the same misfire.",
      howToConfirm: "Check your service history for a plug replacement; if none, the plugs are due.",
      partsCostLow: 60, partsCostHigh: 110, laborHoursLow: 1, laborHoursHigh: 2,
      diyDifficulty: 3, diyTime: "1–2 hours", tools: ["Spark plug socket", "Torque wrench", "Extensions"],
      diyNotes: "Doable with patience; plugs must be torqued correctly.",
      safetyCritical: false,
    },
    {
      name: "Catalytic converter damage",
      likelihood: "low",
      why: "A converter can be damaged by a long-running misfire, but it is usually the result of the misfire, not its cause.",
      howToConfirm: "Ask whether there is a P0420/P0430 code and a backpressure test after the misfire is fixed.",
      partsCostLow: 400, partsCostHigh: 800, laborHoursLow: 2, laborHoursHigh: 3,
      diyDifficulty: 4, diyTime: "3–4 hours", tools: ["Jack stands", "Penetrating oil", "Exhaust tools"],
      diyNotes: "Rusted exhaust bolts make this a hard job; best left to a shop.",
      safetyCritical: false,
    },
  ],
  quoteCheck: {
    matchedCauses: [2, 1],
    verdict: "unclear",
    justification: "insufficient_evidence",
    explanation:
      "The quote replaces the converter before the misfire's cause is confirmed. If a coil is bad and isn't replaced, a new converter can be damaged too. Fix and confirm the misfire first, then retest the converter.",
    questionsForShop: [
      "Which trouble codes did you find, and which cylinder is misfiring?",
      "Did you test the ignition coils and plugs on that cylinder?",
      "What test shows the converter itself has failed?",
      "Does the quote include labor, tax and a warranty on the converter?",
    ],
  },
  needsMoreInfo: ["Do you know the trouble codes from a scan?", "Have the spark plugs ever been replaced?"],
  tellYourMechanic:
    "Flashing check-engine light and shaking at idle and under acceleration. Please scan for misfire codes and test the coil and plug on the misfiring cylinder before replacing the catalytic converter.",
};
