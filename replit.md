# DolphinJS Native — Hybrid UI Framework

HTML/JSX/Tailwind/MUI/Bootstrap code लाई Native Android binary मा compile गर्ने cross-platform framework.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — API server चलाउनुहोस् (port 5000)
- `pnpm --filter @workspace/dolphin-native run dev` — Dolphin dev server (hot-patch)
- `pnpm run typecheck` — सबै packages TypeCheck
- `pnpm run build` — typecheck + build
- `pnpm --filter @workspace/api-spec run codegen` — API hooks/Zod schemas regenerate
- `pnpm --filter @workspace/db run push` — DB schema push (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)
- **DolphinJS v4.0.0** — HTML/JSX → Native Android binary (Titan 16-byte protocol)

## Where things live

- `dolphin-native/` — DolphinJS framework (source of truth for Titan binary protocol)
  - `src/index.js` — main exports
  - `src/ui/UniversalUIImporter.js` — Titan 16-byte schema → binary compiler
  - `src/ui/CDNStyleBridge.js` — HTML/Bootstrap/MUI → UI schema bridge
  - `src/framework/ub.js` — Tailwind class parser & color engine
  - `src/framework/DolphinFramework.js` — top-level app creation API
  - `src/integration/DolphinTitanBridge.js` — unified HTML/Schema/Binary bridge
  - `src/compiler/DolphinCompiler.js` — HTML → Dolphin binary (NORMAL/NATIVE/EMBEDDED)
  - `runtime/android/` — Native Kotlin runtime (ViewFactory, Plugin system)
  - `runtime/ios/` — Native Swift runtime
- `artifacts/api-server/src/routes/dolphin.ts` — REST API for Dolphin compilation

## Dolphin API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/dolphin/health` | Framework version & health |
| GET | `/api/dolphin/platforms` | Supported platforms: NORMAL, NATIVE, EMBEDDED |
| POST | `/api/dolphin/compile/html` | HTML string → binary (base64) |
| POST | `/api/dolphin/compile/schema` | UI Schema (Tailwind/MUI/Bootstrap) → Titan binary |
| POST | `/api/dolphin/parse/html` | HTML → UI Schema (intermediate step) |

### Example: Compile HTML with Bootstrap/MUI/Tailwind
```bash
curl -X POST /api/dolphin/compile/html \
  -H "Content-Type: application/json" \
  -d '{"html":"<div class=\"card p-4\"><button class=\"btn btn-primary MuiButton-root\">Login</button></div>","platform":"NATIVE"}'
```

## Architecture decisions

- Titan 16-byte binary protocol: each UI component encoded in exactly 16 bytes, sent over TCP (port 9091) to Android device
- CDNStyleBridge auto-maps Bootstrap (`btn`, `card`, `form-control`) and MUI (`MuiButton-root`, `MuiCard-root`) classes to native component types
- `ub.js` (Utility Brain) handles full Tailwind v3 class parsing — spacing, colors, typography, flex/grid, animations
- UniversalUIImporter supports recursive UI trees; leaf nodes (Text, Button, Image) never recurse into children
- Plugin system in `runtime/android/plugin/` allows adding custom native components without touching core ViewFactory

## Product

- DolphinJS: write UI once in HTML/JSX/Tailwind/MUI/Bootstrap → render as native Android views
- REST API to compile and stream Titan binaries from any backend
- Hot-patch dev server: live reload on device without APK rebuild
- State engine: reactive UI updates via TCP state patches

## User preferences

- Reply in Nepali (नेपाली)

## Gotchas

- `dolphin-native` is a CommonJS (Node.js) package — do NOT import with ESM `import` in TypeScript files, use `require()` inside route handlers
- After editing `ub.js` or core protocol files, restart the dev server and rebuild Android app (binary format change)
- `createApp()` returns `DolphinApp`, not `DolphinFramework` — use `.screen()` method (not `.registerScreen()`) on the returned instance
- Native runtime files in `runtime/android/` are Kotlin — requires Android SDK + Gradle to build APK

## Pointers

- See `dolphin-native/dolphin.ai.init` — full architecture guide for AI agents
- See `dolphin-native/MASTER_DEBUG_GUIDE.md` — debugging TCP, hotpatch, binary issues
- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
