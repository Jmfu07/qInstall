<#
  Release local de qInstall (Windows). No depende de GitHub Actions.
  Uso:  .\release.ps1 -Tag v1.1.0 [-DryRun]
  Notas: si existe release-notes\<tag>.md se usa como descripcion de la release.
  Requiere: gh autenticado (gh auth login), .NET Framework 4.8 (csc.exe), arbol git limpio en main.
#>
param(
  [Parameter(Mandatory = $true)][ValidatePattern('^v\d+\.\d+\.\d+$')][string]$Tag,
  [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
Set-Location $root
$ver = $Tag.Substring(1)

# 1. Coherencia de version (evita bucles de auto-actualizacion)
$eng = Get-Content -Raw -Encoding UTF8 src\InstallerEngine.cs
$prog = Get-Content -Raw -Encoding UTF8 src\Program.cs
if ($eng -notmatch "CurrentAppVersion\s*=\s*""$([regex]::Escape($ver))""") { throw "CurrentAppVersion en InstallerEngine.cs no es $ver" }
if ($prog -notmatch "AssemblyVersion\(""$([regex]::Escape($ver))\.0""\)") { throw "AssemblyVersion en Program.cs no es $ver.0" }
if (-not $DryRun) {
  if (git status --porcelain) { throw 'Hay cambios sin commit.' }
  if (git tag -l $Tag) { throw "El tag $Tag ya existe localmente." }
  if (git ls-remote --tags origin $Tag) { throw "El tag $Tag ya existe en origin." }
}

# 2. QA + compilacion
& powershell -NoProfile -ExecutionPolicy Bypass -File .agents\skills\thorough-code-testing\scripts\verify_qinstall.ps1 -ProjectRoot $root -UpdateExe
if ($LASTEXITCODE -ne 0) { throw 'La suite QA fallo.' }

# 3. Paquete portable + SHA256
$stage = Join-Path $env:TEMP "qinstall_rel_$ver"
$app = Join-Path $stage 'qInstall'
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path (Join-Path $app 'local') -Force | Out-Null
foreach ($f in 'Qinstall.exe','apps.json','README.md','LICENSE') { Copy-Item $f $app -Force }
foreach ($d in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll') { Copy-Item "lib\webview2\$d" $app -Force }
Copy-Item ui (Join-Path $app 'ui') -Recurse -Force
Copy-Item office (Join-Path $app 'office') -Recurse -Force
$out = Join-Path $root 'dist'
New-Item -ItemType Directory -Path $out -Force | Out-Null
$zipName = "qInstall-$Tag-win-x64-portable.zip"
$zip = Join-Path $out $zipName
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path $app -DestinationPath $zip -CompressionLevel Optimal -Force
$hash = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLowerInvariant()
$sha = Join-Path $out 'SHA256SUMS.txt'
"$hash  $zipName" | Set-Content $sha -Encoding Ascii
Write-Host "Paquete: $zip`nSHA256: $hash"
if ($DryRun) { Write-Host 'DryRun: no se publica nada.'; return }

# 4. Tag + Release (Latest)
$notes = Join-Path $out 'release_notes.md'
$custom = Join-Path $root "release-notes\$Tag.md"
if (Test-Path $custom) {
  # Notas redactadas a mano (novedades); se anade el SHA-256 al final
  $body = (Get-Content -Raw -Encoding UTF8 $custom).TrimEnd()
  "$body`n`nSHA-256: ``$hash``" | Set-Content $notes -Encoding UTF8
} else {
  Write-Warning "No existe release-notes\$Tag.md; se usan notas genericas."
  @"
## qInstall $Tag

Correcciones y auto-actualizacion desde GitHub Releases (verifica SHA-256 y conserva profiles.json, apps personalizadas y local\).

### Uso
1. Descarga **$zipName**.
2. Extrae la carpeta qInstall/ en tu USB, SSD o HDD.
3. Ejecuta **Qinstall.exe** (pide permisos de Administrador).

SHA-256: ``$hash``
"@ | Set-Content $notes -Encoding UTF8
}
git tag $Tag
git push origin $Tag
gh release create $Tag $zip $sha --title "qInstall $Tag" --notes-file $notes --latest
Write-Host "Release $Tag publicada como Latest."
