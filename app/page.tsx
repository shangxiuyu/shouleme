import Chat from "@/components/Chat";
import { getTodayLog, getProfile } from "@/lib/memory/store";

export const dynamic = "force-dynamic";

export default function Page() {
  const today = getTodayLog("demo");
  const profile = getProfile("demo");
  return <Chat initialToday={today} profile={profile} />;
}
