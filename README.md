# VaultShard

**Distributed Cloud Storage and File Management System**

Live Deployment: [https://vaultshard.vercel.app](https://vaultshard.vercel.app)  
Repository: [https://github.com/kaizxark/vaultshard](https://github.com/kaizxark/vaultshard)

---

## Overview

VaultShard is a full-stack distributed cloud storage platform built with **Next.js (App Router, React, TypeScript)**, **Supabase (PostgreSQL + Auth + Storage)**, and **Vercel Blob**. Rather than storing files in a single monolithic bucket, VaultShard slices files into binary chunks in the browser, computes cryptographic **SHA-256** checksums per chunk and per file version, ranks storage nodes using an **intelligent weighted scoring algorithm**, distributes redundant replicas across four independent cloud storage pools, monitors node health, and automatically heals missing or corrupted replicas.

## Storage Architecture

| Layer | Technology | Role |
|---|---|---|
| Frontend & API Gateway | Next.js 16 (React 19, TypeScript, Tailwind CSS) | Chunked upload pipeline, console UI, API routes, Prometheus `/api/metrics` |
| Metadata & Telemetry | PostgreSQL (`vaultshard` schema on Supabase) | Tracks `users`, `files`, `file_versions`, `chunks`, `storage_nodes`, `chunk_replicas`, `share_links`, `system_events`, `retrieval_samples` |
| Storage Node 1 (`node-iad1`) | Vercel Blob (`vaultshard-node-1`, `iad1`) | US-East primary/replica blob store |
| Storage Node 2 (`node-nrt1`) | Supabase Storage (`vaultshard-node-2`) | AP-Northeast independent private bucket |
| Storage Node 3 (`node-eu1`) | Supabase Storage (`vaultshard-node-3`) | EU logical replica private bucket |
| Storage Node 4 (`node-bom1`) | Supabase Storage (`vaultshard-node-4`) | AP-South logical replica private bucket |
| Authentication | Supabase Auth (`@supabase/ssr`) | Email/password private vaults plus zero-friction Demo Cluster mode |

## Core Capabilities

- **Chunked Ingest & SHA-256 Integrity**: Browser-side file slicing (128 KB / 256 KB / 512 KB) with WebCrypto SHA-256 hashing and server-side checksum verification before writing replicas.
- **Weighted Node Scoring Engine**: Scores nodes using `0.35 * free_ratio + 0.25 * headroom + 0.20 * health_latency + 0.20 * anti_affinity` to place primary and redundant copies (`R=2`, `R=3`, `R=4`) across distinct nodes.
- **Fault Tolerance & Self-Healing Lab**: Take any storage node offline, inject real physical byte corruption (bit-rot) onto stored chunk objects, and trigger automated audit and recovery across surviving nodes.
- **File Versioning**: Upload new versions (`v1`, `v2`, ...), inspect version checksums, restore previous versions, or prune old versions with automatic storage garbage collection.
- **Secure Sharing**: Issue token URLs (`/s/<token>`) with `scrypt` password protection, expiration windows, maximum download limits, and instant revocation.
- **Observability**: Real-time cluster utilization charts, latency/throughput telemetry, and a live Prometheus exposition endpoint at `/api/metrics`.

## Local Setup

1. Copy `.env.example` to `.env.local` and supply your Supabase and Vercel Blob credentials.
2. Install dependencies and start the development server:

```bash
npm install
npm run dev
```

3. Run static checks and production build:

```bash
npm run typecheck
npm run build
```

## Team

Department of Computer Science and Engineering (Data Science), Sri Siddhartha Institute of Technology (SSIT), Tumakuru — Cloud Computing (`22DS702`):

- **Sayyada Rida Aman** (`23DS045`)
- **Shaik Mohammed Ehtesham** (`23DS047`)
- **T N Poornesh** (`23DS052`)
