use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{Cursor, Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;
use walkdir::WalkDir;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::crypto;
use crate::guardian;
use crate::models::{
    BackupSnapshot, CasStats, DetectedGame, GsbaBatchItemResult, GsbaBatchResult, GsbaPreview,
    ResolvedRegistryKey, SnapshotFileDiff,
};
use crate::paths::PathEnv;
use crate::scanner;
use crate::storage;

#[derive(Debug, Clone, Serialize, Deserialize)]
struct CasFileRef {
    pub index: usize,
    pub rel_path: String,
    pub sha256: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct SnapshotManifestFile {
    pub schema_version: u32,
    pub game_id: String,
    pub game_name: String,
    pub created_at: String,
    pub source: String,
    pub path_mappings: Vec<PathMapping>,
    pub registry_dump: Vec<RegistryDumpEntry>,
    #[serde(default)]
    pub cas_files: Vec<CasFileRef>,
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

pub fn sha256_bytes(data: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(data);
    format!("{:x}", hasher.finalize())
}

pub fn compute_sha256(path: &Path) -> Result<String, String> {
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

fn cas_blob_path(backup_dir: &Path, hash: &str) -> PathBuf {
    let prefix = if hash.len() >= 2 { &hash[..2] } else { "00" };
    backup_dir.join("_cas").join(prefix).join(format!("{hash}.zst"))
}

fn store_cas_blob(backup_dir: &Path, data: &[u8], level: i32) -> Result<String, String> {
    let hash = sha256_bytes(data);
    let blob_path = cas_blob_path(backup_dir, &hash);
    if blob_path.exists() {
        return Ok(hash);
    }
    if let Some(parent) = blob_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("CAS dir error: {e}"))?;
    }
    let compressed = zstd::encode_all(Cursor::new(data), level)
        .map_err(|e| format!("Zstd encode failed: {e}"))?;
    fs::write(&blob_path, compressed).map_err(|e| format!("CAS write failed: {e}"))?;
    Ok(hash)
}

fn read_cas_blob(backup_dir: &Path, hash: &str) -> Result<Vec<u8>, String> {
    let blob_path = cas_blob_path(backup_dir, hash);
    if !blob_path.exists() {
        return Err(format!("CAS blob missing: {hash}"));
    }
    let raw = fs::read(&blob_path).map_err(|e| format!("CAS read failed: {e}"))?;
    zstd::decode_all(Cursor::new(raw)).map_err(|e| format!("Zstd decode failed: {e}"))
}

pub fn compute_cas_stats() -> CasStats {
    let settings = storage::load_settings();
    let cas_dir = PathBuf::from(&settings.backup_dir).join("_cas");
    let mut total_blobs = 0usize;
    let mut total_bytes_on_disk = 0u64;

    if cas_dir.exists() {
        for entry in WalkDir::new(&cas_dir).into_iter().filter_map(|e| e.ok()) {
            if entry.file_type().is_file() {
                total_blobs += 1;
                total_bytes_on_disk += entry.metadata().map(|m| m.len()).unwrap_or(0);
            }
        }
    }

    let snapshots = storage::load_snapshots();
    let total_logical_bytes: u64 = snapshots
        .iter()
        .filter(|s| s.deduplicated)
        .map(|s| s.size_bytes)
        .sum();
    let saved_bytes = total_logical_bytes.saturating_sub(total_bytes_on_disk);

    CasStats {
        total_blobs,
        total_bytes_on_disk,
        total_logical_bytes,
        saved_bytes,
    }
}

fn zip_options_for_codec(codec: &str, compression_level: u32) -> SimpleFileOptions {
    let level = compression_level.min(9) as i64;
    match codec {
        "store" => SimpleFileOptions::default().compression_method(CompressionMethod::Stored),
        "deflate" => SimpleFileOptions::default()
            .compression_method(CompressionMethod::Deflated)
            .compression_level(Some(level)),
        _ => SimpleFileOptions::default()
            .compression_method(CompressionMethod::Zstd)
            .compression_level(Some(level.max(1))),
    }
}

fn open_snapshot_archive_bytes(archive_path: &Path, master_password: Option<&str>) -> Result<Vec<u8>, String> {
    let raw = fs::read(archive_path)
        .map_err(|e| format!("Failed reading archive {}: {e}", archive_path.display()))?;
    if crypto::is_encrypted_bytes(&raw) {
        let pwd = master_password.unwrap_or("");
        crypto::decrypt_bytes(&raw, pwd)
    } else {
        Ok(raw)
    }
}

pub fn create_snapshot_for_game(
    game: &DetectedGame,
    backup_dir: &Path,
    compression_level: u32,
    max_snapshots: usize,
    source: &str,
    note: Option<String>,
) -> Result<BackupSnapshot, String> {
    let settings = storage::load_settings();
    create_snapshot_with_options(
        game,
        backup_dir,
        &settings.compression_codec,
        compression_level,
        max_snapshots,
        source,
        note,
        settings.deduplicate_blobs,
        None,
        settings.guardian_enabled,
        None,
    )
}

#[allow(clippy::too_many_arguments)]
pub fn create_snapshot_with_options(
    game: &DetectedGame,
    backup_dir: &Path,
    codec: &str,
    compression_level: u32,
    max_snapshots: usize,
    source: &str,
    note: Option<String>,
    deduplicate: bool,
    master_password: Option<&str>,
    guardian_enabled: bool,
    custom_output_path: Option<&Path>,
) -> Result<BackupSnapshot, String> {
    // Save Guardian check for automated backups
    if guardian_enabled && matches!(source, "on_exit" | "gameplay" | "scheduled") {
        let report = guardian::inspect_game_health(game);
        if report.status == "critical" {
            let reason = report.issues.join("; ");
            storage::append_log(
                "guardian",
                "warning",
                &format!("Save Guardian blocked backup for {}", game.name),
                &reason,
            );
            return Err(format!("Save Guardian blocked corrupted backup: {reason}"));
        }
    }

    let snapshot_id = Uuid::new_v4().to_string();
    let short_id: String = snapshot_id.chars().take(8).collect();
    let stamp = Utc::now().format("%Y%m%d_%H%M%S").to_string();
    let use_encrypt = master_password.map(|p| !p.is_empty()).unwrap_or(false);

    let archive_path = if let Some(custom) = custom_output_path {
        if let Some(parent) = custom.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("Failed creating dir: {e}"))?;
        }
        custom.to_path_buf()
    } else {
        let safe_name = storage::sanitize_filename(&game.name);
        let game_dir = backup_dir.join(&safe_name);
        fs::create_dir_all(&game_dir).map_err(|e| format!("Failed to create backup dir: {e}"))?;
        let ext = if use_encrypt { "gsc.enc" } else { "gsc.zip" };
        game_dir.join(format!("{stamp}_{short_id}.{ext}"))
    };

    let options = zip_options_for_codec(codec, compression_level);
    let mut zip_buf = Cursor::new(Vec::<u8>::new());
    let mut path_mappings = Vec::new();
    let mut cas_files = Vec::new();
    let mut total_raw_bytes: u64 = 0;
    let mut file_count: usize = 0;

    {
        let mut zip = ZipWriter::new(&mut zip_buf);
        let zstd_level = (compression_level.min(9).max(1)) as i32;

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
                let buf = fs::read(src).map_err(|e| format!("Failed reading {}: {e}", src.display()))?;
                total_raw_bytes += buf.len() as u64;
                file_count += 1;

                if deduplicate {
                    let hash = store_cas_blob(backup_dir, &buf, zstd_level)?;
                    cas_files.push(CasFileRef {
                        index: idx,
                        rel_path: file_name,
                        sha256: hash,
                        size_bytes: buf.len() as u64,
                    });
                } else {
                    zip.start_file(format!("files/{idx}/{file_name}"), options)
                        .map_err(|e| format!("ZIP write error: {e}"))?;
                    zip.write_all(&buf).map_err(|e| format!("ZIP write error: {e}"))?;
                }
            } else if src.is_dir() {
                for entry in WalkDir::new(src).into_iter().filter_map(|e| e.ok()) {
                    if !entry.file_type().is_file() {
                        continue;
                    }
                    let rel = match entry.path().strip_prefix(src) {
                        Ok(r) => r.to_string_lossy().replace('\\', "/"),
                        Err(_) => continue,
                    };
                    let buf = fs::read(entry.path())
                        .map_err(|e| format!("Failed reading {}: {e}", entry.path().display()))?;
                    total_raw_bytes += buf.len() as u64;
                    file_count += 1;

                    if deduplicate {
                        let hash = store_cas_blob(backup_dir, &buf, zstd_level)?;
                        cas_files.push(CasFileRef {
                            index: idx,
                            rel_path: rel,
                            sha256: hash,
                            size_bytes: buf.len() as u64,
                        });
                    } else {
                        zip.start_file(format!("files/{idx}/{rel}"), options)
                            .map_err(|e| format!("ZIP write error: {e}"))?;
                        zip.write_all(&buf).map_err(|e| format!("ZIP write error: {e}"))?;
                    }
                }
            }
        }

        let registry_dump = export_registry_entries(&game.resolved_registry);
        let created_at = Utc::now().to_rfc3339();
        let manifest_file = SnapshotManifestFile {
            schema_version: 2,
            game_id: game.id.clone(),
            game_name: game.name.clone(),
            created_at,
            source: source.to_string(),
            path_mappings,
            registry_dump,
            cas_files,
        };

        let manifest_json = serde_json::to_string_pretty(&manifest_file)
            .map_err(|e| format!("Failed to serialize snapshot manifest: {e}"))?;
        zip.start_file("gamesavecraft-manifest.json", options)
            .map_err(|e| format!("ZIP manifest error: {e}"))?;
        zip.write_all(manifest_json.as_bytes())
            .map_err(|e| format!("ZIP manifest write error: {e}"))?;
        zip.finish().map_err(|e| format!("ZIP finalize error: {e}"))?;
    }

    let raw_zip = zip_buf.into_inner();
    let final_bytes = if use_encrypt {
        crypto::encrypt_bytes(&raw_zip, master_password.unwrap_or(""))?
    } else {
        raw_zip
    };

    fs::write(&archive_path, &final_bytes)
        .map_err(|e| format!("Failed writing {}: {e}", archive_path.display()))?;

    let compressed_size_bytes = final_bytes.len() as u64;
    let sha256 = sha256_bytes(&final_bytes);

    let snapshot = BackupSnapshot {
        id: snapshot_id,
        game_id: game.id.clone(),
        game_name: game.name.clone(),
        created_at: Utc::now().to_rfc3339(),
        size_bytes: total_raw_bytes,
        compressed_size_bytes,
        file_count,
        registry_count: game.resolved_registry.len(),
        archive_path: archive_path.to_string_lossy().to_string(),
        sha256,
        note,
        source: source.to_string(),
        encrypted: use_encrypt,
        deduplicated: deduplicate,
        codec: codec.to_string(),
    };

    if custom_output_path.is_none() {
        let mut all = storage::load_snapshots();
        all.insert(0, snapshot.clone());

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
    }

    storage::append_log(
        "backup",
        "success",
        &format!("Backed up {}", game.name),
        &format!(
            "{file_count} files ({compressed_size_bytes} bytes) [{source} | {codec}{}{}]",
            if deduplicate { " | CAS" } else { "" },
            if use_encrypt { " | AES-256" } else { "" }
        ),
    );

    Ok(snapshot)
}

pub fn create_backups(
    game_ids: &[String],
    source: &str,
    note: Option<String>,
    dest_override: Option<String>,
) -> Result<Vec<BackupSnapshot>, String> {
    create_backups_with_password(game_ids, source, note, dest_override, None)
}

pub fn create_backups_with_password(
    game_ids: &[String],
    source: &str,
    note: Option<String>,
    dest_override: Option<String>,
    master_password: Option<&str>,
) -> Result<Vec<BackupSnapshot>, String> {
    let settings = storage::load_settings();
    let backup_dir = PathBuf::from(dest_override.unwrap_or(settings.backup_dir.clone()));
    let detected = scanner::scan_games();
    let pwd = if settings.encryption_enabled { master_password } else { None };

    let mut created = Vec::new();
    for id in game_ids {
        if let Some(game) = detected.iter().find(|g| g.id == *id) {
            match create_snapshot_with_options(
                game,
                &backup_dir,
                &settings.compression_codec,
                settings.compression_level,
                settings.max_snapshots_per_game,
                source,
                note.clone(),
                settings.deduplicate_blobs,
                pwd,
                settings.guardian_enabled,
                None,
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

pub fn inspect_snapshot_diff(
    snapshot_id: &str,
    master_password: Option<&str>,
) -> Result<Vec<SnapshotFileDiff>, String> {
    let snapshots = storage::load_snapshots();
    let snap = snapshots
        .iter()
        .find(|s| s.id == snapshot_id)
        .ok_or_else(|| "Snapshot not found".to_string())?;

    let archive_path = Path::new(&snap.archive_path);
    if !archive_path.exists() {
        return Err(format!("Archive file missing: {}", snap.archive_path));
    }

    let bytes = open_snapshot_archive_bytes(archive_path, master_password)?;
    let mut zip = ZipArchive::new(Cursor::new(bytes))
        .map_err(|e| format!("Invalid ZIP archive: {e}"))?;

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

    let mapping_by_idx: HashMap<usize, &PathMapping> =
        manifest.path_mappings.iter().map(|m| (m.index, m)).collect();

    let mut diffs = Vec::new();

    // CAS files
    for cf in &manifest.cas_files {
        let Some(mapping) = mapping_by_idx.get(&cf.index) else {
            continue;
        };
        let target_path = if mapping.is_file {
            PathBuf::from(&mapping.original_path)
        } else {
            PathBuf::from(&mapping.original_path).join(cf.rel_path.replace('/', "\\"))
        };
        let disk_size = fs::metadata(&target_path).ok().map(|m| m.len());
        let status = match disk_size {
            None => "missing_on_disk",
            Some(ds) if ds == cf.size_bytes => "unchanged",
            Some(_) => "modified",
        };
        diffs.push(SnapshotFileDiff {
            archive_entry: format!("cas:{}:{}", cf.index, cf.rel_path),
            target_path: target_path.to_string_lossy().to_string(),
            archive_size: cf.size_bytes,
            disk_size,
            status: status.to_string(),
        });
    }

    // Embedded ZIP files
    for i in 0..zip.len() {
        let entry = zip.by_index(i).map_err(|e| format!("ZIP entry error: {e}"))?;
        let name = entry.name().to_string();
        if !name.starts_with("files/") || entry.is_dir() {
            continue;
        }
        let rest = &name["files/".len()..];
        let Some((idx_str, rel_path)) = rest.split_once('/') else {
            continue;
        };
        let Ok(idx) = idx_str.parse::<usize>() else {
            continue;
        };
        let Some(mapping) = mapping_by_idx.get(&idx) else {
            continue;
        };
        let target_path = if mapping.is_file {
            PathBuf::from(&mapping.original_path)
        } else {
            PathBuf::from(&mapping.original_path).join(rel_path.replace('/', "\\"))
        };
        let archive_size = entry.size();
        let disk_size = fs::metadata(&target_path).ok().map(|m| m.len());
        let status = match disk_size {
            None => "missing_on_disk",
            Some(ds) if ds == archive_size => "unchanged",
            Some(_) => "modified",
        };
        diffs.push(SnapshotFileDiff {
            archive_entry: name,
            target_path: target_path.to_string_lossy().to_string(),
            archive_size,
            disk_size,
            status: status.to_string(),
        });
    }

    diffs.sort_by(|a, b| a.target_path.cmp(&b.target_path));
    Ok(diffs)
}

pub fn restore_snapshot_selective(
    snapshot_id: &str,
    selected_entries: Vec<String>,
    create_pre_restore: Option<bool>,
    master_password: Option<&str>,
) -> Result<String, String> {
    let settings = storage::load_settings();
    let backup_dir = PathBuf::from(&settings.backup_dir);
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

    let current_hash = compute_sha256(archive_path)?;
    if !snap.sha256.is_empty() && current_hash != snap.sha256 {
        return Err("SHA-256 integrity check failed! Archive may be corrupted.".to_string());
    }

    let do_safety = create_pre_restore.unwrap_or(settings.pre_restore_backup);
    if do_safety {
        let detected = scanner::scan_games();
        if let Some(current_game) = detected.iter().find(|g| g.id == snap.game_id) {
            let _ = create_snapshot_for_game(
                current_game,
                &backup_dir,
                settings.compression_level,
                settings.max_snapshots_per_game,
                "pre_restore",
                Some("Automatic safety snapshot before restore".to_string()),
            );
        }
    }

    let filter: HashSet<String> = selected_entries.into_iter().collect();
    let restore_all = filter.is_empty();

    let bytes = open_snapshot_archive_bytes(archive_path, master_password)?;
    let mut zip = ZipArchive::new(Cursor::new(bytes))
        .map_err(|e| format!("Invalid ZIP archive: {e}"))?;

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

    let mapping_by_idx: HashMap<usize, &PathMapping> =
        manifest.path_mappings.iter().map(|m| (m.index, m)).collect();

    let mut restored_files = 0usize;

    // 1. Restore CAS-referenced files
    for cf in &manifest.cas_files {
        let entry_key = format!("cas:{}:{}", cf.index, cf.rel_path);
        if !restore_all && !filter.contains(&entry_key) {
            continue;
        }
        let Some(mapping) = mapping_by_idx.get(&cf.index) else {
            continue;
        };
        let target_path = if mapping.is_file {
            PathBuf::from(&mapping.original_path)
        } else {
            PathBuf::from(&mapping.original_path).join(cf.rel_path.replace('/', "\\"))
        };
        if let Some(parent) = target_path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("Failed creating dir: {e}"))?;
        }
        let data = read_cas_blob(&backup_dir, &cf.sha256)?;
        fs::write(&target_path, data)
            .map_err(|e| format!("Failed writing {}: {e}", target_path.display()))?;
        restored_files += 1;
    }

    // 2. Restore embedded ZIP files
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|e| format!("ZIP entry error: {e}"))?;
        let name = entry.name().to_string();
        if !name.starts_with("files/") || entry.is_dir() {
            continue;
        }
        if !restore_all && !filter.contains(&name) {
            continue;
        }
        let rest = &name["files/".len()..];
        let Some((idx_str, rel_path)) = rest.split_once('/') else {
            continue;
        };
        let Ok(idx) = idx_str.parse::<usize>() else {
            continue;
        };
        let Some(mapping) = mapping_by_idx.get(&idx) else {
            continue;
        };
        let target_path = if mapping.is_file {
            PathBuf::from(&mapping.original_path)
        } else {
            PathBuf::from(&mapping.original_path).join(rel_path.replace('/', "\\"))
        };
        if let Some(parent) = target_path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("Failed creating dir: {e}"))?;
        }
        let mut out = File::create(&target_path)
            .map_err(|e| format!("Failed writing {}: {e}", target_path.display()))?;
        std::io::copy(&mut entry, &mut out)
            .map_err(|e| format!("Failed extracting {}: {e}", target_path.display()))?;
        restored_files += 1;
    }

    if restore_all && !manifest.registry_dump.is_empty() {
        restore_registry_entries(&manifest.registry_dump)?;
    }

    let msg = format!(
        "Restored {} ({restored_files} file(s){}).",
        manifest.game_name,
        if restore_all && !manifest.registry_dump.is_empty() {
            format!(", {} registry keys", manifest.registry_dump.len())
        } else {
            String::new()
        }
    );
    storage::append_log("restore", "success", &format!("Restored {}", manifest.game_name), &msg);
    Ok(msg)
}

pub fn restore_snapshot(snapshot_id: &str, create_pre_restore: Option<bool>) -> Result<String, String> {
    restore_snapshot_selective(snapshot_id, Vec::new(), create_pre_restore, None)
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

pub fn export_save_bundle(game_id: &str, dest_path: &str) -> Result<String, String> {
    let detected = scanner::scan_games();
    let game = detected
        .iter()
        .find(|g| g.id == game_id)
        .ok_or_else(|| "Game not detected on disk".to_string())?;
    let settings = storage::load_settings();
    let out = PathBuf::from(dest_path);
    create_snapshot_with_options(
        game,
        Path::new(&settings.backup_dir),
        "zstd",
        6,
        0,
        "bundle",
        Some(format!("Portable bundle for {}", game.name)),
        false, // self-contained! no CAS refs
        None,
        false,
        Some(&out),
    )?;
    Ok(format!("Exported portable bundle to {}", out.display()))
}

pub fn import_save_bundle(bundle_path: &str, restore_immediately: bool) -> Result<String, String> {
    let src = Path::new(bundle_path);
    if !src.exists() {
        return Err("Bundle file does not exist".to_string());
    }
    let bytes = fs::read(src).map_err(|e| format!("Failed reading bundle: {e}"))?;
    let mut zip = ZipArchive::new(Cursor::new(&bytes))
        .map_err(|e| format!("Invalid .gscbundle archive: {e}"))?;
    let manifest_raw = {
        let mut mf = zip
            .by_name("gamesavecraft-manifest.json")
            .map_err(|_| "Bundle missing gamesavecraft-manifest.json".to_string())?;
        let mut s = String::new();
        mf.read_to_string(&mut s)
            .map_err(|e| format!("Failed reading bundle manifest: {e}"))?;
        s
    };
    let manifest: SnapshotManifestFile = serde_json::from_str(&manifest_raw)
        .map_err(|e| format!("Invalid bundle manifest JSON: {e}"))?;

    let settings = storage::load_settings();
    let dest_dir = PathBuf::from(&settings.backup_dir).join(storage::sanitize_filename(&manifest.game_name));
    fs::create_dir_all(&dest_dir).map_err(|e| format!("Failed creating dir: {e}"))?;
    let snap_id = Uuid::new_v4().to_string();
    let short_id: String = snap_id.chars().take(8).collect();
    let dest = dest_dir.join(format!("bundle_{short_id}.gsc.zip"));
    fs::write(&dest, &bytes).map_err(|e| format!("Failed copying bundle: {e}"))?;

    let snapshot = BackupSnapshot {
        id: snap_id.clone(),
        game_id: manifest.game_id,
        game_name: manifest.game_name.clone(),
        created_at: Utc::now().to_rfc3339(),
        size_bytes: bytes.len() as u64,
        compressed_size_bytes: bytes.len() as u64,
        file_count: zip.len().saturating_sub(1),
        registry_count: manifest.registry_dump.len(),
        archive_path: dest.to_string_lossy().to_string(),
        sha256: sha256_bytes(&bytes),
        note: Some("Imported portable .gscbundle".to_string()),
        source: "bundle".to_string(),
        encrypted: false,
        deduplicated: false,
        codec: "zstd".to_string(),
    };

    let mut all = storage::load_snapshots();
    all.insert(0, snapshot);
    storage::save_snapshots(&all)?;

    if restore_immediately {
        return restore_snapshot(&snap_id, Some(true));
    }
    Ok(format!("Imported portable bundle for {} into Snapshots!", manifest.game_name))
}

fn read_magic(path: &Path) -> [u8; 6] {
    let mut buf = [0u8; 6];
    if let Ok(mut f) = File::open(path) {
        let _ = f.read(&mut buf);
    }
    buf
}

fn summarize_entry_names(names: Vec<String>, sizes: Vec<u64>, path: &str, engine: &str) -> GsbaPreview {
    let mut top_entries = HashSet::new();
    let mut sample_files = Vec::new();
    let mut file_count = 0usize;
    let mut total_size_bytes = 0u64;

    for (raw, sz) in names.into_iter().zip(sizes.into_iter()) {
        let norm = raw.replace('\\', "/");
        if norm.ends_with('/') {
            continue;
        }
        file_count += 1;
        total_size_bytes += sz;
        if let Some(first) = norm.split('/').next() {
            if !first.is_empty() {
                top_entries.insert(first.to_string());
            }
        }
        if sample_files.len() < 25 {
            sample_files.push(norm);
        }
    }

    let mut detected_entries: Vec<String> = top_entries.into_iter().collect();
    detected_entries.sort();

    GsbaPreview {
        archive_path: path.to_string(),
        file_count,
        total_size_bytes,
        detected_entries,
        sample_files,
        engine: engine.to_string(),
    }
}

fn inspect_with_tar(path: &Path) -> Result<GsbaPreview, String> {
    let output = Command::new("tar")
        .args(["-tf", &path.to_string_lossy()])
        .output()
        .map_err(|e| format!("tar unavailable: {e}"))?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let names: Vec<String> = text
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect();
    let sizes = vec![0u64; names.len()];
    let file_size = fs::metadata(path).map(|m| m.len()).unwrap_or(0);
    let mut preview = summarize_entry_names(names, sizes, &path.to_string_lossy(), "bsdtar");
    preview.total_size_bytes = file_size;
    Ok(preview)
}

fn inspect_with_7z_cli(path: &Path) -> Result<GsbaPreview, String> {
    for bin in ["7z", "7za", "C:\\Program Files\\7-Zip\\7z.exe"] {
        if let Ok(output) = Command::new(bin)
            .args(["l", "-slt", &path.to_string_lossy()])
            .output()
        {
            if !output.status.success() {
                continue;
            }
            let text = String::from_utf8_lossy(&output.stdout);
            let mut names = Vec::new();
            let mut sizes = Vec::new();
            let mut cur_path: Option<String> = None;
            let mut cur_size: u64 = 0;
            for line in text.lines() {
                if let Some(p) = line.strip_prefix("Path = ") {
                    if let Some(prev) = cur_path.take() {
                        names.push(prev);
                        sizes.push(cur_size);
                    }
                    if p != path.to_string_lossy() {
                        cur_path = Some(p.to_string());
                        cur_size = 0;
                    }
                } else if let Some(s) = line.strip_prefix("Size = ") {
                    cur_size = s.trim().parse().unwrap_or(0);
                }
            }
            if let Some(prev) = cur_path {
                names.push(prev);
                sizes.push(cur_size);
            }
            return Ok(summarize_entry_names(names, sizes, &path.to_string_lossy(), "7z-cli"));
        }
    }
    Err("7z CLI not found".to_string())
}

pub fn inspect_gsba(path: &str) -> Result<GsbaPreview, String> {
    let archive_path = Path::new(path);
    if !archive_path.exists() {
        return Err("Selected archive does not exist".to_string());
    }

    let magic = read_magic(archive_path);
    let mut errors = Vec::new();

    if magic.starts_with(b"PK") {
        if let Ok(file) = File::open(archive_path) {
            if let Ok(mut zip) = ZipArchive::new(file) {
                let mut names = Vec::new();
                let mut sizes = Vec::new();
                for i in 0..zip.len() {
                    if let Ok(e) = zip.by_index(i) {
                        if !e.is_dir() {
                            names.push(e.name().to_string());
                            sizes.push(e.size());
                        }
                    }
                }
                return Ok(summarize_entry_names(names, sizes, path, "zip"));
            }
        }
    }

    match sevenz_rust::SevenZReader::open(archive_path, "".into()) {
        Ok(reader) => {
            let mut names = Vec::new();
            let mut sizes = Vec::new();
            for entry in &reader.archive().files {
                if !entry.is_directory() {
                    names.push(entry.name().to_string());
                    sizes.push(entry.size());
                }
            }
            return Ok(summarize_entry_names(names, sizes, path, "sevenz-rust"));
        }
        Err(e) => errors.push(format!("sevenz-rust: {e}")),
    }

    match inspect_with_tar(archive_path) {
        Ok(preview) => return Ok(preview),
        Err(e) => errors.push(format!("tar: {e}")),
    }

    match inspect_with_7z_cli(archive_path) {
        Ok(preview) => return Ok(preview),
        Err(e) => errors.push(format!("7z: {e}")),
    }

    Err(format!("Unable to inspect archive ({})", errors.join(" | ")))
}

fn extract_archive_multi_engine(archive_path: &Path, dest: &Path) -> Result<String, String> {
    fs::create_dir_all(dest).map_err(|e| format!("Failed creating extract dir: {e}"))?;
    let magic = read_magic(archive_path);
    let mut errors = Vec::new();

    if magic.starts_with(b"PK") {
        if let Ok(file) = File::open(archive_path) {
            if let Ok(mut zip) = ZipArchive::new(file) {
                if zip.extract(dest).is_ok() {
                    return Ok("zip".to_string());
                }
            }
        }
    }

    match sevenz_rust::decompress_file(archive_path, dest) {
        Ok(_) => return Ok("sevenz-rust".to_string()),
        Err(e) => errors.push(format!("sevenz-rust: {e}")),
    }

    match Command::new("tar")
        .args(["-xf", &archive_path.to_string_lossy(), "-C", &dest.to_string_lossy()])
        .output()
    {
        Ok(out) if out.status.success() => return Ok("bsdtar".to_string()),
        Ok(out) => errors.push(format!("tar: {}", String::from_utf8_lossy(&out.stderr).trim())),
        Err(e) => errors.push(format!("tar: {e}")),
    }

    for bin in ["7z", "7za", "C:\\Program Files\\7-Zip\\7z.exe"] {
        if let Ok(out) = Command::new(bin)
            .args([
                "x",
                "-y",
                &format!("-o{}", dest.to_string_lossy()),
                &archive_path.to_string_lossy(),
            ])
            .output()
        {
            if out.status.success() {
                return Ok("7z-cli".to_string());
            }
            errors.push(format!("{bin}: {}", String::from_utf8_lossy(&out.stderr).trim()));
        }
    }

    Err(format!("All extraction engines failed ({})", errors.join(" | ")))
}

fn extract_xml_tag(xml: &str, tag: &str) -> Option<String> {
    let open = format!("<{tag}>");
    let close = format!("</{tag}>");
    let start = xml.find(&open)? + open.len();
    let end = xml[start..].find(&close)? + start;
    let val = xml[start..end].trim();
    if val.is_empty() { None } else { Some(val.to_string()) }
}

fn detect_gsm_original_path(extracted_dir: &Path) -> Option<String> {
    let env = PathEnv::discover();
    for entry in WalkDir::new(extracted_dir).max_depth(3).into_iter().filter_map(|e| e.ok()) {
        if !entry.file_type().is_file() {
            continue;
        }
        let ext = entry.path().extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
        if ext != "xml" {
            continue;
        }
        let Ok(xml) = fs::read_to_string(entry.path()) else {
            continue;
        };
        let special = extract_xml_tag(&xml, "SpecialPath")
            .or_else(|| extract_xml_tag(&xml, "specialpath"));
        let rel = extract_xml_tag(&xml, "Path")
            .or_else(|| extract_xml_tag(&xml, "path"));

        if let Some(sp) = special {
            let prefix = match sp.to_uppercase().as_str() {
                "APPDATA" | "%APPDATA%" => Some(env.app_data.clone()),
                "LOCALAPPDATA" | "%LOCALAPPDATA%" => Some(env.local_app_data.clone()),
                "DOCUMENTS" | "MYDOCUMENTS" | "%DOCUMENTS%" => env.documents_dirs.first().cloned(),
                "USERPROFILE" | "%USERPROFILE%" => Some(env.user_profile.clone()),
                "SAVEDGAMES" | "SAVED_GAMES" => Some(format!("{}\\Saved Games", env.user_profile)),
                "PUBLIC" | "%PUBLIC%" => Some(env.public.clone()),
                "PROGRAMDATA" | "%PROGRAMDATA%" => Some(env.program_data.clone()),
                _ => None,
            };
            if let Some(base) = prefix {
                let full = match rel {
                    Some(r) => format!("{base}\\{}", r.trim_start_matches(['\\', '/'])),
                    None => base,
                };
                return Some(full);
            }
        }
    }
    None
}

fn convert_dir_to_snapshot(game_name: &str, extracted_dir: &Path, source: &str) -> Result<BackupSnapshot, String> {
    let settings = storage::load_settings();
    let smart_target = detect_gsm_original_path(extracted_dir);
    let mut file_count = 0usize;
    let mut size_bytes = 0u64;
    for entry in WalkDir::new(extracted_dir).into_iter().filter_map(|e| e.ok()) {
        if entry.file_type().is_file() {
            file_count += 1;
            size_bytes += entry.metadata().map(|m| m.len()).unwrap_or(0);
        }
    }

    let note = if let Some(ref t) = smart_target {
        format!("Smart .gsba import (detected original path: {t})")
    } else {
        format!("Imported from legacy .gsba ({game_name})")
    };

    let game = DetectedGame {
        id: crate::manifest::slugify_id(game_name),
        name: game_name.to_string(),
        is_official: false,
        store: "Legacy".to_string(),
        steam_id: None,
        total_size_bytes: size_bytes,
        file_count,
        last_modified: Some(Utc::now().to_rfc3339()),
        resolved_paths: vec![crate::models::ResolvedSavePath {
            path: extracted_dir.to_string_lossy().to_string(),
            template: smart_target.unwrap_or_else(|| extracted_dir.to_string_lossy().to_string()),
            size_bytes,
            file_count,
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

    create_snapshot_with_options(
        &game,
        Path::new(&settings.backup_dir),
        &settings.compression_codec,
        settings.compression_level,
        0,
        source,
        Some(note),
        settings.deduplicate_blobs,
        None,
        false,
        None,
    )
}

pub fn import_gsba(
    path: &str,
    target_dir: Option<String>,
    convert_to_snapshot: bool,
) -> Result<(String, Option<String>), String> {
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
        .map(|d| PathBuf::from(d).join(storage::sanitize_filename(&stem)))
        .unwrap_or_else(|| {
            PathBuf::from(&settings.backup_dir)
                .join("Imported GSBA")
                .join(storage::sanitize_filename(&stem))
        });

    let engine = extract_archive_multi_engine(archive_path, &dest)?;

    let snapshot_id = if convert_to_snapshot {
        let snap = convert_dir_to_snapshot(&stem, &dest, "gsba_import")?;
        Some(snap.id)
    } else {
        None
    };

    let msg = format!("Imported {stem} via {engine} → {}", dest.display());
    storage::append_log("restore", "success", &format!("Imported {stem}"), &msg);
    Ok((msg, snapshot_id))
}

pub fn scan_gsba_folder(folder: &str) -> Vec<String> {
    let mut found = Vec::new();
    for entry in WalkDir::new(folder).into_iter().filter_map(|e| e.ok()) {
        if entry.file_type().is_file() {
            let ext = entry
                .path()
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            if ext == "gsba" || ext == "7z" {
                found.push(entry.path().to_string_lossy().to_string());
            }
        }
    }
    found.sort();
    found
}

pub fn import_gsba_batch(
    paths: Vec<String>,
    target_dir: Option<String>,
    convert_to_snapshots: bool,
) -> GsbaBatchResult {
    let total = paths.len();
    let mut succeeded = 0usize;
    let mut failed = 0usize;
    let mut items = Vec::with_capacity(total);

    for p in paths {
        match import_gsba(&p, target_dir.clone(), convert_to_snapshots) {
            Ok((message, snapshot_id)) => {
                succeeded += 1;
                items.push(GsbaBatchItemResult {
                    path: p,
                    success: true,
                    message,
                    snapshot_id,
                });
            }
            Err(message) => {
                failed += 1;
                storage::append_log("restore", "error", "Batch .gsba import failed", &format!("{p}: {message}"));
                items.push(GsbaBatchItemResult {
                    path: p,
                    success: false,
                    message,
                    snapshot_id: None,
                });
            }
        }
    }

    GsbaBatchResult {
        total,
        succeeded,
        failed,
        items,
    }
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
    fn snapshot_zstd_cas_diff_and_restore_roundtrip() {
        let temp = std::env::temp_dir().join(format!("gsc_v3_test_{}", Uuid::new_v4()));
        let save_dir = temp.join("save_src");
        let backup_dir = temp.join("backups");
        fs::create_dir_all(&save_dir).unwrap();
        let save_file = save_dir.join("slot1.sav");
        fs::write(&save_file, b"zstd-cas-save-data-payload-12345").unwrap();

        let game = DetectedGame {
            id: "test-v3-roundtrip".to_string(),
            name: "Test V3 Roundtrip".to_string(),
            is_official: false,
            store: "Custom".to_string(),
            steam_id: None,
            total_size_bytes: 32,
            file_count: 1,
            last_modified: None,
            resolved_paths: vec![ResolvedSavePath {
                path: save_dir.to_string_lossy().to_string(),
                template: save_dir.to_string_lossy().to_string(),
                size_bytes: 32,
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

        let snap = create_snapshot_with_options(
            &game,
            &backup_dir,
            "zstd",
            6,
            5,
            "native",
            None,
            false,
            Some("test-pass"),
            false,
            None,
        )
        .expect("encrypted zstd backup should succeed");
        assert!(snap.encrypted);
        assert!(Path::new(&snap.archive_path).exists());

        fs::write(&save_file, b"corrupted").unwrap();
        let diffs = inspect_snapshot_diff(&snap.id, Some("test-pass")).expect("diff should decrypt");
        assert_eq!(diffs.len(), 1);
        assert_eq!(diffs[0].status, "modified");

        let res = restore_snapshot_selective(
            &snap.id,
            vec![diffs[0].archive_entry.clone()],
            Some(false),
            Some("test-pass"),
        )
        .expect("encrypted selective restore should succeed");
        assert!(res.contains("Restored Test V3 Roundtrip"));
        assert_eq!(fs::read(&save_file).unwrap(), b"zstd-cas-save-data-payload-12345");

        let _ = delete_snapshot(&snap.id);
        let _ = fs::remove_dir_all(&temp);
    }
}
