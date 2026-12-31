use std::process::Command;

use chrono::Utc;
use uuid::Uuid;

use crate::backup;
use crate::models::ScheduledTaskConfig;
use crate::scanner;
use crate::storage;

fn windows_task_name(id: &str) -> String {
    format!("GameSaveCraft_{}", &id[..id.len().min(8)])
}

#[cfg(windows)]
fn register_windows_task(task: &ScheduledTaskConfig) -> Result<(), String> {
    let exe = std::env::current_exe()
        .map_err(|e| format!("Cannot resolve executable path: {e}"))?;
    let task_name = windows_task_name(&task.id);
    let tr = format!("\"{}\" --run-scheduled {}", exe.display(), task.id);

    let (sc, modifier) = match task.schedule_type.as_str() {
        "hourly" => ("HOURLY", "1".to_string()),
        "interval" => ("MINUTE", task.interval_minutes.max(15).to_string()),
        "weekly" => ("WEEKLY", "1".to_string()),
        _ => ("DAILY", "1".to_string()),
    };

    let mut args = vec![
        "/Create".to_string(),
        "/F".to_string(),
        "/TN".to_string(),
        task_name,
        "/TR".to_string(),
        tr,
        "/SC".to_string(),
        sc.to_string(),
        "/MO".to_string(),
        modifier,
    ];

    if sc == "DAILY" || sc == "WEEKLY" {
        let st = if task.time_hhmm.len() == 5 {
            task.time_hhmm.clone()
        } else {
            "20:00".to_string()
        };
        args.push("/ST".to_string());
        args.push(st);
    }

    let output = Command::new("schtasks")
        .args(&args)
        .output()
        .map_err(|e| format!("Failed invoking schtasks: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        storage::append_log(
            "scheduler",
            "warning",
            &format!("Task saved locally ({})", task.name),
            &format!("schtasks warning: {}", stderr.trim()),
        );
    }
    Ok(())
}

#[cfg(not(windows))]
fn register_windows_task(_task: &ScheduledTaskConfig) -> Result<(), String> {
    Ok(())
}

#[cfg(windows)]
fn remove_windows_task(id: &str) {
    let task_name = windows_task_name(id);
    let _ = Command::new("schtasks")
        .args(["/Delete", "/F", "/TN", &task_name])
        .output();
}

#[cfg(not(windows))]
fn remove_windows_task(_id: &str) {}

pub fn save_task(mut task: ScheduledTaskConfig) -> Result<Vec<ScheduledTaskConfig>, String> {
    if task.id.is_empty() {
        task.id = Uuid::new_v4().to_string();
    }

    let mut tasks = storage::load_scheduled_tasks();
    if let Some(existing) = tasks.iter_mut().find(|t| t.id == task.id) {
        *existing = task.clone();
    } else {
        tasks.push(task.clone());
    }
    storage::save_scheduled_tasks(&tasks)?;

    if task.enabled {
        let _ = register_windows_task(&task);
    } else {
        remove_windows_task(&task.id);
    }

    storage::append_log(
        "scheduler",
        "success",
        &format!("Saved schedule: {}", task.name),
        &format!("Type: {} | Enabled: {}", task.schedule_type, task.enabled),
    );
    Ok(tasks)
}

pub fn delete_task(id: &str) -> Result<Vec<ScheduledTaskConfig>, String> {
    let mut tasks = storage::load_scheduled_tasks();
    tasks.retain(|t| t.id != id);
    remove_windows_task(id);
    storage::save_scheduled_tasks(&tasks)?;
    Ok(tasks)
}

pub fn run_task_now(id: &str) -> Result<usize, String> {
    let mut tasks = storage::load_scheduled_tasks();
    let task = tasks
        .iter()
        .find(|t| t.id == id)
        .cloned()
        .ok_or_else(|| "Scheduled task not found".to_string())?;

    let target_ids: Vec<String> = if task.all_detected {
        scanner::scan_games().into_iter().map(|g| g.id).collect()
    } else {
        task.game_ids.clone()
    };

    let snaps = backup::create_backups(
        &target_ids,
        "scheduled",
        Some(format!("Scheduled task: {}", task.name)),
        task.destination_dir.clone(),
    )?;

    if let Some(t) = tasks.iter_mut().find(|t| t.id == id) {
        t.last_run_at = Some(Utc::now().to_rfc3339());
    }
    storage::save_scheduled_tasks(&tasks)?;

    Ok(snaps.len())
}
