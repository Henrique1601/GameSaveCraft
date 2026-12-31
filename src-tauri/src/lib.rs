mod backup;
mod commands;
mod manifest;
mod models;
mod paths;
mod scanner;
mod scheduler;
mod spreader;
mod storage;
mod synclink;

use commands::AppState;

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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            commands::get_manifest_status,
            commands::sync_manifest,
            commands::scan_games,
            commands::create_backups,
            commands::list_snapshots,
            commands::restore_snapshot,
            commands::delete_snapshot,
            commands::inspect_gsba,
            commands::import_gsba,
            commands::start_gameplay_backup,
            commands::stop_gameplay_backup,
            commands::get_gameplay_status,
            commands::detect_cloud_providers,
            commands::list_sync_links,
            commands::link_game_save,
            commands::unlink_game_save,
            commands::relink_from_cloud,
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running GameSaveCraft");
}
