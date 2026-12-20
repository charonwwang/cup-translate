#Requires -Version 7.2
# Run after staging the complete x64 installer and its updater. This build
# never signs or replaces the automatic updater with a compact payload.
param([string]$ConfigFile)
$ErrorActionPreference = 'Stop'
$target = 'x86_64-pc-windows-msvc'
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$root = if ($env:CARGO_TARGET_DIR) { $env:CARGO_TARGET_DIR } else { Join-Path $PWD 'src-tauri/target' }
$release = Join-Path $root "$target/release"
$installer = Join-Path $release "bundle/nsis/cup-translate_$($version)_x64-setup.exe"
$full = Get-Item -LiteralPath $installer
$bytes = $full.Length
$bin = Join-Path $release 'cup-translate.exe'
$stage = Join-Path $release ('compact-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
Copy-Item -LiteralPath $installer -Destination "$stage/full.exe"
try {
    $arguments = @('tauri','build','--features','compact-speech','--target',$target,'--bundles','nsis')
    if ($ConfigFile) { $arguments += @('--config',$ConfigFile) }
    pnpm @arguments
    if ($LASTEXITCODE) { throw 'Compact build failed' }
    $small = Get-Item -LiteralPath $installer
    if ($small.Length * 4 -gt $bytes * 3) { throw "Compact package exceeds 75% of full setup ($bytes)" }
    $image = [Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes($bin))
    $archive = Get-ChildItem -LiteralPath "$release/build" -Filter 'speech.zip' -File -Recurse |
        Where-Object { $image.Contains((Get-FileHash -LiteralPath $_.FullName).Hash.ToLowerInvariant()) } |
        Select-Object -First 1
    if (!$archive) { throw 'Missing speech archive matching the compact executable' }
    $assets = Join-Path $PWD 'release-assets'
    if (!(Test-Path -LiteralPath $assets)) { New-Item -ItemType Directory -Path $assets | Out-Null }
    Copy-Item -LiteralPath $installer -Destination "$assets/cup-translate_$($version)_windows_x64_compact_setup.exe"
    Copy-Item -LiteralPath $archive.FullName -Destination "$assets/cup-translate_$($version)_windows_x64_speech.zip"
    Write-Output "Full $bytes, compact $($small.Length), speech $($archive.Length) bytes"
    cargo test --manifest-path src-tauri/Cargo.toml --release --locked --features custom-protocol,compact-speech --target $target
    if ($LASTEXITCODE) { throw 'Compact native tests failed' }
} finally {
    Copy-Item -LiteralPath "$stage/full.exe" -Destination $installer -Force
    Remove-Item -LiteralPath "$stage/full.exe"
    Remove-Item -LiteralPath $stage
}
