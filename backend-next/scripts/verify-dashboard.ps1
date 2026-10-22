$ErrorActionPreference = 'Stop'
$uri = 'http://127.0.0.1:3811/api/admin/v1/dashboard/summary'
try {
  $response = Invoke-WebRequest -UseBasicParsing -Uri $uri
  $body = $response.Content | ConvertFrom-Json
  if ($response.StatusCode -ne 200 -or $body.code -ne 401) {
    throw "Expected unauthenticated dashboard access to return envelope code 401, got HTTP $($response.StatusCode), body code $($body.code)."
  }
} catch {
  throw
}
