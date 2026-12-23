#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif
#ifndef StageDir
  #define StageDir "stage\Lookout"
#endif
#ifndef OutputDir
  #define OutputDir "..\dist-release"
#endif
#ifndef IconPath
  #define IconPath "..\outputs\HomeReturn\lookout.ico"
#endif

[Setup]
AppId={{9A6E7B42-4D3E-4F2B-8E91-7C3A5E2B1040}}
AppName=Lookout
AppVersion={#AppVersion}
AppVerName=Lookout {#AppVersion}
AppPublisher=Lookout
AppSupportURL=https://lookout-tv.pages.dev/
AppUpdatesURL=https://lookout-tv.pages.dev/
DefaultDirName={autopf}\Lookout
DefaultGroupName=Lookout
DisableProgramGroupPage=yes
DisableDirPage=auto
OutputDir={#OutputDir}
OutputBaseFilename=Lookout-Setup-{#AppVersion}
SetupIconFile={#IconPath}
UninstallDisplayIcon={app}\Lookout.exe
UninstallDisplayName=Lookout
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=admin
PrivilegesRequiredOverridesAllowed=commandline
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
MinVersion=10.0

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop shortcut"; GroupDescription: "Additional shortcuts:"

[Files]
Source: "{#StageDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\Lookout\Lookout"; Filename: "{app}\Lookout.exe"; IconFilename: "{app}\Lookout.exe"; Comment: "Open Lookout TV controller"
Name: "{autoprograms}\Lookout\Try Lookout (Guest Mode)"; Filename: "{app}\Lookout.exe"; Parameters: "--try"; IconFilename: "{app}\Lookout.exe"; Comment: "Explore Lookout without pairing or saving changes"
Name: "{autoprograms}\Lookout\Uninstall Lookout"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Lookout"; Filename: "{app}\Lookout.exe"; IconFilename: "{app}\Lookout.exe"; Tasks: desktopicon; Comment: "Open Lookout TV controller"

[Run]
; Configure Private-network-only Windows Firewall rule when installed with admin privileges.
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""Lookout TV Controller"""; Flags: runhidden; Check: IsAdminInstallMode
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""Lookout TV Controller"" dir=in action=allow program=""{app}\runtime\node.exe"" profile=private enable=yes description=""Allow local TV and phone remote connections to Lookout on private networks"""; Flags: runhidden; Check: IsAdminInstallMode
; Launch Lookout right into one-click TV setup after interactive install, or automatically after an in-app silent update.
Filename: "{app}\Lookout.exe"; Description: "Launch Lookout"; Flags: nowait postinstall skipifsilent runasoriginaluser
Filename: "{app}\Lookout.exe"; Flags: nowait postinstall runasoriginaluser; Check: ShouldRelaunchSilent

[UninstallRun]
Filename: "{app}\Lookout.exe"; Parameters: "--stop --only-own"; Flags: runhidden; RunOnceId: "StopLookoutController"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""Lookout TV Controller"""; Flags: runhidden; Check: IsAdminInstallMode; RunOnceId: "RemoveLookoutFirewall"

[Code]
procedure StopRunningLookout();
var
  ExePath: String;
  ResultCode: Integer;
  Http: Variant;
begin
  { If upgrading an existing installed Lookout, use its native --stop command first. }
  ExePath := ExpandConstant('{app}\Lookout.exe');
  if FileExists(ExePath) then
  begin
    Exec(ExePath, '--stop', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
    Exit;
  end;

  { Otherwise ask any running Lookout controller on localhost:50690 to exit cleanly. }
  try
    Http := CreateOleObject('WinHttp.WinHttpRequest.5.1');
    Http.SetTimeouts(1500, 1500, 1500, 1500);
    Http.Open('POST', 'http://127.0.0.1:50690/quit', False);
    Http.SetRequestHeader('Content-Type', 'application/json');
    Http.SetRequestHeader('Origin', 'http://127.0.0.1:50690');
    Http.Send('{}');
    Sleep(500);
  except
    { Controller not running; continue silently. }
  end;
end;

function ShouldRelaunchSilent(): Boolean;
begin
  Result := WizardSilent and (ExpandConstant('{param:relaunch|0}') = '1');
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  if ExpandConstant('{param:skipstop|0}') <> '1' then
  begin
    StopRunningLookout();
  end;
  Result := '';
end;

procedure RemoveLookoutStartupShortcut();
var
  StartupLink: String;
  Shell, Link: Variant;
  TargetPath, Desc, AppDir: String;
begin
  StartupLink := ExpandConstant('{userstartup}\Lookout TV controller.lnk');
  if not FileExists(StartupLink) then Exit;
  try
    Shell := CreateOleObject('WScript.Shell');
    Link := Shell.CreateShortcut(StartupLink);
    TargetPath := Lowercase(String(Link.TargetPath));
    Desc := Lowercase(String(Link.Description));
    AppDir := Lowercase(ExpandConstant('{app}'));
    if (Pos(AppDir, TargetPath) = 1) or (Pos(AppDir, Desc) > 0) then
    begin
      DeleteFile(StartupLink);
    end;
  except
    { Leave shortcut untouched if it cannot be inspected. }
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  DataDir: String;
begin
  if CurUninstallStep = usUninstall then
  begin
    RemoveLookoutStartupShortcut();
  end
  else if CurUninstallStep = usPostUninstall then
  begin
    DataDir := ExpandConstant('{localappdata}\SmartCastHomeReturn');
    if DirExists(DataDir) and (not UninstallSilent) then
    begin
      if MsgBox(
        'Do you want to remove your saved TV pairing, custom wallpapers, and watch history?' + #13#10 + #13#10 +
        'Choose No to keep your settings for a future reinstall.',
        mbConfirmation,
        MB_YESNO or MB_DEFBUTTON2
      ) = IDYES then
      begin
        DelTree(DataDir, True, True, True);
      end;
    end;
  end;
end;
