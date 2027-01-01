use std::collections::{HashMap, HashSet};
use std::path::Path;

use chrono::{DateTime, Utc};
use rayon::prelude::*;
use walkdir::WalkDir;

use crate::manifest;
use crate::models::{DetectedGame, GameRule, ResolvedRegistryKey, ResolvedSavePath};
use crate::paths::{is_junction_path, PathEnv};
use crate::storage;

fn measure_path(path: &Path) -> (u64, usize, Option<String>) {
    let mut size: u64 = 0;
    let mut files: usize = 0;
    let mut latest: Option<std::time::SystemTime> = None;

    if path.is_file() {
        if let Ok(meta) = path.metadata() {
            size = meta.len();
            files = 1;
            latest = meta.modified().ok();
        }
    } else if path.is_dir() {
        for entry in WalkDir::new(path).into_iter().filter_map(|e| e.ok()) {
            if entry.file_type().is_file() {
                if let Ok(meta) = entry.metadata() {
                    size += meta.len();
                    files += 1;
                    if let Ok(mtime) = meta.modified() {
                        if latest.map(|l| mtime > l).unwrap_or(true) {
                            latest = Some(mtime);
                        }
                    }
                }
            }
        }
    }

    let latest_iso = latest.map(|t| DateTime::<Utc>::from(t).to_rfc3339());
    (size, files, latest_iso)
}

#[cfg(windows)]
fn inspect_registry_key(hive: &str, key_path: &str, values: &[String]) -> Option<ResolvedRegistryKey> {
    use winreg::enums::*;
    use winreg::RegKey;

    let root = match hive.to_uppercase().as_str() {
        "HKCU" | "HKEY_CURRENT_USER" => RegKey::predef(HKEY_CURRENT_USER),
        "HKLM" | "HKEY_LOCAL_MACHINE" => RegKey::predef(HKEY_LOCAL_MACHINE),
        "HKU" | "HKEY_USERS" => RegKey::predef(HKEY_USERS),
        _ => return None,
    };

    let sub = root.open_subkey(key_path).ok()?;
    let count = if values.is_empty() {
        sub.enum_values().count()
    } else {
        values
            .iter()
            .filter(|v| sub.get_raw_value(v.as_str()).is_ok())
            .count()
    };

    Some(ResolvedRegistryKey {
        hive: hive.to_string(),
        key_path: key_path.to_string(),
        value_count: count,
        values: values.to_vec(),
    })
}

#[cfg(not(windows))]
fn inspect_registry_key(
    _hive: &str,
    _key_path: &str,
    _values: &[String],
) -> Option<ResolvedRegistryKey> {
    None
}

fn resolve_game(
    rule: &GameRule,
    env: &PathEnv,
    snapshot_stats: &HashMap<String, (usize, Option<String>)>,
    detect_steamemu: bool,
) -> Option<DetectedGame> {
    let mut seen_paths = HashSet::new();
    let mut resolved_paths = Vec::new();
    let mut total_size: u64 = 0;
    let mut total_files: usize = 0;
    let mut latest_mod: Option<String> = None;
    let mut is_linked = false;
    let mut link_target: Option<String> = None;

    for dir_rule in &rule.directories {
        for expanded in env.expand_template(
            &dir_rule.path_template,
            rule.steam_id,
            &rule.install_dirs,
            &rule.name,
        ) {
            // Collapse trailing \* cleanly to its parent folder so we don't spam hundreds of files
            let cleaned = if let Some(stripped) = expanded.strip_suffix("\\*") {
                stripped.to_string()
            } else {
                expanded
            };

            let candidates: Vec<String> = if cleaned.contains('*') || cleaned.contains('?') {
                glob::glob(&cleaned)
                    .ok()
                    .map(|paths| {
                        paths
                            .filter_map(|p| p.ok())
                            .map(|p| p.to_string_lossy().to_string())
                            .collect()
                    })
                    .unwrap_or_default()
            } else {
                vec![cleaned]
            };

            for candidate in candidates {
                let norm = candidate.to_lowercase();
                if seen_paths.contains(&norm) {
                    continue;
                }
                let p = Path::new(&candidate);
                if !p.exists() {
                    continue;
                }
                seen_paths.insert(norm);

                let (is_junc, target) = is_junction_path(p);
                if is_junc {
                    is_linked = true;
                    if link_target.is_none() {
                        link_target = target.clone();
                    }
                }

                let (size_bytes, file_count, mtime) = measure_path(p);
                if file_count == 0 && !is_junc {
                    continue;
                }
                total_size += size_bytes;
                total_files += file_count;
                if let Some(m) = &mtime {
                    if latest_mod.as_ref().map(|l| m > l).unwrap_or(true) {
                        latest_mod = Some(m.clone());
                    }
                }

                resolved_paths.push(ResolvedSavePath {
                    path: candidate,
                    template: dir_rule.path_template.clone(),
                    size_bytes,
                    file_count,
                    last_modified: mtime,
                    is_junction: is_junc,
                    junction_target: target,
                    include_globs: dir_rule.include_globs.clone(),
                    exclude_globs: dir_rule.exclude_globs.clone(),
                    recursive: dir_rule.recursive,
                });
            }
        }
    }

    let official_path_count = resolved_paths.len();
    let mut found_steamemu = false;

    if detect_steamemu {
        if let Some(sid) = rule.steam_id {
            for (provider, emu_path) in env.find_steamemu_paths(sid) {
                let norm = emu_path.to_lowercase();
                if seen_paths.contains(&norm) {
                    continue;
                }
                let p = Path::new(&emu_path);
                if !p.exists() {
                    continue;
                }
                let (size_bytes, file_count, mtime) = measure_path(p);
                if file_count == 0 {
                    continue;
                }
                seen_paths.insert(norm);
                found_steamemu = true;
                total_size += size_bytes;
                total_files += file_count;
                if let Some(m) = &mtime {
                    if latest_mod.as_ref().map(|l| m > l).unwrap_or(true) {
                        latest_mod = Some(m.clone());
                    }
                }
                let (is_junc, target) = is_junction_path(p);
                resolved_paths.push(ResolvedSavePath {
                    path: emu_path,
                    template: format!("SteamEmu:{provider}/{sid}"),
                    size_bytes,
                    file_count,
                    last_modified: mtime,
                    is_junction: is_junc,
                    junction_target: target,
                    include_globs: Vec::new(),
                    exclude_globs: Vec::new(),
                    recursive: true,
                });
            }
        }
    }

    let mut resolved_registry = Vec::new();
    for reg in &rule.registry_keys {
        if let Some(found) = inspect_registry_key(&reg.hive, &reg.key_path, &reg.values) {
            resolved_registry.push(found);
        }
    }

    if resolved_paths.is_empty() && resolved_registry.is_empty() {
        return None;
    }

    let store = if !rule.is_official {
        "Custom".to_string()
    } else if found_steamemu && official_path_count == 0 {
        "Non-Steam".to_string()
    } else if let Some(first) = rule.store_tags.first() {
        first.clone()
    } else if rule.steam_id.is_some() {
        "Steam".to_string()
    } else if rule.gog_id.is_some() {
        "GOG".to_string()
    } else {
        "PC".to_string()
    };

    let (snapshot_count, last_backup_at) = snapshot_stats
        .get(&rule.id)
        .cloned()
        .unwrap_or((0, None));

    Some(DetectedGame {
        id: rule.id.clone(),
        name: rule.name.clone(),
        is_official: rule.is_official,
        store,
        steam_id: rule.steam_id,
        total_size_bytes: total_size,
        file_count: total_files,
        last_modified: latest_mod,
        resolved_paths,
        resolved_registry,
        backup_warning: rule.backup_warning.clone(),
        restore_warning: rule.restore_warning.clone(),
        is_linked,
        link_target,
        snapshot_count,
        last_backup_at,
    })
}

pub fn scan_games() -> Vec<DetectedGame> {
    let settings = storage::load_settings();
    let ignored: HashSet<String> = settings.ignored_game_ids.into_iter().collect();
    let (rules, _status) = manifest::load_combined_rules();
    let env = PathEnv::discover();

    let snapshots = storage::load_snapshots();
    let mut snapshot_stats: HashMap<String, (usize, Option<String>)> = HashMap::new();
    for s in snapshots {
        let entry = snapshot_stats.entry(s.game_id).or_insert((0, None));
        entry.0 += 1;
        if entry
            .1
            .as_ref()
            .map(|prev| s.created_at > *prev)
            .unwrap_or(true)
        {
            entry.1 = Some(s.created_at);
        }
    }

    let detect_steamemu = settings.detect_steamemu;
    let mut detected: Vec<DetectedGame> = rules
        .par_iter()
        .filter(|r| !ignored.contains(&r.id))
        .filter_map(|r| resolve_game(r, &env, &snapshot_stats, detect_steamemu))
        .collect();

    detected.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    detected
}
