; Bộ cài KamiAIO (NSIS 3). tools/build.ts --installer gọi makensis với /DVERSION=x.y.z /DSRC=<dist/KamiAIO> /DOUT=<file .exe>
; Cài cho người dùng hiện tại (không cần quyền admin), chọn được thư mục, lối tắt Desktop + Start menu.
; Gỡ cài chỉ xoá thư mục cài; dữ liệu của người dùng (Documents\KamiAIO) giữ nguyên.
Unicode true
SetCompressor /SOLID lzma
RequestExecutionLevel user

!include "MUI2.nsh"
!include "FileFunc.nsh"

Name "KamiAIO"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\KamiAIO"
InstallDirRegKey HKCU "Software\KamiAIO" "InstallDir"
BrandingText "KamiAIO ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "KamiAIO"
VIAddVersionKey "FileDescription" "KamiAIO Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "CompanyName" "KamiAIO"
VIAddVersionKey "LegalCopyright" "KamiAIO"

!define MUI_ICON "${SRC}\kamiaio.ico"
!define MUI_UNICON "${SRC}\kamiaio.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\KamiAIO.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Start KamiAIO"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Vietnamese"

!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\KamiAIO"

Function .onInit
  !insertmacro MUI_LANGDLL_DISPLAY
FunctionEnd

Section "KamiAIO" SecMain
  SectionIn RO
  ; đóng bản đang chạy để ghi đè được file
  nsExec::Exec 'taskkill /F /IM KamiAIO.exe'
  nsExec::Exec 'taskkill /F /IM KamiAIO-agent.exe'
  SetOutPath "$INSTDIR"
  ; bản cũ: xoá module / ngôn ngữ / gói dựng sẵn để không sót file đã bỏ
  RMDir /r "$INSTDIR\modules"
  RMDir /r "$INSTDIR\packages"
  RMDir /r "$INSTDIR\lang"
  File /r "${SRC}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\KamiAIO"
  CreateShortcut "$SMPROGRAMS\KamiAIO\KamiAIO.lnk" "$INSTDIR\KamiAIO.exe" "" "$INSTDIR\kamiaio.ico"
  CreateShortcut "$SMPROGRAMS\KamiAIO\Uninstall KamiAIO.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\KamiAIO.lnk" "$INSTDIR\KamiAIO.exe" "" "$INSTDIR\kamiaio.ico"
  WriteRegStr HKCU "Software\KamiAIO" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "KamiAIO"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "KamiAIO"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\kamiaio.ico"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" "$0"
  ; tự cập nhật từ trong app: bộ cài chạy /S /RELAUNCH → cài xong mở lại KamiAIO
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/RELAUNCH" $R1
  IfErrors +2 0
  Exec '"$INSTDIR\KamiAIO.exe"'
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /F /IM KamiAIO.exe'
  nsExec::Exec 'taskkill /F /IM KamiAIO-agent.exe'
  Delete "$DESKTOP\KamiAIO.lnk"
  RMDir /r "$SMPROGRAMS\KamiAIO"
  ; chỉ xoá đúng những gì bộ cài đã đặt (không RMDir /r cả thư mục: người dùng có thể đã chọn thư mục dùng chung).
  ; Documents\KamiAIO (bài hát, cài đặt, config.txt) của người dùng giữ nguyên.
  Delete "$INSTDIR\KamiAIO.exe"
  Delete "$INSTDIR\KamiAIO-agent.exe"
  Delete "$INSTDIR\kamiaio.ico"
  Delete "$INSTDIR\config.example.txt"
  Delete "$INSTDIR\README.txt"
  Delete "$INSTDIR\CAP-NHAT.txt"
  RMDir /r "$INSTDIR\modules"
  RMDir /r "$INSTDIR\packages"
  RMDir /r "$INSTDIR\lang"
  RMDir /r "$INSTDIR\ffmpeg"
  RMDir /r "$INSTDIR\licenses"
  RMDir /r "$INSTDIR\fonts"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UNINST_KEY}"
  DeleteRegKey HKCU "Software\KamiAIO"
SectionEnd
