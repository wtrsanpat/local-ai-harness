## MausForge v0.1.0 — macOS Apple Silicon

A lightweight local AI harness and desktop agent for Mac. Native Tauri 2 shell (no Electron), a Rust core, and your choice of local runtimes: Ollama, LM Studio, MLX (`mlx_lm.server`), or `llama.cpp` (`llama-server`).

### Download

- **[MausForge-macOS-arm64.dmg](https://github.com/wtrsanpat/local-ai-harness/releases/latest/download/MausForge-macOS-arm64.dmg)** — Apple Silicon (M1–M4), macOS 14 or later
- [SHA256SUMS.txt](https://github.com/wtrsanpat/local-ai-harness/releases/latest/download/SHA256SUMS.txt)

### Install

1. Open the DMG and drag **MausForge** into your **Applications** folder.
2. The app is ad-hoc signed (not notarized), so on first launch macOS may block it: open **System Settings → Privacy & Security**, scroll down, and click **Open Anyway** — or run `xattr -dr com.apple.quarantine /Applications/MausForge.app` once in Terminal.
3. Launch MausForge and pick a local runtime or model in Settings.

### Requirements

- Apple Silicon Mac (M1–M4)
- macOS 14 Sonoma or later
- A local model runtime such as Ollama, LM Studio, MLX, or llama.cpp
