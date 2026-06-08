import { getWeightHistory, logWeight } from "@/lib/memory/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const userId = "demo";
  const days = Number(new URL(req.url).searchParams.get("days")) || 90;
  return Response.json(getWeightHistory(userId, days));
}

export async function POST(req: Request) {
  const userId = "demo";
  try {
    const { weight_kg, day } = await req.json();
    if (typeof weight_kg !== "number" || !(weight_kg > 0)) {
      return Response.json({ error: "invalid weight_kg" }, { status: 400 });
    }
    const result = logWeight(userId, weight_kg, day);
    return Response.json(result);
  } catch (err: any) {
    return Response.json({ error: err.message }, { status: 400 });
  }
}
