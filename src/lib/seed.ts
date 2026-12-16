import { generateShareToken, sha256Hex } from "./crypto";
import { createFolder, createNativeDoc } from "./drive-service";
import { mirrorBufferToMultiCloud, uploadServerBuffer, buildStorageObjectPath, DRIVE_BUCKET } from "./storage";
import { getServiceDb } from "./supabase";
import type { DriveActor } from "./types";

let seedPromise: Promise<void> | null = null;
let seedVerified = false;

export async function ensureDriveSeeded(): Promise<void> {
  if (seedVerified) return;
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    let completed = false;
    try {
      const demoId = process.env.VAULTSHARD_DEMO_USER_ID?.trim();
      const demoEmail =
        process.env.VAULTSHARD_DEMO_EMAIL?.trim() || "demo@vaultshard.vercel.app";
      if (!demoId) return;

      const db = getServiceDb();
      const { count } = await db
        .from("drive_items")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", demoId);

      if ((count ?? 0) > 0) {
        completed = true;
        return;
      }

      await db.from("users").upsert(
        {
          user_id: demoId,
          username: "demo-workspace",
          display_name: "Demo Workspace",
          email: demoEmail,
          password_hash: "supabase_auth",
          role: "demo",
          avatar_color: "#1a73e8",
          quota_bytes: 5368709120,
        },
        { onConflict: "user_id" }
      );

      const actor: DriveActor = {
        id: demoId,
        email: demoEmail,
        username: "demo-workspace",
        displayName: "Demo Workspace",
        avatarColor: "#1a73e8",
        quotaBytes: 5368709120,
        isDemo: true,
      };

      // 1. Folders with iconic Drive colors
      const [productFolder, designFolder, financeFolder, codeFolder] = await Promise.all([
        createFolder({
          actor,
          name: "Product & Architecture",
          folderColor: "#1a73e8",
          tags: ["roadmap", "cloud"],
        }),
        createFolder({
          actor,
          name: "Design & Media",
          folderColor: "#e67c73",
          tags: ["assets", "diagrams"],
        }),
        createFolder({
          actor,
          name: "Finance & Sheets",
          folderColor: "#188038",
          tags: ["budget", "2026"],
        }),
        createFolder({
          actor,
          name: "Code & Snippets",
          folderColor: "#8e24aa",
          tags: ["typescript", "sdk"],
        }),
      ]);

      // 2. Root Cloud Welcome Doc
      const welcomeDoc = await createNativeDoc({
        actor,
        itemType: "doc",
        name: "Welcome to VaultShard Drive",
        initialContent:
          `<h1>Welcome to VaultShard Drive</h1>` +
          `<p><strong>VaultShard Drive</strong> combines the complete Google Drive workspace experience with native Cloud Docs, Interactive Formula Sheets, Code Editing, and Multi-Cloud Cryptographic Redundancy.</p>` +
          `<h2>What you can do right here</h2>` +
          `<ul>` +
          `<li><strong>Drag &amp; Drop Anywhere:</strong> Drop files or entire folders directly from your desktop into any folder or breadcrumb.</li>` +
          `<li><strong>Cloud Suite Built-In:</strong> Edit rich documents (<code>.vdoc</code>), live spreadsheets with formulas like <code>=SUM(E2:E5)</code> (<code>.vsheet</code>), and syntax-highlighted code files directly in the browser.</li>` +
          `<li><strong>Smart Multi-Select &amp; Instant ZIP:</strong> Select multiple files or folders with <code>Ctrl/Cmd+Click</code> or <code>Shift+Click</code> and download them as a streamed ZIP archive.</li>` +
          `<li><strong>Share with Granular Roles:</strong> Invite collaborators as Viewer, Commenter, or Editor, or create expiring, password-locked public links with QR codes.</li>` +
          `<li><strong>Multi-Cloud Vault Protection:</strong> Mirror critical files simultaneously to Vercel Blob and Supabase Storage with one-click SHA-256 bit-rot verification.</li>` +
          `</ul>` +
          `<h2>Power Keyboard Shortcuts</h2>` +
          `<ul>` +
          `<li><code>Ctrl/Cmd + K</code> — Open Quick Command Palette</li>` +
          `<li><code>Space</code> or <code>Enter</code> — Preview or open selected item</li>` +
          `<li><code>F2</code> — Rename selected item</li>` +
          `<li><code>Delete</code> — Move selected items to Trash</li>` +
          `<li><code>Ctrl/Cmd + A</code> — Select all items in current folder</li>` +
          `</ul>`,
      });

      // 3. Product Spec Doc inside Product & Architecture
      const specDoc = await createNativeDoc({
        actor,
        parentId: productFolder.id,
        itemType: "doc",
        name: "Cloud Storage Architecture Spec",
        initialContent:
          `<h1>VaultShard Cloud Architecture Spec</h1>` +
          `<p>Status: <strong>Production Ready</strong> · Replication: <strong>Supabase Storage + Vercel Blob</strong></p>` +
          `<h2>1. Direct-to-Cloud Streaming Uploads</h2>` +
          `<p>Large files bypass serverless request limits using signed direct-upload tokens with real-time browser upload progress tracking and SHA-256 verification.</p>` +
          `<h2>2. Recursive Folder Sharing</h2>` +
          `<p>Permissions granted on a parent folder inherit dynamically across all nested subfolders and documents for Viewer, Commenter, and Editor roles.</p>` +
          `<h2>3. Version Snapshots &amp; Recovery</h2>` +
          `<p>Every file upload and native doc save captures an immutable version snapshot with one-click restore.</p>`,
      });

      // 4. Interactive Cloud Spreadsheet with real live formulas
      const budgetSheet = await createNativeDoc({
        actor,
        parentId: financeFolder.id,
        itemType: "sheet",
        name: "2026 Cloud Infrastructure Budget",
        initialContent: JSON.stringify({
          title: "2026 Cloud Infrastructure Budget",
          activeTab: 0,
          updatedAt: new Date().toISOString(),
          tabs: [
            {
              name: "Q1-Q4 Forecast",
              columns: ["A", "B", "C", "D", "E", "F"],
              rows: [
                ["Service", "Region", "Units", "Monthly ($)", "Annual ($)", "Status"],
                ["Supabase Postgres + Auth", "ap-northeast-1", "1", "25", "=C2*D2*12", "Active"],
                ["Object Storage Primary", "multi-region", "500", "0.021", "=C3*D3*12", "Active"],
                ["Vercel Edge Functions", "iad1", "1", "20", "=C4*D4*12", "Active"],
                ["Vercel Blob Mirror", "global", "100", "0.15", "=C5*D5*12", "Active"],
                ["Total Cloud Spend", "", "", "=SUM(D2:D5)", "=SUM(E2:E5)", "On Budget"],
                ["Average Item Cost", "", "", "=AVERAGE(D2:D5)", "=AVERAGE(E2:E5)", "Calculated"],
                ["Peak Single Line", "", "", "=MAX(D2:D5)", "=MAX(E2:E5)", "Tracked"],
              ],
            },
            {
              name: "Team Seats",
              columns: ["A", "B", "C", "D"],
              rows: [
                ["Department", "Seats", "Cost/Seat", "Monthly Total"],
                ["Engineering", "12", "18", "=B2*C2"],
                ["Product & Design", "6", "18", "=B3*C3"],
                ["Operations", "4", "15", "=B4*C4"],
                ["Total", "=SUM(B2:B4)", "", "=SUM(D2:D4)"],
              ],
            },
          ],
        }),
      });

      // 5. Markdown Release Checklist at Root (starred)
      const checklistFile = await createNativeDoc({
        actor,
        itemType: "code",
        name: "launch-checklist.md",
        language: "markdown",
        initialContent:
          `# VaultShard Drive v2.0 Launch Checklist\n\n` +
          `- [x] Direct-to-cloud signed uploads & signed CDN streaming\n` +
          `- [x] Folder tree navigation, drag-and-drop move, and colored folders\n` +
          `- [x] Native Cloud Docs (.vdoc) & Formula Spreadsheets (.vsheet)\n` +
          `- [x] Multi-select batch ZIP download via client streaming\n` +
          `- [x] Collaborator sharing + Password/Expiry/QR share links\n` +
          `- [x] Multi-Cloud Vault mirror (Vercel Blob + Supabase Storage)\n`,
      });

      // 6. Code file inside Code & Snippets
      await createNativeDoc({
        actor,
        parentId: codeFolder.id,
        itemType: "code",
        name: "drive-sdk-example.ts",
        language: "typescript",
        initialContent:
          `// VaultShard Drive TypeScript Client Snippet\n` +
          `export interface UploadResult {\n` +
          `  itemId: string;\n` +
          `  checksumSha256: string;\n` +
          `  vaultMirrored: boolean;\n` +
          `}\n\n` +
          `export async function verifyIntegrity(itemId: string): Promise<boolean> {\n` +
          `  const res = await fetch(\`/api/drive/items/\${itemId}/vault\`, {\n` +
          `    method: "POST",\n` +
          `    headers: { "Content-Type": "application/json" },\n` +
          `    body: JSON.stringify({ action: "verify" }),\n` +
          `  });\n` +
          `  const data = await res.json();\n` +
          `  return Boolean(data.ok);\n` +
          `}\n`,
      });

      // 7. Rich SVG Visual Asset in Design & Media (renders live thumbnail in Grid & Lightbox!)
      const diagramSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" width="960" height="540">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f8fafc"/>
      <stop offset="100%" stop-color="#e8f0fe"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#1a73e8"/>
      <stop offset="100%" stop-color="#0d652d"/>
    </linearGradient>
  </defs>
  <rect width="960" height="540" rx="24" fill="url(#bg)"/>
  <rect x="48" y="42" width="864" height="64" rx="14" fill="#ffffff" stroke="#dadce0"/>
  <circle cx="84" cy="74" r="14" fill="#1a73e8"/>
  <text x="112" y="80" font-family="system-ui, sans-serif" font-size="22" font-weight="700" fill="#202124">VaultShard Drive — Multi-Cloud Storage Topology</text>
  <rect x="64" y="150" width="240" height="140" rx="16" fill="#ffffff" stroke="#1a73e8" stroke-width="2"/>
  <text x="88" y="192" font-family="system-ui, sans-serif" font-size="18" font-weight="700" fill="#1a73e8">Browser Workspace</text>
  <text x="88" y="222" font-family="system-ui, sans-serif" font-size="14" fill="#5f6368">• WebCrypto SHA-256</text>
  <text x="88" y="246" font-family="system-ui, sans-serif" font-size="14" fill="#5f6368">• Direct Signed Uploads</text>
  <text x="88" y="270" font-family="system-ui, sans-serif" font-size="14" fill="#5f6368">• Client ZIP Streaming</text>
  <line x1="304" y1="220" x2="360" y2="220" stroke="url(#accent)" stroke-width="4" stroke-dasharray="6 4"/>
  <rect x="360" y="150" width="240" height="140" rx="16" fill="#ffffff" stroke="#0d652d" stroke-width="2"/>
  <text x="384" y="192" font-family="system-ui, sans-serif" font-size="18" font-weight="700" fill="#0d652d">Supabase Storage</text>
  <text x="384" y="222" font-family="system-ui, sans-serif" font-size="14" fill="#5f6368">• Private Bucket Vault</text>
  <text x="384" y="246" font-family="system-ui, sans-serif" font-size="14" fill="#5f6368">• Postgres + RLS Graph</text>
  <text x="384" y="270" font-family="system-ui, sans-serif" font-size="14" fill="#5f6368">• Signed CDN Range URLs</text>
  <line x1="600" y1="220" x2="656" y2="220" stroke="url(#accent)" stroke-width="4" stroke-dasharray="6 4"/>
  <rect x="656" y="150" width="240" height="140" rx="16" fill="#ffffff" stroke="#9334e6" stroke-width="2"/>
  <text x="680" y="192" font-family="system-ui, sans-serif" font-size="18" font-weight="700" fill="#9334e6">Vercel Blob Mirror</text>
  <text x="680" y="222" font-family="system-ui, sans-serif" font-size="14" fill="#5f6368">• Edge Redundancy</text>
  <text x="680" y="246" font-family="system-ui, sans-serif" font-size="14" fill="#5f6368">• Bit-Rot Auto-Heal</text>
  <text x="680" y="270" font-family="system-ui, sans-serif" font-size="14" fill="#5f6368">• Global Fast Retrieval</text>
  <rect x="64" y="330" width="832" height="156" rx="16" fill="#ffffff" stroke="#dadce0"/>
  <text x="92" y="370" font-family="system-ui, sans-serif" font-size="18" font-weight="600" fill="#202124">Native Cloud Suite Included</text>
  <rect x="92" y="394" width="240" height="66" rx="12" fill="#e8f0fe"/>
  <text x="114" y="424" font-family="system-ui, sans-serif" font-size="15" font-weight="600" fill="#1967d2">VaultDocs (.vdoc)</text>
  <text x="114" y="446" font-family="system-ui, sans-serif" font-size="13" fill="#3c4043">Rich text + Version snapshots</text>
  <rect x="356" y="394" width="240" height="66" rx="12" fill="#e6f4ea"/>
  <text x="378" y="424" font-family="system-ui, sans-serif" font-size="15" font-weight="600" fill="#137333">VaultSheets (.vsheet)</text>
  <text x="378" y="446" font-family="system-ui, sans-serif" font-size="13" fill="#3c4043">Live formulas + CSV export</text>
  <rect x="620" y="394" width="248" height="66" rx="12" fill="#f3e8fd"/>
  <text x="642" y="424" font-family="system-ui, sans-serif" font-size="15" font-weight="600" fill="#7627bb">VaultCode &amp; Previews</text>
  <text x="642" y="446" font-family="system-ui, sans-serif" font-size="13" fill="#3c4043">PDF, Media, Code &amp; Shares</text>
</svg>`;

      const svgBytes = Buffer.from(diagramSvg, "utf8");
      const svgChecksum = sha256Hex(svgBytes);
      const { data: svgItem } = await db
        .from("drive_items")
        .insert({
          owner_id: demoId,
          parent_id: designFolder.id,
          name: "vaultshard-architecture-diagram.svg",
          item_type: "file",
          mime_type: "image/svg+xml",
          extension: "svg",
          size_bytes: svgBytes.byteLength,
          storage_bucket: DRIVE_BUCKET,
          checksum_sha256: svgChecksum,
          current_version: 1,
          tags: ["architecture", "svg"],
          description: "High-resolution multi-cloud VaultShard architecture diagram.",
          is_demo: true,
          upload_status: "ready",
        })
        .select("*")
        .single();

      if (svgItem) {
        const svgPath = buildStorageObjectPath(demoId, svgItem.id, 1, svgItem.name);
        await uploadServerBuffer(svgPath, svgBytes, "image/svg+xml", DRIVE_BUCKET);
        let mirrorInfo = { mirrorUrl: null as string | null, mirrorBucket: "", mirrorPath: "" };
        try {
          const m = await mirrorBufferToMultiCloud({
            ownerId: demoId,
            itemId: svgItem.id,
            version: 1,
            filename: svgItem.name,
            bytes: svgBytes,
            contentType: "image/svg+xml",
          });
          mirrorInfo = m;
        } catch {
          // Safe if blob unavailable during seed
        }
        await Promise.all([
          db
            .from("drive_items")
            .update({
              storage_path: svgPath,
              mirror_url: mirrorInfo.mirrorUrl,
              mirror_bucket: mirrorInfo.mirrorBucket || null,
              mirror_path: mirrorInfo.mirrorPath || null,
              metadata: { vaultProtected: Boolean(mirrorInfo.mirrorUrl) },
            })
            .eq("id", svgItem.id),
          db.from("item_versions").insert({
            item_id: svgItem.id,
            version_number: 1,
            size_bytes: svgBytes.byteLength,
            storage_bucket: DRIVE_BUCKET,
            storage_path: svgPath,
            mirror_url: mirrorInfo.mirrorUrl,
            checksum_sha256: svgChecksum,
            created_by: demoId,
            note: "Initial diagram upload + multi-cloud mirror",
          }),
        ]);
      }

      // 8. Star key items & add helpful comments + 1 public share link
      await Promise.all([
        db.from("item_stars").insert([
          { user_id: demoId, item_id: welcomeDoc.id },
          { user_id: demoId, item_id: budgetSheet.id },
          { user_id: demoId, item_id: checklistFile.id },
        ]),
        db.from("item_comments").insert([
          {
            item_id: specDoc.id,
            author_id: demoId,
            author_name: "Demo Workspace",
            author_email: demoEmail,
            body: "Direct-to-cloud signed uploads and recursive folder permissions are live across all folders.",
          },
          {
            item_id: budgetSheet.id,
            author_id: demoId,
            author_name: "Demo Workspace",
            author_email: demoEmail,
            body: "Try editing any monthly unit price cell — the =SUM() and =AVERAGE() cells recalculate live!",
          },
        ]),
        db.from("share_links").insert({
          item_id: welcomeDoc.id,
          token: generateShareToken(),
          access_role: "viewer",
          allow_download: true,
          created_by: demoId,
        }),
      ]);
      completed = true;
    } finally {
      if (completed) seedVerified = true;
      seedPromise = null;
    }
  })();

  return seedPromise;
}
