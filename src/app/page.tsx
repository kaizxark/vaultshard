import { DriveWorkspace } from "@/components/DriveWorkspace";
import { listDriveItems } from "@/lib/drive-service";
import { ensureDriveSeeded } from "@/lib/seed";
import { getActiveActor } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let initialData = null;
  try {
    await ensureDriveSeeded();
    const actor = await getActiveActor();
    initialData = await listDriveItems({
      actor,
      view: "my-drive",
      parentId: null,
    });
  } catch {
    // Graceful client fallback if server preload fails unexpectedly
    initialData = null;
  }

  return <DriveWorkspace initialData={initialData} />;
}
