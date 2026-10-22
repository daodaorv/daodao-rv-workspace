$ErrorActionPreference = 'Stop'

$backend = 'http://127.0.0.1:3811'

function Invoke-AllowHttpError([string]$Uri) {
  try {
    $response = Invoke-WebRequest -UseBasicParsing $Uri
    return [pscustomobject]@{ StatusCode = [int]$response.StatusCode; Content = [string]$response.Content }
  } catch {
    $webResponse = $_.Exception.Response
    if ($null -eq $webResponse) { throw }
    $reader = New-Object System.IO.StreamReader($webResponse.GetResponseStream())
    try { $content = $reader.ReadToEnd() } finally { $reader.Dispose() }
    return [pscustomobject]@{ StatusCode = [int]$webResponse.StatusCode; Content = $content }
  }
}

$ready = Invoke-WebRequest -UseBasicParsing "$backend/ready/identity"
$readyBody = $ready.Content | ConvertFrom-Json
if ($ready.StatusCode -ne 200 -or $readyBody.code -ne 200 -or $readyBody.database -ne 'daodao_rv_next_dev' -or $readyBody.databaseProduct -ne 'MySQL') {
  throw "Ready identity mismatch: $($ready.Content)"
}

$captcha = Invoke-WebRequest -UseBasicParsing "$backend/captchaImage"
$captchaBody = $captcha.Content | ConvertFrom-Json
if ($captcha.StatusCode -ne 200 -or [string]::IsNullOrWhiteSpace($captchaBody.img) -or $captchaBody.img.Length -lt 100) {
  throw 'Captcha endpoint did not return valid image data.'
}
if (-not [regex]::IsMatch([string]$captchaBody.img, '^[A-Za-z0-9+/=]+$')) {
  throw 'Captcha image is not valid Base64 data.'
}
$captchaBytes = [Convert]::FromBase64String($captchaBody.img)
if ($captchaBytes.Length -lt 4 -or $captchaBytes[0] -ne 0xFF -or $captchaBytes[1] -ne 0xD8 -or $captchaBytes[2] -ne 0xFF) {
  throw 'Captcha image is not valid JPEG data.'
}

$dashboard = Invoke-AllowHttpError "$backend/api/admin/v1/dashboard/summary"
$dashboardBody = $dashboard.Content | ConvertFrom-Json
if ($dashboard.StatusCode -ne 200 -or $dashboardBody.code -ne 401) {
  throw "Unauthenticated dashboard boundary mismatch: HTTP $($dashboard.StatusCode), code $($dashboardBody.code)."
}

Write-Output "HTTP_SURFACE_PASS database=$($readyBody.database) captchaJpegBytes=$($captchaBytes.Length) unauthenticatedDashboardCode=$($dashboardBody.code)"
