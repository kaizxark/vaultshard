import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import {
  deleteItemsPermanently,
  getItemDetails,
  saveNativeDocContent,
  updateDriveItem,
} from "@/lib/drive-service";
import { getActiveActor } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const actor = await getActiveActor();
    const details = await getItemDetails(id, actor);
    return NextResponse.json(details);
  } catch (err) {
    return apiError(err, "Failed to load item details.");
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const actor = await getActiveActor();
    const body = (await req.json()) as {
      name?: string;
      parentId?: string | null;
      folderColor?: string | null;
      description?: string;
      tags?: string[];
      starred?: boolean;
      trashed?: boolean;
      content?: string;
      plainText?: string;
      versionNote?: string;
      createNewVersion?: boolean;
    };

    if (body.content !== undefined) {
      const updated = await saveNativeDocContent({
        actor,
        itemId: id,
        content: body.content,
        plainText: body.plainText,
        note: body.versionNote,
        createNewVersion: body.createNewVersion,
      });
      return NextResponse.json({ item: updated });
    }

    const updated = await updateDriveItem({
      actor,
      itemId: id,
      name: body.name,
      parentId: body.parentId,
      hasParentId: Object.prototype.hasOwnProperty.call(body, "parentId"),
      folderColor: body.folderColor,
      description: body.description,
      tags: body.tags,
      starred: body.starred,
      trashed: body.trashed,
    });

    return NextResponse.json({ item: updated });
  } catch (err) {
    return apiError(err, "Failed to update item.");
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const actor = await getActiveActor();
    const result = await deleteItemsPermanently([id], actor);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return apiError(err, "Failed to delete item.");
  }
}
