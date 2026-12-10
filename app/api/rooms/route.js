import { NextResponse } from "next/server";
import { createNewRoom } from "../../../lib/rooms.js";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const body = await request.json();
    return NextResponse.json(await createNewRoom(body.name), { status: 201 });
  } catch (error) {
    const status = error.status ?? 500;
    if (status >= 500) console.error("Room creation failed:", error.message);
    return NextResponse.json({ error: status === 500 ? "建立房間失敗，請稍後再試。" : error.message }, { status });
  }
}
