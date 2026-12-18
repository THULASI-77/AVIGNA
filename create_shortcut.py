"""Create a Windows Desktop shortcut for AVIGNA.exe."""

import os
from pathlib import Path
import win32com.client

BASE_DIR = Path(__file__).resolve().parent
DIST_EXE = BASE_DIR / "dist" / "AVIGNA.exe"
APP_EXE = BASE_DIR / "app" / "AVIGNA.exe"
if DIST_EXE.is_file() and APP_EXE.is_file():
    EXE_PATH = DIST_EXE if DIST_EXE.stat().st_mtime >= APP_EXE.stat().st_mtime else APP_EXE
else:
    EXE_PATH = DIST_EXE if DIST_EXE.is_file() else APP_EXE
ICON_PATH = BASE_DIR / "avigna.ico"

shell = win32com.client.Dispatch("WScript.Shell")
desktop = Path(shell.SpecialFolders("Desktop"))
shortcut_path = desktop / "AVIGNA.lnk"

sc = shell.CreateShortcut(str(shortcut_path))
sc.TargetPath = str(EXE_PATH)
sc.WorkingDirectory = str(EXE_PATH.parent)
sc.IconLocation = f"{ICON_PATH},0"
sc.Description = "AVIGNA — Intelligence Beyond Imagination"
sc.Save()

print(f"Shortcut created at: {shortcut_path}")
