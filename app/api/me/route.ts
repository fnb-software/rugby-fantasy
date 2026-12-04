import { auth } from "@/auth";
import { blobKey } from "@/app/lib/players";
import { getAdminData } from "@/app/lib/adminData";
import { NextResponse } from "next/server";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  const { currentRound, teamsheets } = await getAdminData();
  // The extension passes the game's round; older versions use the admin's
  const round =
    Number(new URL(req.url).searchParams.get("round")) || currentRound;
  return NextResponse.json({
    userId: session.user.id,
    email: session.user.email,
    name: session.user.name,
    playersBlobKey: blobKey(session.user.id),
    currentRound,
    teamsheets: teamsheets[String(round)] ?? {},
  });
}
