param(
  [Parameter(Mandatory=$true)][string]$Source,
  [Parameter(Mandatory=$true)][string]$Destination,
  [Parameter(Mandatory=$true)][int]$Width,
  [Parameter(Mandatory=$true)][int]$Height
)

Add-Type -AssemblyName System.Drawing

$sourcePath = [System.IO.Path]::GetFullPath($Source)
$destinationPath = [System.IO.Path]::GetFullPath($Destination)
$destinationDirectory = [System.IO.Path]::GetDirectoryName($destinationPath)

if (-not (Test-Path -LiteralPath $sourcePath)) {
  throw "Source image not found: $sourcePath"
}

if (-not (Test-Path -LiteralPath $destinationDirectory)) {
  New-Item -ItemType Directory -Path $destinationDirectory | Out-Null
}

$sourceImage = [System.Drawing.Image]::FromFile($sourcePath)
try {
  $targetRatio = $Width / $Height
  $sourceRatio = $sourceImage.Width / $sourceImage.Height

  if ($sourceRatio -gt $targetRatio) {
    $cropHeight = $sourceImage.Height
    $cropWidth = [int]([math]::Round($cropHeight * $targetRatio))
    $cropX = [int](($sourceImage.Width - $cropWidth) / 2)
    $cropY = 0
  } else {
    $cropWidth = $sourceImage.Width
    $cropHeight = [int]([math]::Round($cropWidth / $targetRatio))
    $cropX = 0
    $cropY = [int](($sourceImage.Height - $cropHeight) / 2)
  }

  $bitmap = New-Object System.Drawing.Bitmap $Width, $Height
  try {
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    try {
      $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
      $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
      $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
      $sourceRect = New-Object System.Drawing.Rectangle $cropX, $cropY, $cropWidth, $cropHeight
      $targetRect = New-Object System.Drawing.Rectangle 0, 0, $Width, $Height
      $graphics.DrawImage($sourceImage, $targetRect, $sourceRect, [System.Drawing.GraphicsUnit]::Pixel)
    } finally {
      $graphics.Dispose()
    }

    $bitmap.Save($destinationPath, [System.Drawing.Imaging.ImageFormat]::Png)
  } finally {
    $bitmap.Dispose()
  }
} finally {
  $sourceImage.Dispose()
}

[pscustomobject]@{
  source = $sourcePath
  destination = $destinationPath
  width = $Width
  height = $Height
} | ConvertTo-Json
