import type { AppLanguage, ViewId } from "../types";

export interface Translations {
  nav: Record<ViewId, string>;
  searchPlaceholder: string;
  quickCommand: string;
  scanPc: string;
  backupAll: string;
  welcomeTitle: string;
  welcomeSubtitle: string;
  detectedGames: string;
  activeSaveData: string;
  snapshotsStored: string;
  cloudLinks: string;
  syncManifest: string;
  importGsba: string;
  linkCloud: string;
  recentActivity: string;
  viewAllLogs: string;
  restoreTitle: string;
  restoreSubtitle: string;
  batchGsbaTitle: string;
  batchGsbaSubtitle: string;
  selectFiles: string;
  selectFolder: string;
  convertToSnapshots: string;
  inspectDiff: string;
  restoreSelected: string;
  settingsTitle: string;
  saveSettings: string;
  languageLabel: string;
  minimizeToTray: string;
  autoBackupOnExit: string;
  checkUpdates: string;
  manifestDb: string;
}

const PT_BR: Translations = {
  nav: {
    dashboard: "Painel",
    backup: "Backup de Saves",
    restore: "Restaurar & Importar",
    synclink: "Nuvem & Links",
    mover: "Mover Jogos",
    scheduled: "Agendamentos",
    rules: "Regras Customizadas",
    settings: "Configurações & Logs",
  },
  searchPlaceholder: "Buscar jogos, ações ou abas...",
  quickCommand: "Comando rápido",
  scanPc: "Escanear PC",
  backupAll: "Backup Geral",
  welcomeTitle: "Bem-vindo ao GameSaveCraft",
  welcomeSubtitle: "Junctions NTFS sem UAC, snapshots SHA-256, capas Steam e +22.000 regras open-source.",
  detectedGames: "Jogos Detectados",
  activeSaveData: "Saves Ativos",
  snapshotsStored: "Snapshots Salvos",
  cloudLinks: "Links na Nuvem",
  syncManifest: "Sincronizar Manifest (+22k)",
  importGsba: "Importar .gsba em Lote",
  linkCloud: "Linkar Saves na Nuvem",
  recentActivity: "Atividade Recente",
  viewAllLogs: "Ver todos os logs →",
  restoreTitle: "Restaurar & Importar .gsba",
  restoreSubtitle: "Verifique SHA-256, faça diff seletivo por arquivo ou importe lotes legados .gsba.",
  batchGsbaTitle: "Importar GameSave Manager (.gsba / .7z) em Lote",
  batchGsbaSubtitle: "Multi-engine nativo (ZIP + sevenz-rust + Windows bsdtar + 7z CLI fallback).",
  selectFiles: "Selecionar Arquivo(s)",
  selectFolder: "Importar Pasta",
  convertToSnapshots: "Converter para snapshots do GameSaveCraft",
  inspectDiff: "Diff / Seletivo",
  restoreSelected: "Restaurar Selecionados",
  settingsTitle: "Configurações & Logs",
  saveSettings: "Salvar Configurações",
  languageLabel: "Idioma da Interface",
  minimizeToTray: "Minimizar para a bandeja do Windows ao fechar",
  autoBackupOnExit: "Backup automático ao fechar o jogo (Process Watcher)",
  checkUpdates: "Verificar Atualizações",
  manifestDb: "Base de Jogos",
};

const EN: Translations = {
  nav: {
    dashboard: "Dashboard",
    backup: "Backup Saves",
    restore: "Restore & Import",
    synclink: "Cloud Sync & Link",
    mover: "Game Mover",
    scheduled: "Scheduled",
    rules: "Custom Rules",
    settings: "Settings & Logs",
  },
  searchPlaceholder: "Search games, actions or tabs...",
  quickCommand: "Quick command",
  scanPc: "Scan PC",
  backupAll: "Backup All",
  welcomeTitle: "Welcome to GameSaveCraft",
  welcomeSubtitle: "UAC-free NTFS junctions, SHA-256 snapshots, Steam covers and +22,000 open-source rules.",
  detectedGames: "Detected Games",
  activeSaveData: "Active Save Data",
  snapshotsStored: "Snapshots Stored",
  cloudLinks: "Cloud Links",
  syncManifest: "Sync Manifest (+22k)",
  importGsba: "Batch Import .gsba",
  linkCloud: "Link Saves to Cloud",
  recentActivity: "Recent Activity",
  viewAllLogs: "View all logs →",
  restoreTitle: "Restore & Legacy Import",
  restoreSubtitle: "Verify SHA-256, selective file diff restore, or batch import legacy .gsba archives.",
  batchGsbaTitle: "Batch Import GameSave Manager (.gsba / .7z)",
  batchGsbaSubtitle: "Multi-engine extractor (ZIP + sevenz-rust + Windows bsdtar + 7z CLI fallback).",
  selectFiles: "Select File(s)",
  selectFolder: "Import Folder",
  convertToSnapshots: "Convert into GameSaveCraft snapshots",
  inspectDiff: "Diff / Selective",
  restoreSelected: "Restore Selected",
  settingsTitle: "Settings & Task Logs",
  saveSettings: "Save Settings",
  languageLabel: "Interface Language",
  minimizeToTray: "Minimize to system tray on close",
  autoBackupOnExit: "Auto-backup when game exits (Process Watcher)",
  checkUpdates: "Check for Updates",
  manifestDb: "Manifest DB",
};

const ES: Translations = {
  nav: {
    dashboard: "Panel",
    backup: "Respaldar Saves",
    restore: "Restaurar e Importar",
    synclink: "Nube y Enlaces",
    mover: "Mover Juegos",
    scheduled: "Programados",
    rules: "Reglas Propias",
    settings: "Ajustes y Logs",
  },
  searchPlaceholder: "Buscar juegos, acciones o pestañas...",
  quickCommand: "Comando rápido",
  scanPc: "Escanear PC",
  backupAll: "Respaldar Todo",
  welcomeTitle: "Bienvenido a GameSaveCraft",
  welcomeSubtitle: "Junctions NTFS sin UAC, snapshots SHA-256 y +22.000 reglas open-source.",
  detectedGames: "Juegos Detectados",
  activeSaveData: "Saves Activos",
  snapshotsStored: "Snapshots Guardados",
  cloudLinks: "Enlaces en la Nube",
  syncManifest: "Sincronizar Manifest (+22k)",
  importGsba: "Importar .gsba en Lote",
  linkCloud: "Enlazar Saves en Nube",
  recentActivity: "Actividad Reciente",
  viewAllLogs: "Ver todos los logs →",
  restoreTitle: "Restaurar e Importar .gsba",
  restoreSubtitle: "Verifica SHA-256, diff selectivo o importa lotes heredados .gsba.",
  batchGsbaTitle: "Importar GameSave Manager (.gsba / .7z) en Lote",
  batchGsbaSubtitle: "Multi-motor (ZIP + sevenz-rust + Windows bsdtar + 7z CLI).",
  selectFiles: "Seleccionar Archivo(s)",
  selectFolder: "Importar Carpeta",
  convertToSnapshots: "Convertir a snapshots de GameSaveCraft",
  inspectDiff: "Diff / Selectivo",
  restoreSelected: "Restaurar Seleccionados",
  settingsTitle: "Ajustes y Logs",
  saveSettings: "Guardar Ajustes",
  languageLabel: "Idioma de la Interfaz",
  minimizeToTray: "Minimizar a la bandeja al cerrar",
  autoBackupOnExit: "Respaldo automático al cerrar el juego",
  checkUpdates: "Buscar Actualizaciones",
  manifestDb: "Base de Juegos",
};

export function getTranslations(lang?: AppLanguage): Translations {
  if (lang === "en") return EN;
  if (lang === "es") return ES;
  return PT_BR;
}
