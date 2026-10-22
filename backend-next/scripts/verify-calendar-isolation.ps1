param(
  [string]$MysqlHost = '127.0.0.1:3307',
  [string]$MysqlUser = 'root',
  [string]$MysqlPassword = '',
  [string]$MysqlConnectorJar = ''
)
$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($MysqlConnectorJar)) {
  $MysqlConnectorJar = (Get-ChildItem "$env:USERPROFILE\.m2\repository\com\mysql\mysql-connector-j" -Recurse -Filter 'mysql-connector-j-*.jar' | Select-Object -Last 1).FullName
}
if (!(Test-Path -LiteralPath $MysqlConnectorJar)) { throw "找不到 MySQL JDBC 驱动：$MysqlConnectorJar" }
$javaHome = $env:JAVA_HOME
if ([string]::IsNullOrWhiteSpace($javaHome)) { $javaHome = 'C:\Program Files\Eclipse Adoptium\jdk-17.0.17.10-hotspot' }
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$runId = (New-Guid).Guid.Replace('-', '')
$classDir = Join-Path $env:TEMP ("daodao-calendar-$runId")
New-Item -ItemType Directory -Path $classDir | Out-Null
try {
  & (Join-Path $javaHome 'bin\javac.exe') '-encoding' 'UTF-8' '-cp' $MysqlConnectorJar '-d' $classDir (Join-Path $scriptDir 'CalendarIsolationVerifier.java')
  if ($LASTEXITCODE -ne 0) { throw 'CalendarIsolationVerifier 编译失败' }
  & (Join-Path $javaHome 'bin\java.exe') '-cp' "$classDir;$MysqlConnectorJar" CalendarIsolationVerifier $MysqlHost $MysqlUser $MysqlPassword
  if ($LASTEXITCODE -ne 0) { throw 'Calendar isolation verification failed.' }
} finally {
  if (Test-Path -LiteralPath $classDir) { Remove-Item -LiteralPath $classDir -Recurse -Force }
}
