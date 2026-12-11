<div align="center">

# MausForge

**Ultra-low-memory local AI harness & desktop OS agent for macOS Apple Silicon.**

[![Platform](https://img.shields.io/badge/macOS-Apple%20Silicon%20(M1%E2%80%93M4)-000000?style=flat-square&logo=apple)](https://github.com/wtrsanpat/local-ai-harness)
[![Stack](https://img.shields.io/badge/Shell-Tauri%202%20%2B%20Rust-4F46E5?style=flat-square&logo=tauri)](https://github.com/wtrsanpat/local-ai-harness)
[![Inference](https://img.shields.io/badge/Inference-MLX%20%2B%20llama.cpp-10B981?style=flat-square)](https://github.com/wtrsanpat/local-ai-harness)
[![License](https://img.shields.io/badge/License-Apache%202.0-blue?style=flat-square)](./LICENSE)

*Built for maximum model RAM/VRAM headroom: native `WKWebView` + Rust core (~40–80 MB idle) instead of Electron, paired with Apple `Virtualization.framework` microVMs.*

</div>

---

## Key Features

- **Ultra-Low-Memory Native App**: Powered by **Tauri 2 (Rust + macOS `WKWebView`)**, leaving maximum unified memory for local LLMs.
- **Multi-Path Model Discovery & Toggles**: Recursively scans multiple user-configured directories for **GGUF** (`llama.cpp` Metal), **MLX** (`mlx-lm`), and **Safetensors** weights with simple per-model enable/disable switches.
- **Local OpenAI-Compatible API Server**: Toggleable Axum HTTP server (`/v1/models`, `/v1/chat/completions`) that generates a custom Base URL and `sk-local-...` API key for external tools.
- **Projects & Sub-Conversations + Live Steering**:
  - Left sidebar organized by **Projects** (workspaces with shared context) and nested **Sub-Conversations**.
  - **Message Queuing**: Queue follow-up prompts while the model is still generating.
  - **Live Steering**: Inject mid-generation course corrections without losing progress.
  - **Slash Commands**: `/skill <name>` to run saved workflows and `/learn` to record demonstrations.
- **Multi-Tiered Small Decision Models (`<1B–3B` SLMs)**:
  1. **Chat Intent Router**: Pre-loads project context, tools, and skills in milliseconds.
  2. **Computer Use Action Model**: Fast vision / Accessibility-tree grounding loop.
  3. **Permission & Security Review Sub-Agent**: Inspects shell commands, file edits, and host GUI actions (`Allow` / `RequireApproval` / `Deny`) before execution.
- **Sandboxed MicroVM & Isolated Browser**:
  - Per-project **Apple `Virtualization.framework`** ARM64 Linux microVM with VirtioFS workspace sharing (~1s boot, no Docker Desktop required).
  - Isolated Chromium/CDP browser viewport + opt-in host macOS control via `AXUIElement`, `CGEvent`, and `ScreenCaptureKit`.
- **`/learn` Skill Synthesis & Self-Extending MCP Plugins**:
  - Records demonstrations into declarative JSON skill scripts and refines them with natural-language spatial/logic adaptation (e.g., *"move the cursor down 3cm / ~115px and repeat 5 times"*).
  - Hot-reloads `stdio` / `http` MCP plugins from `~/.local-harness/plugins/`.

---

## Architecture

```mermaid
flowchart LR
    UI["Tauri 2 UI (WKWebView + React)"] --> Core["Rust Core (harness-core)"]
    Core --> DB["SQLite (WAL) + Model Scanner"]
    Core --> API["Local OpenAI Server (/v1/*)"]
    Core --> SLM["3-Tier SLM Router (<1B-3B)"]
    Core --> Runtime["llama-server (Metal) / mlx_lm.server"]
    Core --> Swift["native-macos (Swift Helper)"]
    Swift --> VM["Virtualization.framework MicroVM"]
    Swift --> AX["AXUIElement + CGEvent + ScreenCaptureKit"]
    Core --> MCP["~/.local-harness/plugins/ (MCP SDK)"]
```

---

## Repository Structure

| Path | Description |
| :--- | :--- |
| [`crates/harness-core`](crates/harness-core) | Rust core engine (SQLite, multi-path model scanner, Axum `/v1` API, SLM router, `/learn` compiler, MCP registry, microVM leases) |
| [`src-tauri`](src-tauri) | Tauri 2 macOS desktop shell and IPC command bridge |
| [`native-macos`](native-macos) | Swift package (`macOS 14+`) for `Virtualization.framework`, `AXUIElement`, `CGEventTap`, and `ScreenCaptureKit` |
| [`src`](src) | React 19 + TypeScript + Tailwind v4 native desktop UI |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Detailed technical design and Plugin SDK reference |

---

## Build the Standalone `.dmg` on macOS (Apple Silicon)

```bash
git clone https://github.com/wtrsanpat/local-ai-harness.git
cd local-ai-harness
pnpm install
cargo test -p harness-core
cd native-macos && swift build -c release && cd ..
pnpm tauri:build
```

The standalone installer is output to:
- `src-tauri/target/release/bundle/dmg/MausForge_0.1.0_aarch64.dmg`
- `src-tauri/target/release/bundle/macos/MausForge.app`
