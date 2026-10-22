param(
  [string]$ConfigPath = "$PSScriptRoot/../config/application-local.yml.example"
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot/..").Path
$config = Get-Content -Raw $ConfigPath

if ($config -notmatch 'daodao_rv_next_dev') {
  throw 'Local config must target daodao_rv_next_dev.'
}
if ([regex]::IsMatch($config, 'daodao_dev|admin-console|backend/')) {
  throw 'Local config contains a legacy system reference.'
}
if ([regex]::IsMatch($config, 'CHANGE_ME')) {
  Write-Warning 'Example config still contains CHANGE_ME placeholders; do not use it for shared or production environments.'
}

$sql = Get-Content -Raw (Join-Path $root 'docs/database/V1__platform_foundation.sql')
foreach ($table in @('customer_profile','store','vehicle_model','vehicle','product','order_header','payment_record','finance_ledger_entry','fulfillment_task','audit_event')) {
  if ($sql -notmatch "CREATE TABLE $table") { throw "Missing core table: $table" }
}
Write-Output 'Local foundation static validation passed: isolated database, core schema, and legacy isolation boundaries are present.'
