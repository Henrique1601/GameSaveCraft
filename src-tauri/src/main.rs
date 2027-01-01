// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn print_help() {
    println!("GameSaveCraft v{} CLI", env!("CARGO_PKG_VERSION"));
    println!("Usage:");
    println!("  gamesavecraft.exe                   Launch desktop GUI");
    println!("  gamesavecraft.exe scan              Scan PC and list detected games");
    println!("  gamesavecraft.exe health            Run Save Guardian health check");
    println!("  gamesavecraft.exe backup --all      Back up all detected games");
    println!("  gamesavecraft.exe backup <game_id>  Back up one game by ID");
    println!("  gamesavecraft.exe restore <snap_id> Restore a snapshot by ID");
    println!("  gamesavecraft.exe --run-scheduled <task_id>");
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if let Some(cmd) = args.get(1) {
        match cmd.as_str() {
            "--help" | "-h" | "help" => {
                print_help();
                std::process::exit(0);
            }
            "scan" | "--scan-test" => {
                std::process::exit(gamesavecraft_lib::run_scan_cli_test());
            }
            "health" => {
                std::process::exit(gamesavecraft_lib::run_cli_health());
            }
            "backup" => {
                let target = args.get(2).map(|s| s.as_str()).unwrap_or("--all");
                std::process::exit(gamesavecraft_lib::run_cli_backup(target));
            }
            "restore" => {
                if let Some(id) = args.get(2) {
                    std::process::exit(gamesavecraft_lib::run_cli_restore(id));
                } else {
                    eprintln!("Missing snapshot ID. Use: gamesavecraft.exe restore <snap_id>");
                    std::process::exit(1);
                }
            }
            "--run-scheduled" => {
                if let Some(task_id) = args.get(2) {
                    std::process::exit(gamesavecraft_lib::run_headless_scheduled(task_id));
                }
            }
            _ => {}
        }
    }

    gamesavecraft_lib::run();
}
