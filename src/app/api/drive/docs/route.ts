import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import { createNativeDoc } from "@/lib/drive-service";
import { getActiveActor } from "@/lib/supabase";

export async function POST(req: Request) {
  try {
    const actor = await getActiveActor();
    const body = (await req.json()) as {
      itemType: "doc" | "sheet" | "code";
      name: string;
      parentId?: string | null;
      initialContent?: string;
      language?: string;
    };

    if (!body.name?.trim()) {
      return NextResponse.json({ error: "Document name is required." }, { status: 400 });
    }
    if (!["doc", "sheet", "code"].includes(body.itemType)) {
      return NextResponse.json({ error: "Invalid document type." }, { status: 400 });
    }

    const item = await createNativeDoc({
      actor,
      itemType: body.itemType,
      name: body.name,
      parentId: body.parentId ?? null,
      initialContent: body.initialContent,
      language: body.language,
    });

    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    return apiError(err, "Failed to create cloud document.");
  }
}
