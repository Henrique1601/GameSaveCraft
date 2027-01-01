use std::collections::HashMap;
use std::fs;

use chrono::Utc;
use serde::Deserialize;

use crate::models::{DirectoryRule, GameRule, ManifestStatus, RegistryRule};
use crate::storage;

#[derive(Debug, Deserialize)]
struct LudusaviGame {
    #[serde(default)]
    files: HashMap<String, LudusaviFileEntry>,
    #[serde(default)]
    registry: HashMap<String, LudusaviRegistryEntry>,
    #[serde(default)]
    steam: Option<LudusaviSteam>,
    #[serde(default)]
    gog: Option<LudusaviGog>,
    #[serde(rename = "installDir", default)]
    install_dir: HashMap<String, serde_yaml::Value>,
}

#[derive(Debug, Deserialize)]
struct LudusaviFileEntry {
    #[serde(default)]
    tags: Vec<String>,
    #[serde(default)]
    when: Vec<LudusaviWhen>,
}

#[derive(Debug, Deserialize)]
struct LudusaviRegistryEntry {
    #[serde(default)]
    tags: Vec<String>,
    #[serde(default)]
    when: Vec<LudusaviWhen>,
}

#[derive(Debug, Deserialize)]
struct LudusaviWhen {
    os: Option<String>,
}

#[derive(Debug, Deserialize)]
struct LudusaviSteam {
    id: Option<u64>,
}

#[derive(Debug, Deserialize)]
struct LudusaviGog {
    id: Option<u64>,
}

fn dir(path: &str) -> DirectoryRule {
    DirectoryRule {
        path_template: path.to_string(),
        include_globs: Vec::new(),
        exclude_globs: Vec::new(),
        recursive: true,
    }
}

fn game(
    name: &str,
    steam_id: Option<u64>,
    store: &str,
    dirs: Vec<&str>,
    backup_warning: Option<&str>,
) -> GameRule {
    GameRule {
        id: slugify_id(name),
        name: name.to_string(),
        is_official: true,
        steam_id,
        gog_id: None,
        store_tags: vec![store.to_string()],
        directories: dirs.into_iter().map(dir).collect(),
        registry_keys: Vec::new(),
        backup_warning: backup_warning.map(|s| s.to_string()),
        restore_warning: None,
        install_dir: None,
        install_dirs: vec![name.to_string()],
    }
}

pub fn slugify_id(name: &str) -> String {
    let mut out = String::new();
    let mut prev_dash = false;
    for c in name.to_lowercase().chars() {
        if c.is_ascii_alphanumeric() {
            out.push(c);
            prev_dash = false;
        } else if !prev_dash && !out.is_empty() {
            out.push('-');
            prev_dash = true;
        }
    }
    out.trim_matches('-').to_string()
}

pub fn emulator_catalog() -> Vec<GameRule> {
    vec![
        game("RetroArch (Saves & States)", None, "Emulator", vec!["%APPDATA%\\RetroArch\\saves", "%APPDATA%\\RetroArch\\states", "C:\\RetroArch-Win64\\saves"], None),
        game("PCSX2 (PS2 Memory Cards)", None, "Emulator", vec!["%DOCUMENTS%\\PCSX2\\memcards", "%DOCUMENTS%\\PCSX2\\sstates"], None),
        game("RPCS3 (PS3 Saves)", None, "Emulator", vec!["%APPDATA%\\rpcs3\\dev_hdd0\\home\\*\\savedata"], None),
        game("Dolphin (GameCube & Wii)", None, "Emulator", vec!["%DOCUMENTS%\\Dolphin Emulator\\GC", "%DOCUMENTS%\\Dolphin Emulator\\Wii\\title", "%APPDATA%\\Dolphin Emulator\\GC"], None),
        game("Cemu (Wii U Saves)", None, "Emulator", vec!["%APPDATA%\\Cemu\\mlc01\\usr\\save"], None),
        game("PPSSPP (PSP Saves)", None, "Emulator", vec!["%DOCUMENTS%\\PPSSPP\\PSP\\SAVEDATA", "%DOCUMENTS%\\PPSSPP\\PSP\\PPSSPP_STATE"], None),
        game("Ryujinx (Switch Saves)", None, "Emulator", vec!["%APPDATA%\\Ryujinx\\bis\\user\\save"], None),
        game("Yuzu / Eden (Switch Saves)", None, "Emulator", vec!["%APPDATA%\\yuzu\\nand\\user\\save", "%APPDATA%\\eden\\nand\\user\\save"], None),
        game("Citra / Azahar (3DS Saves)", None, "Emulator", vec!["%APPDATA%\\Citra\\sdmc", "%APPDATA%\\Azahar\\sdmc"], None),
        game("DuckStation (PS1 Memory Cards)", None, "Emulator", vec!["%DOCUMENTS%\\DuckStation\\memcards", "%DOCUMENTS%\\DuckStation\\savestates"], None),
    ]
}

pub fn starter_catalog() -> Vec<GameRule> {
    vec![
        game("Elden Ring", Some(1245620), "Steam", vec!["%APPDATA%\\EldenRing"], None),
        game("Cyberpunk 2077", Some(1091500), "Steam", vec!["%USERPROFILE%\\Saved Games\\CD Projekt Red\\Cyberpunk 2077"], None),
        game("The Elder Scrolls V: Skyrim Special Edition", Some(489830), "Steam", vec!["%DOCUMENTS%\\My Games\\Skyrim Special Edition\\Saves"], None),
        game("The Witcher 3: Wild Hunt", Some(292030), "Steam", vec!["%DOCUMENTS%\\The Witcher 3\\gamesaves"], None),
        game("Grand Theft Auto V", Some(271590), "Steam", vec!["%DOCUMENTS%\\Rockstar Games\\GTA V\\Profiles"], Some("Close Rockstar Launcher before restoring.")),
        game("Red Dead Redemption 2", Some(1174180), "Steam", vec!["%DOCUMENTS%\\Rockstar Games\\Red Dead Redemption 2\\Profiles"], None),
        game("Baldur's Gate 3", Some(1086940), "Steam", vec!["%LOCALAPPDATA%\\Larian Studios\\Baldur's Gate 3\\PlayerProfiles\\Public\\Savegames"], None),
        game("Minecraft Java Edition", None, "Custom", vec!["%APPDATA%\\.minecraft\\saves"], None),
        game("Terraria", Some(105600), "Steam", vec!["%DOCUMENTS%\\My Games\\Terraria"], None),
        game("Stardew Valley", Some(413150), "Steam", vec!["%APPDATA%\\StardewValley\\Saves"], None),
        game("Hollow Knight", Some(367520), "Steam", vec!["%USERPROFILE%\\AppData\\LocalLow\\Team Cherry\\Hollow Knight"], None),
        game("Hades", Some(1145360), "Steam", vec!["%DOCUMENTS%\\Saved Games\\Hades"], None),
        game("Hades II", Some(1145350), "Steam", vec!["%USERPROFILE%\\Saved Games\\Hades II"], None),
        game("Palworld", Some(1623730), "Steam", vec!["%LOCALAPPDATA%\\Pal\\Saved\\SaveGames"], None),
        game("Hogwarts Legacy", Some(990080), "Steam", vec!["%LOCALAPPDATA%\\Hogwarts Legacy\\Saved\\SaveGames"], None),
        game("Counter-Strike 2", Some(730), "Steam", vec!["%STEAM_USERDATA%\\730\\local\\cfg"], None),
        game("Factorio", Some(427520), "Steam", vec!["%APPDATA%\\Factorio\\saves"], None),
        game("Valheim", Some(892970), "Steam", vec!["%USERPROFILE%\\AppData\\LocalLow\\IronGate\\Valheim"], None),
        game("Subnautica", Some(264710), "Steam", vec!["%USERPROFILE%\\AppData\\LocalLow\\Unknown Worlds\\Subnautica\\Subnautica\\SavedGames"], None),
        game("No Man's Sky", Some(275850), "Steam", vec!["%APPDATA%\\HelloGames\\NMS"], None),
        game("Dark Souls III", Some(374320), "Steam", vec!["%APPDATA%\\DarkSoulsIII"], None),
        game("Sekiro: Shadows Die Twice", Some(814380), "Steam", vec!["%APPDATA%\\Sekiro"], None),
        game("Resident Evil 4", Some(2050650), "Steam", vec!["%STEAM_USERDATA%\\2050650\\remote"], None),
        game("Control", Some(870780), "Steam", vec!["%LOCALAPPDATA%\\Remedy\\Control"], None),
        game("Alan Wake 2", None, "Epic", vec!["%LOCALAPPDATA%\\Remedy\\AlanWake2"], None),
        game("Forza Horizon 5", Some(1551360), "Steam", vec!["%LOCALAPPDATA%\\ForzaHorizon5"], None),
        game("Fallout 4", Some(377160), "Steam", vec!["%DOCUMENTS%\\My Games\\Fallout4\\Saves"], None),
        game("DOOM Eternal", Some(782330), "Steam", vec!["%USERPROFILE%\\Saved Games\\id Software\\DOOMEternal"], None),
        game("Borderlands 3", Some(397540), "Steam", vec!["%DOCUMENTS%\\My Games\\Borderlands 3\\Saved\\SaveGames"], None),
        game("Dishonored 2", Some(403640), "Steam", vec!["%USERPROFILE%\\Saved Games\\Arkane Studios\\Dishonored2"], None),
        game("Portal 2", Some(620), "Steam", vec!["%STEAM_USERDATA%\\620\\remote"], None),
        game("Half-Life 2", Some(220), "Steam", vec!["%STEAM_USERDATA%\\220\\remote"], None),
        game("RimWorld", Some(294100), "Steam", vec!["%USERPROFILE%\\AppData\\LocalLow\\Ludeon Studios\\RimWorld by Ludeon Studios\\Saves"], None),
        game("Oxygen Not Included", Some(457140), "Steam", vec!["%DOCUMENTS%\\Klei\\OxygenNotIncluded\\save_files"], None),
        game("Dead Cells", Some(588650), "Steam", vec!["%STEAM_USERDATA%\\588650\\remote"], None),
        game("Slay the Spire", Some(646570), "Steam", vec!["%STEAM%\\steamapps\\common\\SlayTheSpire\\preferences"], None),
        game("Vampire Survivors", Some(1794680), "Steam", vec!["%APPDATA%\\Vampire_Survivors\\saves"], None),
        game("Lethal Company", Some(1966720), "Steam", vec!["%USERPROFILE%\\AppData\\LocalLow\\ZeekerssRBLX\\Lethal Company"], None),
        game("Helldivers 2", Some(553850), "Steam", vec!["%APPDATA%\\Arrowhead\\Helldivers2"], None),
        game("Starfield", Some(1716740), "Steam", vec!["%DOCUMENTS%\\My Games\\Starfield\\Saves"], None),
        game("Monster Hunter: World", Some(582010), "Steam", vec!["%STEAM_USERDATA%\\582010\\remote"], None),
        game("Persona 5 Royal", Some(1687950), "Steam", vec!["%APPDATA%\\SEGA\\P5R\\Steam"], None),
    ]
}

fn split_registry_key(raw: &str) -> Option<(String, String)> {
    let normalized = raw.replace('/', "\\");
    let (hive, rest) = normalized.split_once('\\')?;
    let canonical_hive = match hive.to_uppercase().as_str() {
        "HKEY_CURRENT_USER" | "HKCU" => "HKCU",
        "HKEY_LOCAL_MACHINE" | "HKLM" => "HKLM",
        "HKEY_USERS" | "HKU" => "HKU",
        _ => return None,
    };
    Some((canonical_hive.to_string(), rest.to_string()))
}

fn matches_windows(when: &[LudusaviWhen]) -> bool {
    if when.is_empty() {
        return true;
    }
    when.iter().any(|w| {
        w.os.as_deref()
            .map(|os| os.eq_ignore_ascii_case("windows"))
            .unwrap_or(true)
    })
}

pub fn parse_ludusavi_yaml(yaml_content: &str) -> Result<Vec<GameRule>, String> {
    let parsed: HashMap<String, LudusaviGame> = serde_yaml::from_str(yaml_content)
        .map_err(|e| format!("Failed to parse Ludusavi manifest YAML: {e}"))?;

    let mut rules = Vec::with_capacity(parsed.len());
    for (name, entry) in parsed {
        let mut directories = Vec::new();
        for (path, meta) in entry.files {
            if !matches_windows(&meta.when) {
                continue;
            }
            if meta.tags.iter().any(|t| t == "save" || t == "config") || meta.tags.is_empty() {
                directories.push(DirectoryRule {
                    path_template: path,
                    include_globs: Vec::new(),
                    exclude_globs: Vec::new(),
                    recursive: true,
                });
            }
        }

        let mut registry_keys = Vec::new();
        for (reg_path, meta) in entry.registry {
            if !matches_windows(&meta.when) {
                continue;
            }
            if meta.tags.iter().any(|t| t == "save" || t == "config") || meta.tags.is_empty() {
                if let Some((hive, key_path)) = split_registry_key(&reg_path) {
                    registry_keys.push(RegistryRule {
                        hive,
                        key_path,
                        values: Vec::new(),
                    });
                }
            }
        }

        if directories.is_empty() && registry_keys.is_empty() {
            continue;
        }

        let steam_id = entry.steam.and_then(|s| s.id);
        let gog_id = entry.gog.and_then(|g| g.id);
        let mut store_tags = Vec::new();
        if steam_id.is_some() {
            store_tags.push("Steam".to_string());
        }
        if gog_id.is_some() {
            store_tags.push("GOG".to_string());
        }
        if store_tags.is_empty() {
            store_tags.push("PC".to_string());
        }

        let mut install_dirs: Vec<String> = entry.install_dir.keys().cloned().collect();
        if !install_dirs.iter().any(|d| d.eq_ignore_ascii_case(&name)) {
            install_dirs.push(name.clone());
        }
        let install_dir = install_dirs.first().cloned();

        rules.push(GameRule {
            id: slugify_id(&name),
            name,
            is_official: true,
            steam_id,
            gog_id,
            store_tags,
            directories,
            registry_keys,
            backup_warning: None,
            restore_warning: None,
            install_dir,
            install_dirs,
        });
    }

    rules.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(rules)
}

pub fn load_combined_rules() -> (Vec<GameRule>, ManifestStatus) {
    let cache_path = storage::manifest_cache_path();
    let (mut official, source, last_updated) = if cache_path.exists() {
        let modified = fs::metadata(&cache_path)
            .ok()
            .and_then(|m| m.modified().ok())
            .map(|t| chrono::DateTime::<Utc>::from(t).to_rfc3339());
        match fs::read_to_string(&cache_path)
            .ok()
            .and_then(|raw| parse_ludusavi_yaml(&raw).ok())
        {
            Some(list) if !list.is_empty() => (list, "Ludusavi Open Manifest".to_string(), modified),
            _ => (
                starter_catalog(),
                "Built-in Starter Catalog".to_string(),
                None,
            ),
        }
    } else {
        (
            starter_catalog(),
            "Built-in Starter Catalog".to_string(),
            None,
        )
    };

    // Always include native Emulator detection catalog
    let mut existing_ids: std::collections::HashSet<String> =
        official.iter().map(|r| r.id.clone()).collect();
    for emu in emulator_catalog() {
        if existing_ids.insert(emu.id.clone()) {
            official.push(emu);
        }
    }

    // Merge user custom rules (custom overrides official by matching lowercase name)
    let custom = storage::load_custom_rules();
    if !custom.is_empty() {
        let mut by_name: HashMap<String, usize> = official
            .iter()
            .enumerate()
            .map(|(i, r)| (r.name.to_lowercase(), i))
            .collect();

        for mut c in custom {
            c.is_official = false;
            if c.id.is_empty() {
                c.id = slugify_id(&c.name);
            }
            if let Some(&idx) = by_name.get(&c.name.to_lowercase()) {
                official[idx] = c;
            } else {
                by_name.insert(c.name.to_lowercase(), official.len());
                official.push(c);
            }
        }
    }

    let status = ManifestStatus {
        total_games: official.len(),
        source,
        last_updated,
        cache_path: cache_path.to_string_lossy().to_string(),
    };
    (official, status)
}

pub async fn sync_remote_manifest(url: &str) -> Result<ManifestStatus, String> {
    let client = reqwest::Client::builder()
        .user_agent("GameSaveCraft/2.0 (Open-Source)")
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {e}"))?;

    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Failed to download manifest: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Manifest server returned HTTP {}", resp.status()));
    }

    let body = resp
        .text()
        .await
        .map_err(|e| format!("Failed to read manifest response: {e}"))?;

    let parsed = parse_ludusavi_yaml(&body)?;
    if parsed.is_empty() {
        return Err("Downloaded manifest contained no valid Windows game entries".to_string());
    }

    let cache_path = storage::manifest_cache_path();
    fs::write(&cache_path, body)
        .map_err(|e| format!("Failed to cache manifest locally: {e}"))?;

    let status = ManifestStatus {
        total_games: parsed.len(),
        source: "Ludusavi Open Manifest".to_string(),
        last_updated: Some(Utc::now().to_rfc3339()),
        cache_path: cache_path.to_string_lossy().to_string(),
    };

    storage::append_log(
        "manifest",
        "success",
        "Manifest updated",
        &format!("Synced {} games from Ludusavi manifest.", status.total_games),
    );

    Ok(status)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_minimal_ludusavi_yaml() {
        let sample = r#"
"Test Game":
  files:
    "<winAppData>/TestGame/Saves":
      tags:
        - save
      when:
        - os: windows
    "<xdgData>/TestGame":
      tags:
        - save
      when:
        - os: linux
  registry:
    "HKEY_CURRENT_USER/Software/TestGame":
      tags:
        - config
      when:
        - os: windows
  steam:
    id: 123456
  installDir:
    TestGameDir: {}
"#;
        let rules = parse_ludusavi_yaml(sample).expect("YAML should parse");
        assert_eq!(rules.len(), 1);
        assert_eq!(rules[0].name, "Test Game");
        assert_eq!(rules[0].steam_id, Some(123456));
        assert_eq!(rules[0].directories.len(), 1);
        assert_eq!(rules[0].directories[0].path_template, "<winAppData>/TestGame/Saves");
        assert_eq!(rules[0].registry_keys.len(), 1);
        assert_eq!(rules[0].registry_keys[0].hive, "HKCU");
        assert!(rules[0].install_dirs.contains(&"TestGameDir".to_string()));
    }
}
