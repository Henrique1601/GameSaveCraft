# GameSaveCraft

Modern, clean-room, **open-source (MIT)** desktop game save manager built with **Tauri v2 (Rust + React 19 + TypeScript + Tailwind CSS v4)**.

Designed as a fast, UAC-free, modern evolution of classic Windows save managers:
- **+15,000 games** via the open-source [Ludusavi / PCGamingWiki manifest](https://github.com/mtkennerly/ludusavi-manifest) (plus a built-in starter catalog for instant offline first-run).
- **Backup & Versioned Snapshots** with SHA-256 verification, ZIP compression, and automatic retention pruning.
- **Gameplay Backup Mode** that watches your active game and silently snapshots only when files actually change.
- **Restore + Legacy `.gsba` Import** with optional pre-restore safety snapshot and pure-Rust 7z inspection/extraction.
- **Cloud Sync & Link** using UAC-free NTFS Junctions (auto-detects OneDrive, Google Drive, Dropbox, or custom folder).
- **Game Mover (Steam Spreader+)** to move installed Steam/Epic games across SSDs/HDs with NTFS Junctions and 1-click Undo.
- **Scheduled Backups** integrated with Windows Task Scheduler (`schtasks.exe`) via headless `--run-scheduled <id>`.
- **Custom Rules Editor** with variable chips (`%APPDATA%`, `%LOCALAPPDATA%`, `%DOCUMENTS%`, `%USERPROFILE%`, `<storeUserId>`).
- **Portable Mode** & full **Task Logs**.

## Feature Matrix vs. Legacy GameSave Manager 3.x

| Feature | Legacy GSM 3.x | GameSaveCraft |
| --- | --- | --- |
| License | Closed-source | **Open-Source (MIT)** |
| Stack | Lua / closed wrapper | **Tauri v2 + Rust + React 19** |
| Database | Proprietary `games.db` | **Open Ludusavi YAML (+15k) + offline starter** |
| Junctions | External `junction.exe` (UAC issues) | **Native Rust `junction` crate (UAC-free)** |
| Archives | External `7z.exe` | **Native Rust `zip` + `sevenz-rust` (`.gsba`)** |
| Snapshots | Single overwrite archive | **Multi-version timeline + SHA-256 + pre-restore safety** |
| UI/UX | Legacy Windows dialogs | **Modern obsidian gaming command-center** |

## Development

Prerequisites:
- Node.js 20+
- Rust (`x86_64-pc-windows-msvc`) + Visual Studio Build Tools
- Windows WebView2 Runtime

```bash
# Install frontend deps (use npm.cmd on PowerShell if execution policy blocks npm.ps1)
npm.cmd install

# Build frontend
npm.cmd run build

# Run unit tests
cd src-tauri && cargo test

# Build desktop binary
cargo build

# Run Tauri dev mode
npx.cmd tauri dev
```

## License

MIT License — see [LICENSE](LICENSE).
