; The Windows installer for Studio. scripts/build-windows.mjs prepares the
; files and passes Version, Numeric, Stage and Output.
; It installs for one user and never asks for administrator rights.

[Setup]
AppId={{6F0E4C1B-9B7A-4D55-8E0C-2A7D3F1C5A90}
AppName=AzWeave
AppVersion={#Version}
AppVerName=AzWeave {#Version}
AppPublisher=AzWeave contributors
AppPublisherURL=https://azweave.com
AppSupportURL=https://github.com/ffa2-personal/AzWeave/blob/main/docs/INSTALL.md
VersionInfoVersion={#Numeric}
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\AzWeave
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
; The icon terms, shown before anything is installed.
InfoBeforeFile={#Stage}\THIRD_PARTY_NOTICES.md
LicenseFile={#Stage}\LICENSE
SetupIconFile={#Stage}\azweave.ico
UninstallDisplayIcon={app}\azweave.ico
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
OutputDir={#Output}
OutputBaseFilename=AzWeave-Setup-{#Version}

[Tasks]
Name: "desktopicon"; Description: "Add a desktop shortcut"; Flags: unchecked

[InstallDelete]
; An upgrade must not keep files that the new version dropped, and Studio is
; built again around this version's icon list.
Type: filesandordirs; Name: "{app}\bin"
Type: filesandordirs; Name: "{app}\docs"
Type: filesandordirs; Name: "{app}\examples"
Type: filesandordirs; Name: "{app}\generated"
Type: filesandordirs; Name: "{app}\knowledge"
Type: filesandordirs; Name: "{app}\licenses"
Type: filesandordirs; Name: "{app}\node_modules"
Type: filesandordirs; Name: "{app}\plugin"
Type: filesandordirs; Name: "{app}\public"
Type: filesandordirs; Name: "{app}\schemas"
Type: filesandordirs; Name: "{app}\scripts"
Type: filesandordirs; Name: "{app}\src"

[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{autoprograms}\AzWeave"; Filename: "{app}\node.exe"; Parameters: """{app}\start.mjs"" --open"; WorkingDir: "{app}"; IconFilename: "{app}\azweave.ico"; Comment: "Start AzWeave Studio"
Name: "{autodesktop}\AzWeave"; Filename: "{app}\node.exe"; Parameters: """{app}\start.mjs"" --open"; WorkingDir: "{app}"; IconFilename: "{app}\azweave.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\node.exe"; Parameters: """{app}\start.mjs"" --open"; WorkingDir: "{app}"; Description: "Start AzWeave"; Flags: postinstall nowait skipifsilent

[UninstallDelete]
; Icons and Studio files prepared after installation. Designs live elsewhere.
Type: filesandordirs; Name: "{app}"
