import { getProfile, updateProfile, clearProfile } from "@/lib/memory/store";
import { clearTranscript } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const userId = "demo";
  const profile = getProfile(userId);
  if (!profile) {
    return Response.json({ error: "profile not found" }, { status: 404 });
  }
  return Response.json(profile);
}

export async function POST(req: Request) {
  const userId = "demo";
  try {
    const fields = await req.json();
    const result = updateProfile(userId, fields);
    return Response.json(result);
  } catch (err: any) {
    return Response.json({ error: err.message }, { status: 400 });
  }
}

// 重置档案：清空后即可在前端体验新用户建档引导（保留饮食/体重历史）。
// 同时清掉内存里的对话历史，避免旧对话污染 AI 开场。
export async function DELETE() {
  const userId = "demo";
  clearTranscript(userId);
  return Response.json(clearProfile(userId));
}
