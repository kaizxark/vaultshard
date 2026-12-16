import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import {
  collectBatchDownloadManifest,
  deleteItemsPermanently,
  updateDriveItem,
} from "@/lib/drive-service";
import { getActiveActor } from "@/lib/supabase";

export async function POST(req: Request) {
  try {
    const actor = await getActiveActor();
    const body = (await req.json()) as {
      action: "trash" | "restore" | "delete" | "move" | "star" | "unstar" | "download-urls";
      itemIds: string[];
      targetParentId?: string | null;
    };

    const itemIds = Array.isArray(body.itemIds) ? body.itemIds.filter(Boolean) : [];
    if (itemIds.length === 0) {
      return NextResponse.json({ error: "No items selected." }, { status: 400 });
    }

    if (body.action === "download-urls") {
      const files = await collectBatchDownloadManifest(itemIds, actor);
      return NextResponse.json({ files });
    }

    if (body.action === "delete") {
      const result = await deleteItemsPermanently(itemIds, actor);
      return NextResponse.json({ ok: true, ...result });
    }

    const results = await Promise.all(
      itemIds.map((id) => {
        switch (body.action) {
          case "trash":
            return updateDriveItem({ actor, itemId: id, trashed: true });
          case "restore":
            return updateDriveItem({ actor, itemId: id, trashed: false });
          case "move":
            return updateDriveItem({
              actor,
              itemId: id,
              parentId: body.targetParentId ?? null,
              hasParentId: true,
            });
          case "star":
            return updateDriveItem({ actor, itemId: id, starred: true });
          case "unstar":
            return updateDriveItem({ actor, itemId: id, starred: false });
          default:
            throw new Error("Unsupported batch action.");
        }
      })
    );

    return NextResponse.json({ ok: true, count: results.length });
  } catch (err) {
    return apiError(err, "Batch action failed.");
  }
}
