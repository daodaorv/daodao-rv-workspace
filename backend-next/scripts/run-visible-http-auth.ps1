$ErrorActionPreference = 'Stop'
$log = Join-Path $env:TEMP 'daodao-http-auth-latest.log'
Remove-Item -LiteralPath $log -Force -ErrorAction SilentlyContinue
& (Join-Path $PSScriptRoot 'verify-http-auth-write.ps1') -MysqlHost 127.0.0.1 -MysqlPort 3307 -MysqlSourceDatabase daodao_rv_next_dev -MysqlUser root -MysqlPassword '' -BackendPort 3812 2>&1 | Tee-Object -FilePath $log
Write-Host "验收日志：$log"
Read-Host 'Press Enter to close this window'
