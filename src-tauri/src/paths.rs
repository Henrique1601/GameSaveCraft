use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Component, Path, PathBuf};

use serde::Deserialize;

#[derive(Debug, Clone, Default)]
pub struct InstallIndex {
    pub by_steam_id: HashMap<u64, PathBuf>,
    pub by_folder_lower: HashMap<String, Vec<PathBuf>>,
    pub by_name_lower: HashMap<String, Vec<PathBuf>>,
}

impl InstallIndex {
    fn register(&mut self, name: Option<&str>, steam_id: Option<u64>, path: PathBuf) {
        if !path.exists() {
            return;
        }
        if let Some(id) = steam_id {
            self.by_steam_id.entry(id).or_insert_with(|| path.clone());
        }
        if let Some(folder) = path.file_name().map(|n| n.to_string_lossy().to_lowercase()) {
            let list = self.by_folder_lower.entry(folder).or_default();
            if !list.contains(&path) {
                list.push(path.clone());
            }
        }
        if let Some(n) = name {
            let key = n.to_lowercase();
            let list = self.by_name_lower.entry(key).or_default();
            if !list.contains(&path) {
                list.push(path);
            }
        }
    }

    pub fn discover(steam_libraries: &[String]) -> Self {
        let custom_roots = crate::storage::load_settings().custom_scan_roots;
        Self::discover_with_roots(steam_libraries, &custom_roots)
    }

    pub fn discover_with_roots(steam_libraries: &[String], custom_roots: &[String]) -> Self {
        let mut idx = Self::default();

        // 1. Steam apps across ALL library folders
        for lib in steam_libraries {
            let steamapps = Path::new(lib).join("steamapps");
            if let Ok(entries) = fs::read_dir(&steamapps) {
                for entry in entries.flatten() {
                    let fname = entry.file_name().to_string_lossy().to_string();
                    if !fname.starts_with("appmanifest_") || !fname.ends_with(".acf") {
                        continue;
                    }
                    if let Ok(content) = fs::read_to_string(entry.path()) {
                        let appid = parse_acf_value(&content, "appid").and_then(|s| s.parse::<u64>().ok());
                        let name = parse_acf_value(&content, "name");
                        let installdir = parse_acf_value(&content, "installdir");
                        if let Some(dir) = installdir {
                            let full = steamapps.join("common").join(&dir);
                            idx.register(name.as_deref(), appid, full);
                        }
                    }
                }
            }
            // Also scan raw common/ folder for unmanifested or custom games
            let common = steamapps.join("common");
            if let Ok(entries) = fs::read_dir(&common) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    if p.is_dir() {
                        let nm = entry.file_name().to_string_lossy().to_string();
                        idx.register(Some(&nm), None, p);
                    }
                }
            }
        }

        // 2. Epic Games
        for (name, path) in discover_epic_games() {
            idx.register(Some(&name), None, PathBuf::from(path));
        }

        // 3. GOG Registry games
        #[cfg(windows)]
        {
            use winreg::enums::*;
            use winreg::RegKey;
            let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
            for sub in [
                "SOFTWARE\\WOW6432Node\\GOG.com\\Games",
                "SOFTWARE\\GOG.com\\Games",
            ] {
                if let Ok(games_key) = hklm.open_subkey(sub) {
                    for subname in games_key.enum_keys().filter_map(|k| k.ok()) {
                        if let Ok(gkey) = games_key.open_subkey(&subname) {
                            let name = gkey.get_value::<String, _>("gameName").ok();
                            let path = gkey.get_value::<String, _>("path").ok();
                            if let Some(p) = path {
                                idx.register(name.as_deref(), None, PathBuf::from(p));
                            }
                        }
                    }
                }
            }
        }

        // 4. Common game folders across drives (XboxGames, Games, Jogos, etc.)
        for drive_letter in b'C'..=b'Z' {
            let root = format!("{}:\\", drive_letter as char);
            if !Path::new(&root).exists() {
                continue;
            }
            for folder in ["Games", "Jogos", "XboxGames", "GOG Games", "Epic Games", "SteamLibrary\\steamapps\\common"] {
                let candidate = Path::new(&root).join(folder);
                if let Ok(entries) = fs::read_dir(&candidate) {
                    for entry in entries.flatten() {
                        let p = entry.path();
                        if p.is_dir() {
                            let nm = entry.file_name().to_string_lossy().to_string();
                            idx.register(Some(&nm), None, p);
                        }
                    }
                }
            }
        }

        // 5. User-configured custom scan roots (folders or whole drives)
        let skip_dirs = [
            "windows",
            "$recycle.bin",
            "system volume information",
            "recovery",
            "perflogs",
            "msocache",
            "node_modules",
            ".git",
        ];
        for root_raw in custom_roots {
            let root = Path::new(root_raw);
            if !root.exists() {
                continue;
            }
            // Check nested steamapps/common if the user picked a SteamLibrary root
            let nested_common = root.join("steamapps").join("common");
            if let Ok(entries) = fs::read_dir(&nested_common) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    if p.is_dir() {
                        let nm = entry.file_name().to_string_lossy().to_string();
                        idx.register(Some(&nm), None, p);
                    }
                }
            }
            // Depth-2 walk across the selected drive or folder
            if let Ok(level1) = fs::read_dir(root) {
                for e1 in level1.flatten() {
                    let p1 = e1.path();
                    if !p1.is_dir() {
                        continue;
                    }
                    let n1 = e1.file_name().to_string_lossy().to_string();
                    if skip_dirs.contains(&n1.to_lowercase().as_str()) {
                        continue;
                    }
                    idx.register(Some(&n1), None, p1.clone());
                    if let Ok(level2) = fs::read_dir(&p1) {
                        for e2 in level2.flatten() {
                            let p2 = e2.path();
                            if !p2.is_dir() {
                                continue;
                            }
                            let n2 = e2.file_name().to_string_lossy().to_string();
                            if skip_dirs.contains(&n2.to_lowercase().as_str()) {
                                continue;
                            }
                            idx.register(Some(&n2), None, p2);
                        }
                    }
                }
            }
        }

        idx
    }

    pub fn resolve(&self, steam_id: Option<u64>, install_dirs: &[String], game_name: &str) -> Vec<String> {
        let mut results = Vec::new();
        let mut seen = HashSet::new();

        let mut push_unique = |p: &Path| {
            let s = p.to_string_lossy().to_string();
            let k = s.to_lowercase();
            if seen.insert(k) {
                results.push(s);
            }
        };

        if let Some(id) = steam_id {
            if let Some(p) = self.by_steam_id.get(&id) {
                push_unique(p);
            }
        }

        for dir in install_dirs {
            let key = dir.trim().to_lowercase();
            if key.is_empty() {
                continue;
            }
            if let Some(list) = self.by_folder_lower.get(&key) {
                for p in list {
                    push_unique(p);
                }
            }
            if let Some(list) = self.by_name_lower.get(&key) {
                for p in list {
                    push_unique(p);
                }
            }
        }

        let name_key = game_name.to_lowercase();
        if let Some(list) = self.by_name_lower.get(&name_key) {
            for p in list {
                push_unique(p);
            }
        }
        if let Some(list) = self.by_folder_lower.get(&name_key) {
            for p in list {
                push_unique(p);
            }
        }

        results
    }
}

#[derive(Debug, Clone, Default)]
pub struct SteamEmuIndex {
    pub by_steam_id: HashMap<u64, Vec<(String, PathBuf)>>,
}

impl SteamEmuIndex {
    pub fn discover(app_data: &str, local_app_data: &str, public: &str, docs: &[String]) -> Self {
        let mut idx = Self::default();
        let mut roots: Vec<(&str, PathBuf)> = vec![
            ("CODEX", PathBuf::from(public).join("Documents").join("Steam").join("CODEX")),
            ("RUNE", PathBuf::from(public).join("Documents").join("Steam").join("RUNE")),
            ("OnlineFix", PathBuf::from(public).join("Documents").join("OnlineFix")),
            ("Goldberg", PathBuf::from(app_data).join("Goldberg SteamEmu Saves")),
            ("GSE", PathBuf::from(app_data).join("GSE Saves")),
            ("EMPRESS", PathBuf::from(app_data).join("EMPRESS")),
            ("CODEX", PathBuf::from(app_data).join("Steam").join("CODEX")),
            ("SKIDROW", PathBuf::from(local_app_data).join("SKIDROW")),
        ];
        for d in docs {
            roots.push(("CODEX", PathBuf::from(d).join("Steam").join("CODEX")));
            roots.push(("RUNE", PathBuf::from(d).join("Steam").join("RUNE")));
        }

        for (provider, root) in roots {
            if let Ok(entries) = fs::read_dir(&root) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    if !p.is_dir() {
                        continue;
                    }
                    let name = entry.file_name().to_string_lossy().to_string();
                    if let Ok(id) = name.parse::<u64>() {
                        if id > 0 {
                            let list = idx.by_steam_id.entry(id).or_default();
                            if !list.iter().any(|(_, existing)| existing == &p) {
                                list.push((provider.to_string(), p));
                            }
                        }
                    }
                }
            }
        }

        idx
    }
}

#[derive(Debug, Clone)]
pub struct PathEnv {
    pub app_data: String,
    pub local_app_data: String,
    pub documents_dirs: Vec<String>,
    pub public: String,
    pub program_data: String,
    pub user_profile: String,
    pub win_dir: String,
    pub os_user_name: String,
    pub steam_root: Option<String>,
    pub steam_libraries: Vec<String>,
    pub steam_user_ids: Vec<String>,
    pub install_index: InstallIndex,
    pub steamemu_index: SteamEmuIndex,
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
        let public = std::env::var("PUBLIC").unwrap_or_else(|_| "C:\\Users\\Public".to_string());
        let program_data =
            std::env::var("PROGRAMDATA").unwrap_or_else(|_| "C:\\ProgramData".to_string());
        let win_dir = std::env::var("WINDIR").unwrap_or_else(|_| "C:\\Windows".to_string());
        let os_user_name = std::env::var("USERNAME").unwrap_or_default();

        // Collect all possible Documents folders (including OneDrive-redirected Documentos/Documents)
        let mut docs_seen = HashSet::new();
        let mut documents_dirs = Vec::new();
        let mut add_doc = |candidate: String| {
            let trimmed = candidate.trim().to_string();
            if trimmed.is_empty() || !Path::new(&trimmed).exists() {
                return;
            }
            if docs_seen.insert(trimmed.to_lowercase()) {
                documents_dirs.push(trimmed);
            }
        };

        if let Some(d) = dirs::document_dir() {
            add_doc(d.to_string_lossy().to_string());
        }
        add_doc(format!("{user_profile}\\Documents"));
        add_doc(format!("{user_profile}\\Documentos"));
        for var in ["OneDrive", "OneDriveConsumer", "OneDriveCommercial"] {
            if let Ok(od) = std::env::var(var) {
                add_doc(format!("{od}\\Documents"));
                add_doc(format!("{od}\\Documentos"));
            }
        }
        if documents_dirs.is_empty() {
            documents_dirs.push(format!("{user_profile}\\Documents"));
        }

        let steam_root = discover_steam_root();
        let steam_libraries: Vec<String> = steam_root
            .as_deref()
            .map(|r| {
                discover_steam_libraries(r)
                    .into_iter()
                    .map(|p| p.to_string_lossy().to_string())
                    .collect()
            })
            .unwrap_or_default();
        let steam_user_ids = steam_root
            .as_deref()
            .map(discover_steam_user_ids)
            .unwrap_or_default();

        let install_index = InstallIndex::discover(&steam_libraries);
        let steamemu_index =
            SteamEmuIndex::discover(&app_data, &local_app_data, &public, &documents_dirs);

        Self {
            app_data,
            local_app_data,
            documents_dirs,
            public,
            program_data,
            user_profile,
            win_dir,
            os_user_name,
            steam_root,
            steam_libraries,
            steam_user_ids,
            install_index,
            steamemu_index,
        }
    }

    pub fn find_steamemu_paths(&self, steam_id: u64) -> Vec<(String, String)> {
        self.steamemu_index
            .by_steam_id
            .get(&steam_id)
            .map(|list| {
                list.iter()
                    .map(|(prov, p)| (prov.clone(), p.to_string_lossy().to_string()))
                    .collect()
            })
            .unwrap_or_default()
    }

    pub fn expand_template(
        &self,
        template: &str,
        steam_id: Option<u64>,
        install_dirs: &[String],
        game_name: &str,
    ) -> Vec<String> {
        let initial = template.trim().replace('/', "\\");

        // Reject unsupported cross-platform placeholders immediately
        for unsupported in ["<xdgData>", "<xdgConfig>", "<xdgState>", "<xdgCache>", "<home>/.local", "<home>/.config", "<home>/Library"] {
            if initial.contains(unsupported) {
                return Vec::new();
            }
        }

        // Start with single base string and fan out across multi-value tokens
        let mut variants = vec![initial];

        // 1. Expand <base> / <game> using real installed game directories
        if variants[0].contains("<base>") || variants[0].contains("<game>") {
            let bases = self.install_index.resolve(steam_id, install_dirs, game_name);
            if bases.is_empty() {
                return Vec::new();
            }
            let mut next = Vec::new();
            for v in variants {
                for b in &bases {
                    next.push(v.replace("<base>", b).replace("<game>", b));
                }
            }
            variants = next;
        }

        // 2. Expand <root> across ALL Steam libraries
        if variants.iter().any(|v| v.contains("<root>") || v.contains("%STEAM%")) {
            if self.steam_libraries.is_empty() {
                return Vec::new();
            }
            let mut next = Vec::new();
            for v in variants {
                if v.contains("<root>") || v.contains("%STEAM%") {
                    for lib in &self.steam_libraries {
                        next.push(v.replace("<root>", lib).replace("%STEAM%", lib));
                    }
                } else {
                    next.push(v);
                }
            }
            variants = next;
        }

        // 3. Expand <winDocuments> / %DOCUMENTS% across ALL Documents dirs (incl. OneDrive)
        if variants.iter().any(|v| v.contains("<winDocuments>") || v.contains("%DOCUMENTS%")) {
            let mut next = Vec::new();
            for v in variants {
                if v.contains("<winDocuments>") || v.contains("%DOCUMENTS%") {
                    for doc in &self.documents_dirs {
                        next.push(v.replace("<winDocuments>", doc).replace("%DOCUMENTS%", doc));
                    }
                } else {
                    next.push(v);
                }
            }
            variants = next;
        }

        // 4. Expand %STEAM_USERDATA%
        if variants.iter().any(|v| v.contains("%STEAM_USERDATA%")) {
            let mut next = Vec::new();
            for v in variants {
                if v.contains("%STEAM_USERDATA%") {
                    if let Some(root) = &self.steam_root {
                        for uid in &self.steam_user_ids {
                            next.push(v.replace("%STEAM_USERDATA%", &format!("{root}\\userdata\\{uid}")));
                        }
                    }
                } else {
                    next.push(v);
                }
            }
            variants = next;
        }

        let local_low = format!("{}\\AppData\\LocalLow", self.user_profile);
        let static_replacements = [
            ("<winAppData>", self.app_data.as_str()),
            ("<winLocalAppData>", self.local_app_data.as_str()),
            ("<winLocalAppDataLow>", local_low.as_str()),
            ("<winPublic>", self.public.as_str()),
            ("<winProgramData>", self.program_data.as_str()),
            ("<winUserProfile>", self.user_profile.as_str()),
            ("<home>", self.user_profile.as_str()),
            ("<winDir>", self.win_dir.as_str()),
            ("<osUserName>", self.os_user_name.as_str()),
            // Expand <storeUserId> to wildcard so SteamID64, Steam3, Rockstar, Epic, Ubisoft IDs all match
            ("<storeUserId>", "*"),
            ("%APPDATA%", self.app_data.as_str()),
            ("%LOCALAPPDATA%", self.local_app_data.as_str()),
            ("%USERPROFILE%", self.user_profile.as_str()),
            ("%PUBLIC%", self.public.as_str()),
            ("%PROGRAMDATA%", self.program_data.as_str()),
            ("%WINDIR%", self.win_dir.as_str()),
            ("%USERNAME%", self.os_user_name.as_str()),
        ];

        let mut final_paths = Vec::new();
        let mut seen = HashSet::new();
        for mut v in variants {
            for (token, val) in static_replacements {
                if v.contains(token) {
                    v = v.replace(token, val);
                }
            }
            if v.contains('<') && v.contains('>') {
                continue;
            }
            let normalized = normalize_windows_path(&v);
            if seen.insert(normalized.to_lowercase()) {
                final_paths.push(normalized);
            }
        }

        final_paths
    }
}

pub fn normalize_windows_path(raw: &str) -> String {
    let p = Path::new(raw);
    let mut out = PathBuf::new();
    for comp in p.components() {
        match comp {
            Component::ParentDir => {
                out.pop();
            }
            Component::CurDir => {}
            other => out.push(other.as_os_str()),
        }
    }
    out.to_string_lossy().to_string()
}

pub fn parse_acf_value(content: &str, key: &str) -> Option<String> {
    let needle = format!("\"{key}\"");
    for line in content.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix(&needle) {
            let val = rest.trim().trim_matches('"');
            if !val.is_empty() {
                return Some(val.to_string());
            }
        }
    }
    None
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
            documents_dirs: vec![
                "C:\\Users\\Demo\\Documents".to_string(),
                "C:\\Users\\Demo\\OneDrive\\Documentos".to_string(),
            ],
            public: "C:\\Users\\Public".to_string(),
            program_data: "C:\\ProgramData".to_string(),
            user_profile: "C:\\Users\\Demo".to_string(),
            win_dir: "C:\\Windows".to_string(),
            os_user_name: "Demo".to_string(),
            steam_root: Some("C:\\Steam".to_string()),
            steam_libraries: vec!["C:\\Steam".to_string(), "D:\\SteamLibrary".to_string()],
            steam_user_ids: vec!["12345".to_string()],
            install_index: InstallIndex::default(),
            steamemu_index: SteamEmuIndex::default(),
        };

        assert_eq!(
            env.expand_template("%APPDATA%\\EldenRing", None, &[], "Elden Ring"),
            vec!["C:\\Users\\Demo\\AppData\\Roaming\\EldenRing"]
        );
        assert_eq!(
            env.expand_template("<winDocuments>/My Games/Skyrim", None, &[], "Skyrim"),
            vec![
                "C:\\Users\\Demo\\Documents\\My Games\\Skyrim",
                "C:\\Users\\Demo\\OneDrive\\Documentos\\My Games\\Skyrim"
            ]
        );
        assert_eq!(
            env.expand_template("<root>/userdata/<storeUserId>/620", None, &[], "Portal 2"),
            vec![
                "C:\\Steam\\userdata\\*\\620",
                "D:\\SteamLibrary\\userdata\\*\\620"
            ]
        );
        assert_eq!(
            env.expand_template("<winAppData>/../LocalLow/Team Cherry/Hollow Knight", None, &[], "Hollow Knight"),
            vec!["C:\\Users\\Demo\\AppData\\LocalLow\\Team Cherry\\Hollow Knight"]
        );
        assert!(env.expand_template("<xdgData>/SomeGame", None, &[], "SomeGame").is_empty());
    }
}
