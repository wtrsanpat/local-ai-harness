# MausForge — Lightweight Local AI Harness & Desktop OS Agent (macOS Apple Silicon)

## Architecture Overview

1. **Desktop Shell (`src-tauri/` + `src/`)**
   - Built on **Tauri 2** using macOS's native `WKWebView` instead of Electron/Chromium (~40–80 MB idle RAM).
   - React 19 + TypeScript + Tailwind v4 UI organized by **Projects → Nested Sub-Conversations**, with live mid-stream steering, message queuing, `/skill <name>`, and `/learn`.

2. **Core Engine (`crates/harness-core/`)**
   - `db.rs`: SQLite (WAL mode) persistence for projects, sub-conversations, messages, model paths, per-model toggles, settings, and skills.
   - `models.rs`: Multi-path recursive scanner for `.gguf` (`llama.cpp` Metal), Apple Silicon `MLX` directories (`config.json` + `*.safetensors`), and standalone `.safetensors`.
   - `api_server.rs`: Toggleable local **OpenAI-compatible Axum server** (`/v1/models`, `/v1/chat/completions`) with custom Base URL + Bearer API key auth.
   - `runtime.rs`: Managed `llama-server` / `mlx_lm.server` supervisor, per-conversation prompt queue, and live mid-stream steering buffer.
   - `slm_router.rs`: 3-tier `<1B–3B` SLM coordinator:
     1. **Chat Intent Router** (pre-loads context, tools, and `/skill` matches)
     2. **Computer Use Action Model** (fast vision/AX grounding)
     3. **Permission & Security Review Sub-Agent** (inspects shell/file/host actions before execution)
   - `skills.rs`: Demonstration compiler (`compile_demonstration`) + Natural-Language Spatial/Logic Adaptation (`adapt_skill_nl`, e.g. cm/px cursor offsets and repeat loops).
   - `plugins.rs`: Self-extending MCP (`stdio`/`http`) + declarative JSON skill registry under `~/.local-harness/plugins/`.
   - `sandbox.rs`: Per-project Apple `Virtualization.framework` microVM & isolated Chromium/CDP lease manager.

3. **Native macOS Helper (`native-macos/`)**
   - Swift Package (`macOS 14+`, Apple Silicon) exposing a JSON-RPC stdio CLI for:
     - `Virtualization.framework` ARM64 Linux microVM (`MicroVM.swift`)
     - `AXUIElement` tree inspection + `CGEvent` background control (`Accessibility.swift`)
     - `ScreenCaptureKit` + `CGEventTap` demonstration recording (`InputRecorder.swift`)

## Building & Running on macOS (Apple Silicon)

```bash
# 1. Install frontend dependencies
pnpm install

# 2. Run Rust core unit tests
cargo test -p harness-core

# 3. Build the native macOS Swift helper
cd native-macos && swift build -c release && cd ..

# 4. Launch the Tauri 2 desktop app
pnpm tauri:dev
```

## Self-Extending Plugin SDK (`~/.local-harness/plugins/`)

Drop any `<id>.plugin.json` file into `~/.local-harness/plugins/` (or call `register_plugin` from an agent tool) to hot-reload a new MCP server:

```json
{
  "id": "notes-mcp",
  "name": "Apple Notes MCP",
  "version": "0.1.0",
  "description": "Reads and creates Apple Notes",
  "transport": "stdio",
  "command": "node",
  "args": ["/path/to/notes-server.js"],
  "endpoint_url": null,
  "enabled": true
}
```
