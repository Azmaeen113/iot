# Safer ESP32 upload @ 115200 baud
$cli = Join-Path $PSScriptRoot "tools\arduino-cli.exe"
$sketch = Join-Path $PSScriptRoot "sample"
$port = if ($args[0]) { $args[0] } else { "COM5" }

Write-Host "Uploading to $port at 115200 (close Serial Monitor first)..."
& $cli upload -p $port --fqbn "esp32:esp32:esp32:UploadSpeed=115200,FlashFreq=40,FlashMode=dio" $sketch
