param(
  [string]$MysqlHost = '127.0.0.1',
  [string]$MysqlPort = '3307',
  [string]$MysqlDatabase = 'daodao_rv_next_dev',
  [string]$MysqlUser = 'root',
  [string]$MysqlPassword = ''
)
$ErrorActionPreference = 'Stop'
$javaHome = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { 'C:\Program Files\Eclipse Adoptium\jdk-17.0.17.10-hotspot' }
$connector = (Get-ChildItem "$env:USERPROFILE\.m2\repository\com\mysql\mysql-connector-j" -Recurse -Filter 'mysql-connector-j-*.jar' | Select-Object -Last 1).FullName
if (!(Test-Path -LiteralPath $connector)) { throw '找不到 MySQL JDBC 驱动。' }
$classDir = Join-Path $env:TEMP ('daodao-menu-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $classDir | Out-Null
try {
  & "$javaHome\bin\javac.exe" -encoding UTF-8 -cp $connector -d $classDir "$PSScriptRoot\ApplySqlFile.java"
  if ($LASTEXITCODE -ne 0) { throw 'ApplySqlFile 编译失败。' }
  $sql = Join-Path $PSScriptRoot '..\docs\database\V82__phase6_business_menu_reorganization.sql'
  & "$javaHome\bin\java.exe" -cp "$classDir;$connector" ApplySqlFile $MysqlHost $MysqlPort $MysqlDatabase $MysqlUser $MysqlPassword (Resolve-Path $sql)
  if ($LASTEXITCODE -ne 0) { throw '菜单重排迁移执行失败。' }
} finally {
  if (Test-Path -LiteralPath $classDir) { Remove-Item -LiteralPath $classDir -Recurse -Force }
}
