use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use serde::Deserialize;

#[derive(Debug, Clone)]
pub struct PathEnv {
    pub app_data: String,
    pub local_app_data: String,
    pub documents: String,
    pub public: String,
    pub program_data: String,
    pub user_profile: String,
    pub win_dir: String,
    pub steam_root: Option<String>,
    pub steam_user_ids: Vec<String>,
}

impl PathEnv {
    pub fn discover() -> Self {
        let app_data = std::env::var("APPDATA")
            .ok()
            .or_else(|| dirs::config_dir().map(|p| p.to_string_lossy().to_string()))
            .unwrap_or_default();
        let local_app_data = std::env::var("LOCALAPPDATA")
            .ok()
            .or_else(|| dirs::data_local_dir().map(|p| p.to_string_lossy().to_string()))
            .unwrap_or_default();
        let user_profile = std::env::var("USERPROFILE")
            .ok()
            .or_else(|| dirs::home_dir().map(|p| p.to_string_lossy().to_string()))
            .unwrap_or_default();
        let documents = dirs::document_dir()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|| format!("{}\\Documents", user_profile));
        let public = std::env::var("PUBLIC").unwrap_or_else(|_| "C:\\Users\\Public".to_string());
        let program_data =
            std::env::var("PROGRAMDATA").unwrap_or_else(|_| "C:\\ProgramData".to_string());
        let win_dir = std::env::var("WINDIR").unwrap_or_else(|_| "C:\\Windows".to_string());

        let steam_root = discover_steam_root();
        let steam_user_ids = steam_root
            .as_deref()
            .map(discover_steam_user_ids)
            .unwrap_or_default();

        Self {
            app_data,
            local_app_data,
            documents,
            public,
            program_data,
            user_profile,
            win_dir,
            steam_root,
            steam_user_ids,
        }
    }

    pub fn expand_template(&self, template: &str, install_dir: Option<&str>) -> Vec<String> {
        let mut base = template.trim().replace('/', "\\");

        // Ludusavi placeholders
        let replacements = [
            ("<winAppData>", self.app_data.as_str()),
            ("<winLocalAppData>", self.local_app_data.as_str()),
            ("<winLocalAppDataLow>", &format!("{}\\AppData\\LocalLow", self.user_profile)),
            ("<winDocuments>", self.documents.as_str()),
            ("<winPublic>", self.public.as_str()),
            ("<winProgramData>", self.program_data.as_str()),
            ("<winUserProfile>", self.user_profile.as_str()),
            ("<home>", self.user_profile.as_str()),
            ("<winDir>", self.win_dir.as_str()),
            ("<root>", self.steam_root.as_deref().unwrap_or("")),
            ("<game>", install_dir.unwrap_or("")),
            ("<base>", install_dir.unwrap_or("")),
            // Windows & GSM style variables
            ("%APPDATA%", self.app_data.as_str()),
            ("%LOCALAPPDATA%", self.local_app_data.as_str()),
            ("%USERPROFILE%", self.user_profile.as_str()),
            ("%DOCUMENTS%", self.documents.as_str()),
            ("%PUBLIC%", self.public.as_str()),
            ("%PROGRAMDATA%", self.program_data.as_str()),
            ("%WINDIR%", self.win_dir.as_str()),
            ("%STEAM%", self.steam_root.as_deref().unwrap_or("")),
        ];

        for (token, val) in replacements {
            if base.contains(token) {
                if val.is_empty() && matches!(token, "<base>" | "<game>" | "<root>" | "%STEAM%") {
                    return Vec::new();
                }
                base = base.replace(token, val);
            }
        }

        if base.contains("%STEAM_USERDATA%") {
            if let Some(root) = &self.steam_root {
                let mut out = Vec::new();
                for uid in &self.steam_user_ids {
                    out.push(base.replace("%STEAM_USERDATA%", &format!("{root}\\userdata\\{uid}")));
                }
                return out;
            }
            return Vec::new();
        }

        if base.contains("<storeUserId>") {
            let mut out = Vec::new();
            for uid in &self.steam_user_ids {
                out.push(base.replace("<storeUserId>", uid));
            }
            return out;
        }

        if base.contains('<') && base.contains('>') {
            // Skip unresolved platform-specific placeholders (e.g., <xdgData>)
            return Vec::new();
        }

        vec![base]
    }
}

#[cfg(windows)]
pub fn discover_steam_root() -> Option<String> {
    use winreg::enums::*;
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    if let Ok(key) = hkcu.open_subkey("Software\\Valve\\Steam") {
        if let Ok(path) = key.get_value::<String, _>("SteamPath") {
            let normalized = path.replace('/', "\\");
            if Path::new(&normalized).exists() {
                return Some(normalized);
            }
        }
    }
    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    for sub in [
        "SOFTWARE\\WOW6432Node\\Valve\\Steam",
        "SOFTWARE\\Valve\\Steam",
    ] {
        if let Ok(key) = hklm.open_subkey(sub) {
            if let Ok(path) = key.get_value::<String, _>("InstallPath") {
                let normalized = path.replace('/', "\\");
                if Path::new(&normalized).exists() {
                    return Some(normalized);
                }
            }
        }
    }
    let fallback = "C:\\Program Files (x86)\\Steam";
    if Path::new(fallback).exists() {
        Some(fallback.to_string())
    } else {
        None
    }
}

#[cfg(not(windows))]
pub fn discover_steam_root() -> Option<String> {
    None
}

pub fn discover_steam_user_ids(steam_root: &str) -> Vec<String> {
    let userdata = Path::new(steam_root).join("userdata");
    let mut ids = Vec::new();
    if let Ok(entries) = fs::read_dir(userdata) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if entry.path().is_dir() && name.chars().all(|c| c.is_ascii_digit()) && name != "0" {
                ids.push(name);
            }
        }
    }
    ids
}

pub fn discover_steam_libraries(steam_root: &str) -> Vec<PathBuf> {
    let mut libs = HashSet::new();
    let root_path = PathBuf::from(steam_root);
    if root_path.exists() {
        libs.insert(root_path.clone());
    }

    let vdf_path = root_path.join("steamapps").join("libraryfolders.vdf");
    if let Ok(content) = fs::read_to_string(vdf_path) {
        for line in content.lines() {
            let trimmed = line.trim();
            if let Some(rest) = trimmed.strip_prefix("\"path\"") {
                let val = rest.trim().trim_matches('"').replace("\\\\", "\\");
                let p = PathBuf::from(val);
                if p.exists() {
                    libs.insert(p);
                }
            }
        }
    }

    let mut out: Vec<PathBuf> = libs.into_iter().collect();
    out.sort();
    out
}

#[derive(Debug, Deserialize)]
struct EpicInstalledFile {
    #[serde(rename = "InstallationList")]
    installation_list: Vec<EpicInstalledEntry>,
}

#[derive(Debug, Deserialize)]
struct EpicInstalledEntry {
    #[serde(rename = "AppName")]
    pub app_name: String,
    #[serde(rename = "InstallLocation")]
    pub install_location: String,
}

pub fn discover_epic_games() -> Vec<(String, String)> {
    let manifest_path = PathBuf::from(
        std::env::var("PROGRAMDATA").unwrap_or_else(|_| "C:\\ProgramData".to_string()),
    )
    .join("Epic")
    .join("UnrealEngineLauncher")
    .join("LauncherInstalled.dat");

    if let Ok(raw) = fs::read_to_string(manifest_path) {
        if let Ok(parsed) = serde_json::from_str::<EpicInstalledFile>(&raw) {
            return parsed
                .installation_list
                .into_iter()
                .filter(|e| Path::new(&e.install_location).exists())
                .map(|e| {
                    let folder_name = Path::new(&e.install_location)
                        .file_name()
                        .map(|n| n.to_string_lossy().to_string())
                        .unwrap_or(e.app_name);
                    (folder_name, e.install_location)
                })
                .collect();
        }
    }
    Vec::new()
}

pub fn is_junction_path(path: &Path) -> (bool, Option<String>) {
    #[cfg(windows)]
    {
        if junction::exists(path).unwrap_or(false) {
            let target = junction::get_target(path)
                .ok()
                .map(|p| p.to_string_lossy().to_string());
            return (true, target);
        }
    }
    let _ = path;
    (false, None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn expands_windows_and_ludusavi_tokens() {
        let env = PathEnv {
            app_data: "C:\\Users\\Demo\\AppData\\Roaming".to_string(),
            local_app_data: "C:\\Users\\Demo\\AppData\\Local".to_string(),
            documents: "C:\\Users\\Demo\\Documents".to_string(),
            public: "C:\\Users\\Public".to_string(),
            program_data: "C:\\ProgramData".to_string(),
            user_profile: "C:\\Users\\Demo".to_string(),
            win_dir: "C:\\Windows".to_string(),
            steam_root: Some("C:\\Steam".to_string()),
            steam_user_ids: vec!["12345".to_string(), "67890".to_string()],
        };

        assert_eq!(
            env.expand_template("%APPDATA%\\EldenRing", None),
            vec!["C:\\Users\\Demo\\AppData\\Roaming\\EldenRing"]
        );
        assert_eq!(
            env.expand_template("<winDocuments>/My Games/Skyrim", None),
            vec!["C:\\Users\\Demo\\Documents\\My Games\\Skyrim"]
        );
        assert_eq!(
            env.expand_template("<root>/userdata/<storeUserId>/620", None),
            vec![
                "C:\\Steam\\userdata\\12345\\620",
                "C:\\Steam\\userdata\\67890\\620"
            ]
        );
        assert!(env.expand_template("<xdgData>/SomeGame", None).is_empty());
    }
}
