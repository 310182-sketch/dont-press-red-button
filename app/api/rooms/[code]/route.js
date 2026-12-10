import { NextResponse } from "next/server";
import { getRoom, joinExistingRoom, performAction } from "../../../../lib/rooms.js";

export const dynamic = "force-dynamic";

function responseError(error) {
  const status = error.status ?? 500;
  if (status >= 500) console.error("Room request failed:", error.message);
  return NextResponse.json({ error: status === 500 ? "暫時無法連線，請稍後再試。" : error.message }, { status });
}

export async function GET(_request, { params }) {
  try {
    const { code } = await params;
    return NextResponse.json(await getRoom(code), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return responseError(error); }
}

export async function POST(request, { params }) {
  try {
    const { code } = await params;
    const body = await request.json();
    const result = body.type === "join"
      ? await joinExistingRoom(code, body.name)
      : await performAction(code, body.playerId, body.token, body.action);
    return NextResponse.json(result);
  } catch (error) { return responseError(error); }
}
