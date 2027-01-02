mod backup;
mod commands;
mod crypto;
mod guardian;
mod manifest;
mod migrator;
mod models;
mod paths;
mod profiles;
mod scanner;
mod scheduler;
mod spreader;
mod storage;
mod synclink;

use commands::AppState;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager};

pub fn run_headless_scheduled(task_id: &str) -> i32 {
    match scheduler::run_task_now(task_id) {
        Ok(count) => {
            println!("GameSaveCraft scheduled task {task_id} completed: {count} backup(s).");
            0
        }
        Err(err) => {
            eprintln!("GameSaveCraft scheduled task {task_id} failed: {err}");
            1
        }
    }
}

pub fn run_scan_cli_test() -> i32 {
    let (_rules, status) = manifest::load_combined_rules();
    let games = scanner::scan_games();
    println!("Manifest: {} ({} rules)", status.source, status.total_games);
    println!("Detected games: {}", games.len());
    for g in games.iter().take(25) {
        println!("  - {} [{}] ({} files)", g.name, g.store, g.file_count);
    }
    0
}

pub fn run_cli_backup(target: &str) -> i32 {
    let ids = if target == "--all" || target == "all" {
        scanner::scan_games().into_iter().map(|g| g.id).collect()
    } else {
        vec![target.to_string()]
    };
    match backup::create_backups(&ids, "cli", Some("CLI backup".to_string()), None) {
        Ok(snaps) => {
            println!("Created {} snapshot(s).", snaps.len());
            0
        }
        Err(err) => {
            eprintln!("CLI backup failed: {err}");
            1
        }
    }
}

pub fn run_cli_restore(snapshot_id: &str) -> i32 {
    match backup::restore_snapshot(snapshot_id, Some(true)) {
        Ok(msg) => {
            println!("{msg}");
            0
        }
        Err(err) => {
            eprintln!("CLI restore failed: {err}");
            1
        }
    }
}

pub fn run_cli_health() -> i32 {
    let games = scanner::scan_games();
    let mut warnings = 0usize;
    let mut critical = 0usize;
    for g in &games {
        let report = guardian::inspect_game_health(g);
        if report.status == "critical" {
            critical += 1;
            println!("[CRITICAL] {} -> {}", g.name, report.issues.join("; "));
        } else if report.status == "warning" {
            warnings += 1;
            println!("[WARNING]  {} -> {}", g.name, report.issues.join("; "));
        }
    }
    println!(
        "Save Guardian checked {} game(s): {} healthy, {} warning, {} critical.",
        games.len(),
        games.len().saturating_sub(warnings + critical),
        warnings,
        critical
    );
    0
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            let show_i = MenuItem::with_id(app, "show", "Abrir GameSaveCraft", true, None::<&str>)?;
            let backup_i = MenuItem::with_id(app, "backup_all", "Backup All", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "Sair", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_i, &backup_i, &quit_i])?;

            if let Some(icon) = app.default_window_icon() {
                let _tray = TrayIconBuilder::new()
                    .icon(icon.clone())
                    .tooltip("GameSaveCraft v3.0")
                    .menu(&menu)
                    .show_menu_on_left_click(false)
                    .on_menu_event(|app, event| match event.id.as_ref() {
                        "show" => {
                            if let Some(win) = app.get_webview_window("main") {
                                let _ = win.show();
                                let _ = win.set_focus();
                            }
                        }
                        "backup_all" => {
                            if let Some(win) = app.get_webview_window("main") {
                                let _ = win.emit("tray-backup-all", ());
                            }
                        }
                        "quit" => {
                            app.exit(0);
                        }
                        _ => {}
                    })
                    .on_tray_icon_event(|tray, event| {
                        if let TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } = event
                        {
                            if let Some(win) = tray.app_handle().get_webview_window("main") {
                                let _ = win.show();
                                let _ = win.set_focus();
                            }
                        }
                    })
                    .build(app)?;
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let settings = storage::load_settings();
                if settings.minimize_to_tray {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_manifest_status,
            commands::sync_manifest,
            commands::scan_games,
            commands::create_backups,
            commands::list_snapshots,
            commands::inspect_snapshot_diff,
            commands::restore_snapshot,
            commands::restore_snapshot_selective,
            commands::delete_snapshot,
            commands::check_game_health,
            commands::check_all_health,
            commands::get_cas_stats,
            commands::set_master_password,
            commands::clear_master_password,
            commands::get_encryption_status,
            commands::export_save_bundle,
            commands::import_save_bundle,
            commands::list_migration_targets,
            commands::migrate_save_folder,
            commands::inspect_gsba,
            commands::import_gsba,
            commands::scan_gsba_folder,
            commands::import_gsba_batch,
            commands::list_profiles,
            commands::create_profile,
            commands::switch_profile,
            commands::delete_profile,
            commands::start_gameplay_backup,
            commands::stop_gameplay_backup,
            commands::get_gameplay_status,
            commands::start_exit_watcher,
            commands::stop_exit_watcher,
            commands::get_exit_watcher_status,
            commands::detect_cloud_providers,
            commands::list_sync_links,
            commands::scan_cloud_relinkable,
            commands::check_sync_tools,
            commands::sync_with_git,
            commands::sync_with_rclone,
            commands::link_game_save,
            commands::unlink_game_save,
            commands::relink_from_cloud,
            commands::link_game_saves_batch,
            commands::unlink_game_saves_batch,
            commands::relink_from_cloud_batch,
            commands::add_scan_roots,
            commands::remove_scan_root,
            commands::list_drives,
            commands::check_launchers,
            commands::scan_installed_games,
            commands::list_moved_games,
            commands::move_game_to_drive,
            commands::undo_move_game,
            commands::list_scheduled_tasks,
            commands::save_scheduled_task,
            commands::delete_scheduled_task,
            commands::run_scheduled_task_now,
            commands::list_custom_rules,
            commands::save_custom_rule,
            commands::delete_custom_rule,
            commands::get_settings,
            commands::save_settings,
            commands::get_logs,
            commands::clear_logs,
            commands::check_app_update,
            commands::download_and_install_update,
        ])
        .run(tauri::generate_context!())
        .expect("error while running GameSaveCraft");
}
