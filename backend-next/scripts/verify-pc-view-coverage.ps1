$ErrorActionPreference = 'Stop'

$root = (Resolve-Path "$PSScriptRoot/../..").Path
$viewsRoot = Join-Path $root 'admin-console-next/ruoyi-ui/src/views'
$required = @(
  'customer/index.vue',
  'resource/store/index.vue',
  'resource/vehicle/index.vue',
  'resource/vehicle-calendar/index.vue',
  'resource/media-assets/index.vue',
  'order/rental/index.vue',
  'order/fulfillment/index.vue',
  'service/campsite-bookings/index.vue',
  'service/tour-bookings/index.vue',
  'hosting/application/index.vue',
  'parking/application/index.vue',
  'crowdfunding/index.vue',
  'finance/wallet/index.vue',
  'operations/audit-events/index.vue'
)

$missing = @($required | Where-Object { -not (Test-Path (Join-Path $viewsRoot $_)) })
if ($missing.Count -gt 0) {
  throw "缺少核心 PC 页面入口：$($missing -join ', ')"
}

$allViews = @(Get-ChildItem -LiteralPath $viewsRoot -Recurse -Filter index.vue)
Write-Output "PC_VIEW_COVERAGE_PASS required=$($required.Count) total=$($allViews.Count)"
