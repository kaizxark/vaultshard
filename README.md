# VaultShard Drive

**Intelligent Cloud Drive & Workspace** — built with Next.js (App Router, React 19, TypeScript, Tailwind CSS), Supabase (PostgreSQL + Auth + Storage), and Vercel Blob.

Live Deployment: [https://vaultshard.vercel.app](https://vaultshard.vercel.app)  
Repository: [https://github.com/kaizxark/vaultshard](https://github.com/kaizxark/vaultshard)

---

## Key Capabilities

- **Full Cloud Drive Hierarchy:** Nested folders with custom colors, collapsible sidebar folder tree, clickable breadcrumbs, drag-and-drop moves, Grid & List views, multi-select (`Shift+Click`, `Ctrl/Cmd+Click`, `Ctrl/Cmd+A`), and instant search with Type/Owner filters.
- **Direct-to-Cloud Streaming Uploads:** Upload individual files, multiple files, or entire directory trees via drag-and-drop or the folder picker with live progress tracking and automatic SHA-256 verification.
- **Built-In Cloud Productivity Suite:**
  - **VaultDocs (`.vdoc`):** Rich-text editor with headings, formatting, tables, word count, HTML export, print-to-PDF, and version snapshots.
  - **VaultSheets (`.vsheet` & `.csv`):** Multi-tab spreadsheet editor with live formula engine (`=SUM()`, `=AVERAGE()`, `=MIN()`, `=MAX()`, `=COUNT()`, cell references), column sorting, and CSV export.
  - **VaultCode & Markdown:** Line-numbered code editor with find, copy, and live Markdown split preview.
- **Rich File Preview Lightbox:** View Images (with zoom & rotation), PDFs, Video, Audio, Docs, Sheets, and Code in a full-screen viewer with arrow-key navigation and inline comment threads.
- **Client-Streamed ZIP Downloads:** Download multiple selected items or entire nested folders as a ZIP archive directly in the browser via `fflate`.
- **Granular Sharing & Public Links:** Invite collaborators by email (`Viewer`, `Commenter`, `Editor`) with recursive folder access (`Shared with me`), or generate public `/s/[token]` links with optional password protection (`scrypt`), expiration, download limits, and QR codes.
- **Storage Analytics & Multi-Cloud Vault Protection:** Storage breakdown by category, exact SHA-256 duplicate file finder, and optional multi-cloud mirroring across Supabase Storage and Vercel Blob with automated bit-rot verification & self-healing.
- **Power Productivity:** `Ctrl/Cmd + K` Command Palette, keyboard shortcuts (`F2`, `Enter`, `Delete`, `Ctrl/Cmd + A`, `Esc`), and Daylight / Obsidian Dark theme toggle.

## Local Development

1. Copy `.env.example` to `.env.local` and configure your Supabase and Vercel Blob environment variables.
2. Install dependencies and run the dev server:

```bash
npm install
npm run dev
```

3. Run typecheck, lint, and production build:

```bash
npm run typecheck
npm run lint
npm run build
```
