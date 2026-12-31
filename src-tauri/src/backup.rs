use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use chrono::Utc;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;
use walkdir::WalkDir;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::models::{BackupSnapshot, DetectedGame, GsbaPreview, ResolvedRegistryKey};
use crate::scanner;
use crate::storage;

#[derive(Debug, Clone, Serialize, Deserialize)]
struct SnapshotManifestFile {
    pub schema_version: u32,
    pub game_id: String,
    pub game_name: String,
    pub created_at: String,
    pub source: String,
    pub path_mappings: Vec<PathMapping>,
    pub registry_dump: Vec<RegistryDumpEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct PathMapping {
    pub index: usize,
    pub original_path: String,
    pub is_file: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct RegistryDumpEntry {
    pub hive: String,
    pub key_path: String,
    pub values: HashMap<String, RegistrySerializedValue>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct RegistrySerializedValue {
    pub reg_type: String,
    pub bytes: Vec<u8>,
}

#[cfg(windows)]
fn export_registry_entries(keys: &[ResolvedRegistryKey]) -> Vec<RegistryDumpEntry> {
    use winreg::enums::*;
    use winreg::RegKey;

    let mut dumps = Vec::new();
    for k in keys {
        let root = match k.hive.to_uppercase().as_str() {
            "HKCU" | "HKEY_CURRENT_USER" => RegKey::predef(HKEY_CURRENT_USER),
            "HKLM" | "HKEY_LOCAL_MACHINE" => RegKey::predef(HKEY_LOCAL_MACHINE),
            "HKU" | "HKEY_USERS" => RegKey::predef(HKEY_USERS),
            _ => continue,
        };
        if let Ok(sub) = root.open_subkey(&k.key_path) {
            let mut vals = HashMap::new();
            for item in sub.enum_values().filter_map(|v| v.ok()) {
                let (name, raw) = item;
                if !k.values.is_empty() && !k.values.iter().any(|v| v.eq_ignore_ascii_case(&name)) {
                    continue;
                }
                vals.insert(
                    name,
                    RegistrySerializedValue {
                        reg_type: format!("{:?}", raw.vtype),
                        bytes: raw.bytes,
                    },
                );
            }
            if !vals.is_empty() {
                dumps.push(RegistryDumpEntry {
                    hive: k.hive.clone(),
                    key_path: k.key_path.clone(),
                    values: vals,
                });
            }
        }
    }
    dumps
}

#[cfg(not(windows))]
fn export_registry_entries(_keys: &[ResolvedRegistryKey]) -> Vec<RegistryDumpEntry> {
    Vec::new()
}

#[cfg(windows)]
fn restore_registry_entries(dumps: &[RegistryDumpEntry]) -> Result<(), String> {
    use winreg::enums::*;
    use winreg::{RegKey, RegValue};

    for dump in dumps {
        let root = match dump.hive.to_uppercase().as_str() {
            "HKCU" | "HKEY_CURRENT_USER" => RegKey::predef(HKEY_CURRENT_USER),
            "HKLM" | "HKEY_LOCAL_MACHINE" => RegKey::predef(HKEY_LOCAL_MACHINE),
            "HKU" | "HKEY_USERS" => RegKey::predef(HKEY_USERS),
            _ => continue,
        };
        let (sub, _) = root
            .create_subkey(&dump.key_path)
            .map_err(|e| format!("Registry write failed for {}: {e}", dump.key_path))?;

        for (name, val) in &dump.values {
            let vtype = match val.reg_type.as_str() {
                "REG_SZ" => RegType::REG_SZ,
                "REG_EXPAND_SZ" => RegType::REG_EXPAND_SZ,
                "REG_DWORD" => RegType::REG_DWORD,
                "REG_QWORD" => RegType::REG_QWORD,
                "REG_MULTI_SZ" => RegType::REG_MULTI_SZ,
                _ => RegType::REG_BINARY,
            };
            let rv = RegValue {
                bytes: val.bytes.clone(),
                vtype,
            };
            let _ = sub.set_raw_value(name, &rv);
        }
    }
    Ok(())
}

#[cfg(not(windows))]
fn restore_registry_entries(_dumps: &[RegistryDumpEntry]) -> Result<(), String> {
    Ok(())
}

fn compute_sha256(path: &Path) -> Result<String, String> {
    let mut file = File::open(path).map_err(|e| format!("SHA256 open failed: {e}"))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 8192];
    loop {
        let n = file.read(&mut buf).map_err(|e| format!("SHA256 read failed: {e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

pub fn create_snapshot_for_game(
    game: &DetectedGame,
    backup_dir: &Path,
    compression_level: u32,
    max_snapshots: usize,
    source: &str,
    note: Option<String>,
) -> Result<BackupSnapshot, String> {
    let safe_name = storage::sanitize_filename(&game.name);
    let game_dir = backup_dir.join(&safe_name);
    fs::create_dir_all(&game_dir).map_err(|e| format!("Failed to create backup dir: {e}"))?;

    let snapshot_id = Uuid::new_v4().to_string();
    let short_id: String = snapshot_id.chars().take(8).collect();
    let stamp = Utc::now().format("%Y%m%d_%H%M%S").to_string();
    let archive_path = game_dir.join(format!("{stamp}_{short_id}.gsc.zip"));

    let file = File::create(&archive_path)
        .map_err(|e| format!("Failed to create archive {}: {e}", archive_path.display()))?;
    let mut zip = ZipWriter::new(file);

    let level = compression_level.min(9) as i64;
    let options = SimpleFileOptions::default()
        .compression_method(if level == 0 {
            CompressionMethod::Stored
        } else {
            CompressionMethod::Deflated
        })
        .compression_level(Some(level));

    let mut path_mappings = Vec::new();
    let mut total_raw_bytes: u64 = 0;
    let mut file_count: usize = 0;

    for (idx, sp) in game.resolved_paths.iter().enumerate() {
        let src = Path::new(&sp.path);
        if !src.exists() {
            continue;
        }
        path_mappings.push(PathMapping {
            index: idx,
            original_path: sp.path.clone(),
            is_file: src.is_file(),
        });

        if src.is_file() {
            let file_name = src
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| "save.bin".to_string());
            let entry_name = format!("files/{idx}/{file_name}");
            zip.start_file(entry_name, options)
                .map_err(|e| format!("ZIP write error: {e}"))?;
            let mut f = File::open(src).map_err(|e| format!("Failed reading {}: {e}", src.display()))?;
            let mut buf = Vec::new();
            f.read_to_end(&mut buf)
                .map_err(|e| format!("Failed reading {}: {e}", src.display()))?;
            total_raw_bytes += buf.len() as u64;
            file_count += 1;
            zip.write_all(&buf).map_err(|e| format!("ZIP write error: {e}"))?;
        } else if src.is_dir() {
            for entry in WalkDir::new(src).into_iter().filter_map(|e| e.ok()) {
                if !entry.file_type().is_file() {
                    continue;
                }
                let rel = match entry.path().strip_prefix(src) {
                    Ok(r) => r.to_string_lossy().replace('\\', "/"),
                    Err(_) => continue,
                };
                let entry_name = format!("files/{idx}/{rel}");
                zip.start_file(entry_name, options)
                    .map_err(|e| format!("ZIP write error: {e}"))?;
                let mut f = File::open(entry.path())
                    .map_err(|e| format!("Failed reading {}: {e}", entry.path().display()))?;
                let mut buf = Vec::new();
                f.read_to_end(&mut buf)
                    .map_err(|e| format!("Failed reading {}: {e}", entry.path().display()))?;
                total_raw_bytes += buf.len() as u64;
                file_count += 1;
                zip.write_all(&buf).map_err(|e| format!("ZIP write error: {e}"))?;
            }
        }
    }

    let registry_dump = export_registry_entries(&game.resolved_registry);
    let registry_count = registry_dump.len();

    let created_at = Utc::now().to_rfc3339();
    let manifest_file = SnapshotManifestFile {
        schema_version: 1,
        game_id: game.id.clone(),
        game_name: game.name.clone(),
        created_at: created_at.clone(),
        source: source.to_string(),
        path_mappings,
        registry_dump,
    };

    let manifest_json = serde_json::to_string_pretty(&manifest_file)
        .map_err(|e| format!("Failed to serialize snapshot manifest: {e}"))?;
    zip.start_file("gamesavecraft-manifest.json", options)
        .map_err(|e| format!("ZIP manifest error: {e}"))?;
    zip.write_all(manifest_json.as_bytes())
        .map_err(|e| format!("ZIP manifest write error: {e}"))?;
    zip.finish().map_err(|e| format!("ZIP finalize error: {e}"))?;

    let compressed_size_bytes = fs::metadata(&archive_path).map(|m| m.len()).unwrap_or(0);
    let sha256 = compute_sha256(&archive_path)?;

    let snapshot = BackupSnapshot {
        id: snapshot_id,
        game_id: game.id.clone(),
        game_name: game.name.clone(),
        created_at,
        size_bytes: total_raw_bytes,
        compressed_size_bytes,
        file_count,
        registry_count,
        archive_path: archive_path.to_string_lossy().to_string(),
        sha256,
        note,
        source: source.to_string(),
    };

    let mut all = storage::load_snapshots();
    all.insert(0, snapshot.clone());

    // Enforce retention policy per game (skip pre_restore only if desired, here prune oldest over limit)
    if max_snapshots > 0 {
        let mut count_for_game = 0usize;
        let mut kept = Vec::with_capacity(all.len());
        for s in all {
            if s.game_id == game.id {
                count_for_game += 1;
                if count_for_game > max_snapshots {
                    let _ = fs::remove_file(&s.archive_path);
                    continue;
                }
            }
            kept.push(s);
        }
        all = kept;
    }

    storage::save_snapshots(&all)?;
    storage::append_log(
        "backup",
        "success",
        &format!("Backed up {}", game.name),
        &format!("{file_count} files ({compressed_size_bytes} bytes zipped) [{source}]"),
    );

    Ok(snapshot)
}

pub fn create_backups(
    game_ids: &[String],
    source: &str,
    note: Option<String>,
    dest_override: Option<String>,
) -> Result<Vec<BackupSnapshot>, String> {
    let settings = storage::load_settings();
    let backup_dir = PathBuf::from(dest_override.unwrap_or(settings.backup_dir));
    let detected = scanner::scan_games();

    let mut created = Vec::new();
    for id in game_ids {
        if let Some(game) = detected.iter().find(|g| g.id == *id) {
            match create_snapshot_for_game(
                game,
                &backup_dir,
                settings.compression_level,
                settings.max_snapshots_per_game,
                source,
                note.clone(),
            ) {
                Ok(snap) => created.push(snap),
                Err(err) => {
                    storage::append_log(
                        "backup",
                        "error",
                        &format!("Backup failed: {}", game.name),
                        &err,
                    );
                }
            }
        }
    }
    Ok(created)
}

pub fn restore_snapshot(snapshot_id: &str, create_pre_restore: Option<bool>) -> Result<String, String> {
    let settings = storage::load_settings();
    let snapshots = storage::load_snapshots();
    let snap = snapshots
        .iter()
        .find(|s| s.id == snapshot_id)
        .cloned()
        .ok_or_else(|| "Snapshot not found".to_string())?;

    let archive_path = Path::new(&snap.archive_path);
    if !archive_path.exists() {
        return Err(format!("Archive file missing: {}", snap.archive_path));
    }

    // Verify integrity
    let current_hash = compute_sha256(archive_path)?;
    if !snap.sha256.is_empty() && current_hash != snap.sha256 {
        return Err("SHA-256 integrity check failed! Archive may be corrupted.".to_string());
    }

    // Pre-restore safety snapshot
    let do_safety = create_pre_restore.unwrap_or(settings.pre_restore_backup);
    if do_safety {
        let detected = scanner::scan_games();
        if let Some(current_game) = detected.iter().find(|g| g.id == snap.game_id) {
            let _ = create_snapshot_for_game(
                current_game,
                Path::new(&settings.backup_dir),
                settings.compression_level,
                settings.max_snapshots_per_game,
                "pre_restore",
                Some("Automatic safety snapshot before restore".to_string()),
            );
        }
    }

    let file = File::open(archive_path).map_err(|e| format!("Failed to open archive: {e}"))?;
    let mut zip = ZipArchive::new(file).map_err(|e| format!("Invalid ZIP archive: {e}"))?;

    let manifest_raw = {
        let mut mf = zip
            .by_name("gamesavecraft-manifest.json")
            .map_err(|_| "Archive missing gamesavecraft-manifest.json".to_string())?;
        let mut s = String::new();
        mf.read_to_string(&mut s)
            .map_err(|e| format!("Failed reading manifest: {e}"))?;
        s
    };

    let manifest: SnapshotManifestFile = serde_json::from_str(&manifest_raw)
        .map_err(|e| format!("Failed parsing manifest: {e}"))?;

    let mapping_by_idx: HashMap<usize, &PathMapping> = manifest
        .path_mappings
        .iter()
        .map(|m| (m.index, m))
        .collect();

    let mut restored_files = 0usize;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|e| format!("ZIP entry error: {e}"))?;
        let name = entry.name().to_string();
        if !name.starts_with("files/") || entry.is_dir() {
            continue;
        }
        let rest = &name["files/".len()..];
        let (idx_str, rel_path) = match rest.split_once('/') {
            Some(pair) => pair,
            None => continue,
        };
        let idx: usize = match idx_str.parse() {
            Ok(v) => v,
            Err(_) => continue,
        };
        let mapping = match mapping_by_idx.get(&idx) {
            Some(m) => m,
            None => continue,
        };

        let target_path = if mapping.is_file {
            PathBuf::from(&mapping.original_path)
        } else {
            PathBuf::from(&mapping.original_path).join(rel_path.replace('/', "\\"))
        };

        if let Some(parent) = target_path.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed creating {}: {e}", parent.display()))?;
        }

        let mut out = File::create(&target_path)
            .map_err(|e| format!("Failed writing {}: {e}", target_path.display()))?;
        std::io::copy(&mut entry, &mut out)
            .map_err(|e| format!("Failed extracting {}: {e}", target_path.display()))?;
        restored_files += 1;
    }

    if !manifest.registry_dump.is_empty() {
        restore_registry_entries(&manifest.registry_dump)?;
    }

    let msg = format!(
        "Restored {} ({restored_files} files, {} registry keys).",
        manifest.game_name,
        manifest.registry_dump.len()
    );
    storage::append_log("restore", "success", &format!("Restored {}", manifest.game_name), &msg);
    Ok(msg)
}

pub fn delete_snapshot(snapshot_id: &str) -> Result<(), String> {
    let mut snapshots = storage::load_snapshots();
    if let Some(pos) = snapshots.iter().position(|s| s.id == snapshot_id) {
        let removed = snapshots.remove(pos);
        let _ = fs::remove_file(&removed.archive_path);
        storage::save_snapshots(&snapshots)?;
        storage::append_log(
            "backup",
            "info",
            "Snapshot deleted",
            &format!("Deleted backup for {}", removed.game_name),
        );
        Ok(())
    } else {
        Err("Snapshot not found".to_string())
    }
}

pub fn inspect_gsba(path: &str) -> Result<GsbaPreview, String> {
    let archive_path = Path::new(path);
    if !archive_path.exists() {
        return Err("Selected .gsba archive does not exist".to_string());
    }

    let mut reader = sevenz_rust::SevenZReader::open(archive_path, "".into())
        .map_err(|e| format!("Failed to open .gsba (7z) archive: {e}"))?;

    let mut file_count = 0usize;
    let mut total_size_bytes = 0u64;
    let mut top_entries = std::collections::HashSet::new();
    let mut sample_files = Vec::new();

    for entry in &reader.archive().files {
        if entry.is_directory() {
            continue;
        }
        file_count += 1;
        total_size_bytes += entry.size();
        let norm = entry.name().replace('\\', "/");
        if let Some(first) = norm.split('/').next() {
            if !first.is_empty() {
                top_entries.insert(first.to_string());
            }
        }
        if sample_files.len() < 25 {
            sample_files.push(norm);
        }
    }

    // Consume nothing further
    let _ = reader.for_each_entries(|_, _| Ok(false));

    let mut detected_entries: Vec<String> = top_entries.into_iter().collect();
    detected_entries.sort();

    Ok(GsbaPreview {
        archive_path: path.to_string(),
        file_count,
        total_size_bytes,
        detected_entries,
        sample_files,
    })
}

pub fn import_gsba(path: &str, target_dir: Option<String>) -> Result<String, String> {
    let archive_path = Path::new(path);
    if !archive_path.exists() {
        return Err("Archive does not exist".to_string());
    }

    let stem = archive_path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "gsba_import".to_string());

    let settings = storage::load_settings();
    let dest = target_dir
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(&settings.backup_dir).join("Imported GSBA").join(storage::sanitize_filename(&stem)));

    fs::create_dir_all(&dest).map_err(|e| format!("Failed creating import directory: {e}"))?;

    sevenz_rust::decompress_file(archive_path, &dest)
        .map_err(|e| format!("Failed extracting .gsba archive: {e}"))?;

    let msg = format!("Imported .gsba archive to {}", dest.display());
    storage::append_log("restore", "success", "Legacy .gsba imported", &msg);
    Ok(msg)
}

pub fn compute_fingerprint(game: &DetectedGame) -> String {
    let mut hasher = Sha256::new();
    for sp in &game.resolved_paths {
        let p = Path::new(&sp.path);
        if p.is_file() {
            if let Ok(m) = p.metadata() {
                hasher.update(sp.path.as_bytes());
                hasher.update(m.len().to_le_bytes());
            }
        } else if p.is_dir() {
            for entry in WalkDir::new(p).sort_by_file_name().into_iter().filter_map(|e| e.ok()) {
                if entry.file_type().is_file() {
                    if let Ok(m) = entry.metadata() {
                        hasher.update(entry.path().to_string_lossy().as_bytes());
                        hasher.update(m.len().to_le_bytes());
                        if let Ok(t) = m.modified() {
                            if let Ok(d) = t.duration_since(std::time::UNIX_EPOCH) {
                                hasher.update(d.as_secs().to_le_bytes());
                            }
                        }
                    }
                }
            }
        }
    }
    format!("{:x}", hasher.finalize())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::ResolvedSavePath;

    #[test]
    fn snapshot_create_and_restore_roundtrip() {
        let temp = std::env::temp_dir().join(format!("gsc_test_{}", Uuid::new_v4()));
        let save_dir = temp.join("save_src");
        let backup_dir = temp.join("backups");
        fs::create_dir_all(&save_dir).unwrap();
        let save_file = save_dir.join("slot1.sav");
        fs::write(&save_file, b"original-save-data-123").unwrap();

        let game = DetectedGame {
            id: "test-roundtrip".to_string(),
            name: "Test Roundtrip".to_string(),
            is_official: false,
            store: "Custom".to_string(),
            steam_id: None,
            total_size_bytes: 22,
            file_count: 1,
            last_modified: None,
            resolved_paths: vec![ResolvedSavePath {
                path: save_dir.to_string_lossy().to_string(),
                template: save_dir.to_string_lossy().to_string(),
                size_bytes: 22,
                file_count: 1,
                last_modified: None,
                is_junction: false,
                junction_target: None,
                include_globs: Vec::new(),
                exclude_globs: Vec::new(),
                recursive: true,
            }],
            resolved_registry: Vec::new(),
            backup_warning: None,
            restore_warning: None,
            is_linked: false,
            link_target: None,
            snapshot_count: 0,
            last_backup_at: None,
        };

        let snap = create_snapshot_for_game(&game, &backup_dir, 6, 5, "native", None)
            .expect("backup should succeed");
        assert!(Path::new(&snap.archive_path).exists());
        assert_eq!(snap.file_count, 1);

        // Mutate and restore
        fs::write(&save_file, b"corrupted").unwrap();
        let res = restore_snapshot(&snap.id, Some(false)).expect("restore should succeed");
        assert!(res.contains("Restored Test Roundtrip"));
        assert_eq!(fs::read(&save_file).unwrap(), b"original-save-data-123");

        let _ = delete_snapshot(&snap.id);
        let _ = fs::remove_dir_all(&temp);
    }
}
