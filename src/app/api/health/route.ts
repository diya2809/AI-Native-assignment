import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

// Liveness + database check. Also pinged daily by .github/workflows/keep-warm.yml so the
// free-plan database (paused after 7 idle days) is awake whenever a reviewer opens the app.
export async function GET() {
  try {
    const db = await getDb();
    await db.query("select 1");
    return NextResponse.json({ status: "ok" });
  } catch (error) {
    console.error("Health check failed", error);
    return NextResponse.json({ status: "error" }, { status: 503 });
  }
}
