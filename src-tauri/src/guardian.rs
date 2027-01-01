use std::fs::File;
use std::path::Path;

use walkdir::WalkDir;

use crate::models::{DetectedGame, SaveHealthReport};
use crate::storage;

pub fn inspect_game_health(game: &DetectedGame) -> SaveHealthReport {
    let mut total_files = 0usize;
    let mut zero_byte_count = 0usize;
    let mut locked_count = 0usize;
    let mut issues = Vec::new();

    for sp in &game.resolved_paths {
        let p = Path::new(&sp.path);
        if p.is_file() {
            total_files += 1;
            if let Ok(m) = p.metadata() {
                if m.len() == 0 {
                    zero_byte_count += 1;
                }
            }
            if File::open(p).is_err() {
                locked_count += 1;
            }
        } else if p.is_dir() {
            for entry in WalkDir::new(p).into_iter().filter_map(|e| e.ok()) {
                if !entry.file_type().is_file() {
                    continue;
                }
                total_files += 1;
                if let Ok(m) = entry.metadata() {
                    if m.len() == 0 {
                        zero_byte_count += 1;
                    }
                }
                if File::open(entry.path()).is_err() {
                    locked_count += 1;
                }
            }
        }
    }

    if zero_byte_count > 0 {
        issues.push(format!("{zero_byte_count} file(s) with 0 bytes detected"));
    }
    if locked_count > 0 {
        issues.push(format!("{locked_count} file(s) currently locked or unreadable"));
    }

    // Compare against last snapshot size for sudden drop (>70%)
    let mut size_drop_percent: Option<f32> = None;
    let snapshots = storage::load_snapshots();
    if let Some(latest) = snapshots
        .iter()
        .find(|s| s.game_id == game.id && s.source != "profile" && s.size_bytes > 1024)
    {
        if game.total_size_bytes < latest.size_bytes {
            let drop = (latest.size_bytes - game.total_size_bytes) as f32 / latest.size_bytes as f32 * 100.0;
            if drop >= 70.0 {
                size_drop_percent = Some(drop);
                issues.push(format!(
                    "Sudden save size drop: {:.0}% smaller than last snapshot ({} -> {})",
                    drop, latest.size_bytes, game.total_size_bytes
                ));
            }
        }
    }

    let status = if size_drop_percent.is_some()
        || (total_files > 0 && zero_byte_count == total_files)
    {
        "critical"
    } else if zero_byte_count > 0 || locked_count > 0 {
        "warning"
    } else {
        "healthy"
    };

    SaveHealthReport {
        game_id: game.id.clone(),
        game_name: game.name.clone(),
        status: status.to_string(),
        issues,
        zero_byte_count,
        locked_count,
        size_drop_percent,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::ResolvedSavePath;
    use std::fs;
    use uuid::Uuid;

    #[test]
    fn detects_zero_byte_critical_corruption() {
        let dir = std::env::temp_dir().join(format!("gsc_guardian_{}", Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("corrupt.sav"), b"").unwrap();

        let game = DetectedGame {
            id: "guardian-test-zero".to_string(),
            name: "Guardian Test".to_string(),
            is_official: false,
            store: "Custom".to_string(),
            steam_id: None,
            total_size_bytes: 0,
            file_count: 1,
            last_modified: None,
            resolved_paths: vec![ResolvedSavePath {
                path: dir.to_string_lossy().to_string(),
                template: dir.to_string_lossy().to_string(),
                size_bytes: 0,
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

        let report = inspect_game_health(&game);
        assert_eq!(report.status, "critical");
        assert_eq!(report.zero_byte_count, 1);

        let _ = fs::remove_dir_all(&dir);
    }
}
