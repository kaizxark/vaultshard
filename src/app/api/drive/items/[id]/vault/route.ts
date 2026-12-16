import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import { runVaultAction } from "@/lib/drive-service";
import { getActiveActor } from "@/lib/supabase";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const actor = await getActiveActor();
    const body = (await req.json()) as { action: "mirror" | "verify" };
    if (body.action !== "mirror" && body.action !== "verify") {
      return NextResponse.json({ error: "Invalid vault action." }, { status: 400 });
    }
    const result = await runVaultAction(id, body.action, actor);
    return NextResponse.json(result);
  } catch (err) {
    return apiError(err, "Vault operation failed.");
  }
}
