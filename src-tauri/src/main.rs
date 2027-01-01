// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "--scan-test") {
        std::process::exit(gamesavecraft_lib::run_scan_cli_test());
    }
    if let Some(pos) = args.iter().position(|a| a == "--run-scheduled") {
        if let Some(task_id) = args.get(pos + 1) {
            let code = gamesavecraft_lib::run_headless_scheduled(task_id);
            std::process::exit(code);
        }
    }

    gamesavecraft_lib::run();
}
