param(
  [switch]$IncludeAnnexes,
  [string[]]$OnlyNames = @()
)

$rootDir = Split-Path -Parent $PSScriptRoot
$qaDir = Join-Path $rootDir '_QA'
New-Item -ItemType Directory -Path $qaDir -Force | Out-Null
$docs = @(Get-ChildItem -LiteralPath $rootDir -Filter '*.docx' -File)
if ($IncludeAnnexes) {
  $docs += @(Get-ChildItem -LiteralPath (Join-Path $rootDir '附件') -Filter '*.docx' -File -Recurse)
}
if ($OnlyNames.Count -gt 0) {
  $docs = @($docs | Where-Object { $OnlyNames -contains $_.BaseName })
}
$wordApp = $null
try {
  $wordApp = New-Object -ComObject Word.Application
  $wordApp.Visible = $false
  $wordApp.DisplayAlerts = 0
  foreach ($item in $docs) {
    $pdfPath = Join-Path $qaDir ($item.BaseName + '.pdf')
    $opened = $null
    try {
      $opened = $wordApp.Documents.Open($item.FullName, $false, $true)
      $opened.ExportAsFixedFormat($pdfPath, 17)
      Write-Output "$($item.Name) -> $pdfPath"
    } finally {
      if ($null -ne $opened) { $opened.Close($false) }
    }
  }
} finally {
  if ($null -ne $wordApp) { $wordApp.Quit() }
}
