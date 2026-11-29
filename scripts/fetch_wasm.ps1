# Windows PowerShell script to download Primer3 WASM binaries for 100% self-hosted GitHub Pages deployment
$ErrorActionPreference = "Stop"
$dest = Join-Path $PSScriptRoot "..\vendor\primer3"
New-Item -ItemType Directory -Force -Path $dest | Out-Null

Write-Host "Downloading Aioli runtime and Primer3 v2.5.0 WebAssembly files into vendor/primer3/ ..."
Invoke-WebRequest -Uri "https://biowasm.com/cdn/v3/aioli.js" -OutFile (Join-Path $dest "aioli.js")
Invoke-WebRequest -Uri "https://biowasm.com/cdn/v3/primer3/2.5.0/primer3.js" -OutFile (Join-Path $dest "primer3.js")
Invoke-WebRequest -Uri "https://biowasm.com/cdn/v3/primer3/2.5.0/primer3.wasm" -OutFile (Join-Path $dest "primer3.wasm")
Invoke-WebRequest -Uri "https://biowasm.com/cdn/v3/primer3/2.5.0/primer3.data" -OutFile (Join-Path $dest "primer3.data")

Write-Host "Done! All Primer3 WASM files are now stored locally in vendor/primer3/."
