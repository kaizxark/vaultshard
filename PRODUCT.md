# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js (App Router, React, TypeScript, Tailwind CSS) deployed on Vercel (`vaultshard.vercel.app`), backed by Vercel Blob (`vaultshard-node-1` in `iad1`) and Supabase (PostgreSQL `vaultshard` schema, Supabase Auth, and three private Supabase Storage bucket nodes `vaultshard-node-2`, `vaultshard-node-3`, `vaultshard-node-4`). Chosen by user in setup round.

## Users

- **Primary users:** Cloud engineering students, faculty evaluators (`Mrs. Navyashree R`, Dept. of CSE(DS), SSIT Tumkur), and developers demonstrating or testing distributed fault-tolerant cloud storage.
- **Situation & job:** Uploading files, inspecting how binary data splits into SHA-256 verified chunks across independent storage nodes, simulating node outages and replica corruption, verifying automated recovery, managing file versions, and issuing protected share links.

## Product Purpose

VaultShard is a distributed cloud storage and file management platform that prevents single-server data loss by splitting uploaded files into fixed-size chunks, computing SHA-256 cryptographic checksums, placing primary and redundant replicas across four independent cloud storage nodes using a weighted scoring algorithm, monitoring node health, and automatically recovering missing or corrupted replicas.

## Positioning

Unlike opaque single-bucket file managers, VaultShard exposes every chunk boundary, SHA-256 digest, weighted node allocation score, cross-provider replica placement, and automated self-healing recovery live in the console.

## Operating Context

- Live production deployment at `https://vaultshard.vercel.app` paired with GitHub repository `https://github.com/kaizxark/vaultshard`.
- Evaluators and visitors arrive directly into an operational cluster workspace seeded with real distributed files, with full upload/simulate/recover/share capabilities immediately testable and optional Supabase Auth sign-in for private personal vaults.

## Capabilities and Constraints

- Chunked file upload (default 256 KB chunks, client-chunked to bypass serverless 4.5 MB request body ceilings, supporting up to 25 MB files).
- Four independent storage nodes: Node 1 on Vercel Blob (`iad1`), Nodes 2–4 on isolated private Supabase Storage buckets (`vaultshard-node-2`, `vaultshard-node-3`, `vaultshard-node-4`).
- Configurable replication factor (`R=2` or `R=3`) with node anti-affinity.
- Weighted node scoring across free capacity, utilization headroom, latency/health, and replica anti-affinity.
- Real SHA-256 integrity verification on upload, download reconstruction, and bit-rot simulation + self-healing.
- File versioning (`v1`, `v2`, ...), version restore, and orphan chunk cleanup.
- Expiring, password-protected (`scrypt`), download-limited, revocable share links at `/s/[token]`.
- Real-time cluster analytics and Prometheus-formatted `/api/metrics`.

## Brand Commitments

- Single unified identifier `vaultshard` / **VaultShard** across GitHub, Vercel (`https://vaultshard.vercel.app`), codebase, and academic project report.
- Academic project team for SSIT Dept. of CSE(DS) (Cloud Computing `22DS702`, 7th semester): Sayyada Rida Aman (`23DS045`), Shaik Mohammed Ehtesham (`23DS047`), T N Poornesh (`23DS052`), guided by Mrs. Navyashree R.

## Evidence on Hand

- Live storage infrastructure provisioned (`vaultshard-node-1` Vercel Blob + Supabase buckets `vaultshard-node-2`, `vaultshard-node-3`, `vaultshard-node-4` + Postgres schema `vaultshard`).
- All cluster metrics, chunk placements, checksums, and recovery events must reflect real database and storage operations—no fabricated benchmarks or synthetic hardcoded telemetry.

## Product Principles

1. **Verifiable transparency:** Every storage placement, checksum check, node outage, and recovery step maps to real persisted database records and real binary chunk objects.
2. **Zero-friction evaluation:** First-time visitors can immediately inspect real distributed chunks, trigger fault simulations, and upload files without hitting an empty wall.
3. **Fault-first clarity:** Degraded, offline, under-replicated, and corrupted states stand out unambiguously with one-click recovery paths.
4. **Precision density:** Tabular numerals, full hex digests on inspection, and clear spatial relationships replace generic marketing chrome.
