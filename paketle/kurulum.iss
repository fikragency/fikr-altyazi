; Fikr Altyazı — Windows kurulum programı (Inno Setup 6)
; Derleme: node paketle/paketle.js (hazırlık klasörünü üretir, sonra bunu derler)
;
; Kullanıcı başına kurulur: yönetici izni istemez.
;   motor  → %LOCALAPPDATA%\Programs\FikrAltyazi\motor   (gömülü Python + betikler)
;   panel  → %APPDATA%\Adobe\CEP\extensions\com.fikr.altyazi  (imzalı; geliştirici modu gerekmez)
; Modeller ve NVIDIA kütüphaneleri ilk açılışta motor\modeller ve motor\gpu altına iner;
; güncelleme bunlara dokunmaz, kaldırma hepsini siler.

#ifndef Surum
  #define Surum "0.0.0"
#endif

[Setup]
AppId={{6E4C1F2A-8B3D-4F5E-9A7C-2D1B0E9F4A63}
AppName=Fikr Altyazı
AppVersion={#Surum}
AppVerName=Fikr Altyazı {#Surum}
AppPublisher=Fikr Agency
AppPublisherURL=https://fikragency.com
DefaultDirName={localappdata}\Programs\FikrAltyazi
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\dist
OutputBaseFilename=FikrAltyazi-Kurulum-{#Surum}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName=Fikr Altyazı (After Effects)
UninstallDisplayIcon={app}\motor\python\python.exe
CloseApplications=no
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Languages]
Name: "tr"; MessagesFile: "compiler:Languages\Turkish.isl"

[Messages]
tr.FinishedLabel=Fikr Altyazı kuruldu.%n%nAfter Effects açıksa kapatıp yeniden aç, sonra:%nWindow › Extensions › Fikr Altyazı%n%nİlk açılışta panel yapay zekâ modelini indirmeyi önerecek (bir kez).

[InstallDelete]
; İmza dosya kümesine bağlı: eski sürümden kalan tek bir dosya bile imzayı bozar.
Type: filesandordirs; Name: "{userappdata}\Adobe\CEP\extensions\com.fikr.altyazi"
; Python ve betikler her sürümde baştan; modeller\ ve gpu\ korunur.
Type: filesandordirs; Name: "{app}\motor\python"
Type: files; Name: "{app}\motor\*.py"

[Files]
Source: "..\dist\hazirlik\motor\*"; DestDir: "{app}\motor"; Flags: recursesubdirs ignoreversion createallsubdirs
Source: "..\dist\hazirlik\uzanti\*"; DestDir: "{userappdata}\Adobe\CEP\extensions\com.fikr.altyazi"; Flags: recursesubdirs ignoreversion createallsubdirs

[UninstallDelete]
Type: filesandordirs; Name: "{app}"
Type: filesandordirs; Name: "{userappdata}\Adobe\CEP\extensions\com.fikr.altyazi"
Type: filesandordirs; Name: "{localappdata}\FikrAltyazi\gecici"

[Code]
function AfterEffectsAcikMi(): Boolean;
var
  Wmi, Servis, Sonuc: Variant;
begin
  Result := False;
  try
    Wmi := CreateOleObject('WbemScripting.SWbemLocator');
    Servis := Wmi.ConnectServer('.', 'root\CIMV2');
    Sonuc := Servis.ExecQuery('SELECT Name FROM Win32_Process WHERE Name = ''AfterFX.exe''');
    Result := Sonuc.Count > 0;
  except
  end;
end;

function InitializeSetup(): Boolean;
begin
  Result := True;
  if AfterEffectsAcikMi() then
    MsgBox('After Effects şu an açık.' #13#10 #13#10 +
      'Kurulum devam edebilir, ama panelin görünmesi için bittikten sonra After Effects''i kapatıp yeniden açman gerekecek.',
      mbInformation, MB_OK);
end;

// Geliştirici bilgisayarında panel klasörü kaynak koda giden bir bağlantı (junction) olabilir.
// Klasör silinirken bağlantının hedefi (kaynak kod) silinmesin: önce yalnız bağlantıyı kaldır.
procedure BaglantiyiKaldir();
var
  Yol: String;
  Kayit: TFindRec;
begin
  Yol := ExpandConstant('{userappdata}\Adobe\CEP\extensions\com.fikr.altyazi');
  if FindFirst(Yol, Kayit) then
  begin
    try
      if (Kayit.Attributes and FILE_ATTRIBUTE_REPARSE_POINT) <> 0 then
        RemoveDir(Yol);
    finally
      FindClose(Kayit);
    end;
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  BaglantiyiKaldir();
end;

// Kaldırırken de aynı önlem: [UninstallDelete] çalışmadan önce bağlantı kaldırılır.
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usUninstall then
    BaglantiyiKaldir();
end;
