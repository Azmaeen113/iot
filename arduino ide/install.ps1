# Run once to install ESP32 board + libraries for this project
# Usage: powershell -ExecutionPolicy Bypass -File install.ps1

$ErrorActionPreference = "Stop"
$toolsDir = Join-Path $PSScriptRoot "tools"
$cli = Join-Path $toolsDir "arduino-cli.exe"

if (-not (Test-Path $cli)) {
    Write-Host "Downloading Arduino CLI..."
    New-Item -ItemType Directory -Force -Path $toolsDir | Out-Null
    $zip = Join-Path $toolsDir "arduino-cli.zip"
    Invoke-WebRequest -Uri "https://downloads.arduino.cc/arduino-cli/arduino-cli_latest_Windows_64bit.zip" -OutFile $zip
    Expand-Archive -Path $zip -DestinationPath $toolsDir -Force
}

$userDir = "$env:LOCALAPPDATA\Arduino15\user"
$userLib = Join-Path $userDir "libraries"
New-Item -ItemType Directory -Force -Path $userLib | Out-Null

$configPath = "$env:LOCALAPPDATA\Arduino15\arduino-cli.yaml"
@"
board_manager:
  additional_urls:
    - https://espressif.github.io/arduino-esp32/package_esp32_index.json
directories:
  user: $userDir
"@ | Set-Content $configPath -Encoding UTF8

Write-Host "Installing ESP32 board support (may take a few minutes)..."
& $cli config init --overwrite 2>$null
& $cli config add board-manager.additional_urls https://espressif.github.io/arduino-esp32/package_esp32_index.json
& $cli core update-index
& $cli core install esp32:esp32

Write-Host "Installing libraries..."
& $cli lib install "HX711" "ArduinoJson"

# Avoid OneDrive unicode path issues — copy to local user libraries
$libSrc = & $cli lib list --format json | ConvertFrom-Json
foreach ($lib in @("HX711", "ArduinoJson")) {
    $entry = $libSrc | Where-Object { $_.name -eq $lib }
    if ($entry -and $entry.location) {
        $dest = Join-Path $userLib $lib
        if (Test-Path $dest) { Remove-Item -Recurse -Force $dest }
        Copy-Item -Recurse -Force $entry.location $dest
    }
}

Write-Host "Verifying compile..."
& $cli compile --fqbn esp32:esp32:esp32 (Join-Path $PSScriptRoot "sample")
Write-Host "Done! Open sample/sample.ino in Arduino IDE."
