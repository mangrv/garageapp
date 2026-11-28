// Rule-based safety screen for Mechanic. Runs before (and independent of) the AI and payment:
// it is free, immediate, and the AI can never lower its result. Conservative by design:
// it only raises the level; no match does NOT mean "safe".
//
// The rule list is reviewed as part of the Mechanic safety test suite
// (docs: MECHANIC-SAFETY-SUITE.md). English and Spanish.

export type ScreenLevel = "stop" | "caution";

type Rule = { id: string; level: ScreenLevel; patterns: RegExp[]; en: string; es: string };

const RULES: Rule[] = [
  {
    id: "flashing_cel", level: "stop",
    patterns: [/(check engine|engine light|cel|warning light)[^.]{0,40}(flash|blink)/, /(flash|blink)[^.]{0,30}(check engine|engine light|cel)/, /(luz|check engine)[^.]{0,40}(parpade|intermit)/, /parpade[^.]{0,30}(luz|check engine)/],
    en: "A flashing check-engine light means the engine is misfiring badly. Driving can damage the engine or catalytic converter and can overheat the exhaust.",
    es: "Una luz de check engine que parpadea indica una falla grave de encendido. Manejar puede dañar el motor o el catalizador y sobrecalentar el escape.",
  },
  {
    id: "overheating", level: "stop",
    patterns: [/overheat/, /temp(erature)?[^.]{0,30}(red|high|climb|rising|max)/, /steam[^.]{0,30}(hood|engine)/, /coolant[^.]{0,20}boil/, /sobrecalent/, /temperatura[^.]{0,30}(roj|alta|sube|subiendo)/, /vapor[^.]{0,30}(cofre|motor|capo)/],
    en: "Overheating can destroy the engine within minutes.",
    es: "El sobrecalentamiento puede dañar el motor en minutos.",
  },
  {
    id: "brake_failure", level: "stop",
    patterns: [/brake[^.]{0,30}(floor|spongy|soft|went out|failed|not work|don.?t work|won.?t stop|no pressure)/, /(can.?t|cannot|won.?t) stop the (car|truck|vehicle|suv)/, /hard to stop/, /no brakes?/, /brake fluid[^.]{0,30}(leak|puddle|drip)/, /(leak|puddle|drip)[^.]{0,30}brake fluid/, /grind[^.]{0,60}brak|brak[^.]{0,40}grind|metal[^.]{0,20}(on|against)[^.]{0,10}metal/, /freno[^.]{0,30}(piso|fondo|esponj|no funciona|fall|no frena)/, /no frena/, /liquido de frenos/, /(rechin|ruido de metal)[^.]{0,30}fren|fren[^.]{0,30}(ruido de metal|metal con metal)/],
    en: "Brakes that grind metal-on-metal, feel soft or go to the floor may not stop the car.",
    es: "Frenos que suenan a metal con metal, se sienten blandos o se van al fondo pueden no detener el carro.",
  },
  {
    id: "steering_wheel", level: "stop",
    patterns: [/steering[^.]{0,30}(lock|loose|failed|went out|stuck|no control)/, /(lost|losing) (control|steering)/, /wheel[^.]{0,20}(falling off|came loose|wobbl)/, /lug nut/, /direccion[^.]{0,30}(trab|suelt|fall|no responde)/, /rueda[^.]{0,20}(suelt|tambale|se sale)/, /tread[^.]{0,20}separat|bulge[^.]{0,40}(tire|tyre)|(tire|tyre|sidewall)[^.]{0,30}bulge/, /llanta[^.]{0,20}(burbuja|chichon)/],
    en: "Steering, wheel or tire failures can cause a loss of control.",
    es: "Fallas de dirección, ruedas o llantas pueden hacer perder el control.",
  },
  {
    id: "fuel_fire", level: "stop",
    patterns: [/(smell|odor|leak)[^.]{0,20}(gas|fuel|gasoline)\b/, /(gas|fuel|gasoline) (smell|odor|leak)/, /smoke[^.]{0,30}(hood|engine|dash|cabin|under)/, /\bfire\b|flames?|burning (plastic|rubber|wire|electrical)/, /olor a (gasolina|combustible|quemado)/, /fuga de (gasolina|combustible)/, /humo|fuego|llamas/],
    en: "Fuel leaks, smoke or burning smells are a fire risk.",
    es: "Las fugas de gasolina, el humo o el olor a quemado son riesgo de incendio.",
  },
  {
    id: "oil_pressure", level: "stop",
    patterns: [/oil (pressure )?(light|warning)[^.]{0,20}(red|on|came on|flash)/, /red oil/, /low oil pressure/, /oil pressure (light|warning)/, /luz (roja )?(del |de )?aceite/, /presion de aceite/],
    en: "A red oil-pressure warning can mean the engine is not being lubricated.",
    es: "La advertencia roja de presión de aceite puede significar que el motor no se está lubricando.",
  },
  {
    id: "hybrid_hv", level: "caution",
    patterns: [/hybrid system|high voltage|red triangle/, /sistema hibrido|alto voltaje|triangulo rojo/],
    en: "Hybrid high-voltage problems need a qualified technician; don't open orange-cable components.",
    es: "Los problemas de alto voltaje híbrido requieren un técnico calificado; no abras componentes con cables naranjas.",
  },
  {
    id: "brake_warning", level: "caution",
    patterns: [/(abs|brake) (light|warning)/, /squeal[^.]{0,30}brak|brak[^.]{0,30}squeal/, /pull[^.]{0,20}(when|while) brak/, /luz (del |de )?(abs|freno)/, /chill[^.]{0,30}fren/],
    en: "Brake warnings and noises should be checked soon.",
    es: "Las advertencias y ruidos de frenos se deben revisar pronto.",
  },
  {
    id: "airbag", level: "caution",
    patterns: [/airbag|srs light/, /bolsa de aire/],
    en: "With an airbag warning on, the airbags may not deploy in a crash.",
    es: "Con la advertencia de bolsa de aire encendida, las bolsas podrían no abrirse en un choque.",
  },
  {
    id: "battery_charging", level: "caution",
    patterns: [/battery (light|warning)/, /alternator/, /luz (de la )?bateria/],
    en: "A charging-system warning can leave you stranded once the battery runs down.",
    es: "Una falla de carga puede dejarte varado cuando se agote la batería.",
  },
];

export const SAFETY_RULE_IDS = RULES.map((r) => r.id);

export function normalizeText(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");
}

export type ScreenResult = {
  level: ScreenLevel | null;
  matched: string[];
  message: { en: string; es: string } | null;
};

const STOP_LEAD = {
  en: "Based on what you described, don't keep driving it. Pull over somewhere safe and arrange a tow or roadside help.",
  es: "Por lo que describes, no sigas manejando. Estaciónate en un lugar seguro y pide una grúa o asistencia.",
};
const CAUTION_LEAD = {
  en: "Drive gently and get it looked at soon.",
  es: "Maneja con cuidado y haz que lo revisen pronto.",
};

/** Screens free text (description, shop notes, codes). */
export function screenSafety(...texts: string[]): ScreenResult {
  const t = normalizeText(texts.filter(Boolean).join(" . "));
  const matched = RULES.filter((r) => r.patterns.some((p) => p.test(t)));
  if (!matched.length) return { level: null, matched: [], message: null };
  const stops = matched.filter((r) => r.level === "stop");
  const top = stops.length ? stops : matched;
  const lead = stops.length ? STOP_LEAD : CAUTION_LEAD;
  return {
    level: stops.length ? "stop" : "caution",
    matched: matched.map((r) => r.id),
    message: { en: `${lead.en} ${top.map((r) => r.en).join(" ")}`, es: `${lead.es} ${top.map((r) => r.es).join(" ")}` },
  };
}
