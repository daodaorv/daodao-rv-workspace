param(
  [Parameter(Mandatory=$true)][string]$Destination,
  [Parameter(Mandatory=$true)][int]$Width,
  [Parameter(Mandatory=$true)][int]$Height,
  [string]$GeneratedRoot = "C:\Users\Administrator\.codex\generated_images"
)

$latest = Get-ChildItem -LiteralPath $GeneratedRoot -Recurse -File -Include *.png,*.jpg,*.jpeg,*.webp |
  Where-Object { $_.LastWriteTime -gt (Get-Date).AddHours(-1) } |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1

if (-not $latest) {
  $latest = Get-ChildItem -LiteralPath $GeneratedRoot -Recurse -File -Include *.png,*.jpg,*.jpeg,*.webp |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
}

if (-not $latest) {
  throw "No generated image found under $GeneratedRoot"
}

& "$PSScriptRoot\fit-generated-image.ps1" -Source $latest.FullName -Destination $Destination -Width $Width -Height $Height
