import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";

import { callGarageAIText, aiUnavailableResponse, parseJsonObjectFromModelText } from "@/lib/ai-provider";
import { buildForecastPrompt, computeForecast } from "@/lib/forecast";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ carId: string }> }
) {
  let session;
  try { session = await requireSession(); } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { carId } = await params;
  const car = await prisma.car.findFirst({ where: { id: carId, userId: session.userId } });
  if (!car) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const forecast = await (prisma as any).maintenanceForecast.findUnique({ where: { carId } });
  if (!forecast) return NextResponse.json({ items: null });
  return NextResponse.json({ items: JSON.parse(forecast.items), generatedAt: forecast.generatedAt });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ carId: string }> }
) {
  let session;
  try { session = await requireSession(); } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { carId } = await params;

  const car = await prisma.car.findFirst({
    where: { id: carId, userId: session.userId },
    include: {
      serviceRecords: {
        orderBy: { serviceDate: "desc" },
        select: { title: true, serviceType: true, serviceDate: true, mileage: true },
      },
    },
  });
  if (!car) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const mileage = car.mileage;
  const specs = await (prisma as any).vehicleSpecs.findUnique({ where: { carId } });
  const records = car.serviceRecords.map((r) => ({
    title: r.title, serviceType: r.serviceType as string | null, serviceDate: r.serviceDate, mileage: r.mileage,
  }));
  const prompt = buildForecastPrompt(
    { label: [car.year, car.make, car.model, car.trim].filter(Boolean).join(" "), mileage, transmission: (car as any).transmission ?? null, specs },
    records,
  );

  try {
    const text = await callGarageAIText({ feature: "forecast", userId: session.userId, prompt, json: true });
    const items = computeForecast(parseJsonObjectFromModelText(text), records, mileage);
    if (!items.length) throw new Error("Forecast returned no usable items");

    await (prisma as any).maintenanceForecast.upsert({
      where: { carId },
      create: { id: `${carId}-forecast`, carId, items: JSON.stringify(items), updatedAt: new Date() },
      update: { items: JSON.stringify(items), updatedAt: new Date(), generatedAt: new Date() },
    });

    return NextResponse.json({ items, generatedAt: new Date() });
  } catch (e) {
    const unavailable = aiUnavailableResponse(e);
    if (unavailable) return unavailable;
    console.error("Forecast error:", e);
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
