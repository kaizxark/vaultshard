import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import { listDriveItems } from "@/lib/drive-service";
import { ensureDriveSeeded } from "@/lib/seed";
import { getActiveActor } from "@/lib/supabase";
import type { DriveView } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await ensureDriveSeeded();
    const actor = await getActiveActor();
    const url = new URL(req.url);

    const view = (url.searchParams.get("view") || "my-drive") as DriveView;
    const parentId = url.searchParams.get("parentId") || null;
    const query = url.searchParams.get("q") || "";
    const filterType = url.searchParams.get("type") || "all";
    const filterOwner = url.searchParams.get("owner") || "all";
    const sortBy = (url.searchParams.get("sort") || undefined) as
      | "name"
      | "updated_at"
      | "size_bytes"
      | "last_opened_at"
      | undefined;
    const sortDir = (url.searchParams.get("dir") || undefined) as "asc" | "desc" | undefined;

    const result = await listDriveItems({
      actor,
      view,
      parentId,
      query,
      filterType,
      filterOwner,
      sortBy,
      sortDir,
    });

    return NextResponse.json(result);
  } catch (err) {
    return apiError(err, "Failed to load drive items.");
  }
}
