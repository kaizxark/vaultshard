import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import { createFolder } from "@/lib/drive-service";
import { getActiveActor } from "@/lib/supabase";

export async function POST(req: Request) {
  try {
    const actor = await getActiveActor();
    const body = (await req.json()) as {
      name: string;
      parentId?: string | null;
      folderColor?: string | null;
      tags?: string[];
    };

    if (!body.name?.trim()) {
      return NextResponse.json({ error: "Folder name is required." }, { status: 400 });
    }

    const folder = await createFolder({
      actor,
      name: body.name,
      parentId: body.parentId ?? null,
      folderColor: body.folderColor ?? null,
      tags: body.tags,
    });

    return NextResponse.json({ item: folder }, { status: 201 });
  } catch (err) {
    return apiError(err, "Failed to create folder.");
  }
}
