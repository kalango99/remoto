# Opcional: liga o Remoto junto com o Windows, sem janela, com o widget na área de trabalho. Só para o seu usuário.
#   npm.cmd run widget              instala e liga
#   npm.cmd run widget -- -Remover  desfaz
param([switch]$Remover)
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
$cfg = Get-Content (Join-Path $raiz 'config.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$atalho = Join-Path ([Environment]::GetFolderPath('Startup')) 'Remoto.lnk'
$chave = 'HKCU:\Software\Classes\AppUserModelId\Remoto.Widget'
if ($Remover) {
  if (Test-Path $atalho) { Remove-Item $atalho -Confirm:$false }
  if (Test-Path $chave) { Remove-Item $chave -Recurse -Confirm:$false }
  # Fecha só o widget desta pasta. O Remoto continua ligado até você desligar no painel.
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine.Contains("$PSScriptRoot\widget.ps1") } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Confirm:$false }
  'Pronto: o widget saiu e o Remoto não liga mais com o Windows.'
  exit
}
$l = (New-Object -ComObject WScript.Shell).CreateShortcut($atalho)
$l.TargetPath = "$env:WINDIR\System32\conhost.exe"
$l.Arguments = "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -STA -File `"$PSScriptRoot\widget.ps1`""
$l.WorkingDirectory = $raiz
$l.Description = 'Acesso ao PC pelo celular, sem janela'
$l.Save()
[void](New-Item $chave -Force)
Set-ItemProperty $chave DisplayName "$($cfg.nome)"
Set-ItemProperty $chave IconUri "$raiz\web\icone.png"
explorer.exe $atalho
'Pronto: o widget aparece no canto da área de trabalho e o Remoto liga com o Windows.'
