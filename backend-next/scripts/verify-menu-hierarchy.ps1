param(
  [string]$MysqlHost = '127.0.0.1',
  [string]$MysqlPort = '3307',
  [string]$MysqlDatabase = 'daodao_rv_next_dev',
  [string]$MysqlUser = 'root',
  [string]$MysqlPassword = ''
)
$ErrorActionPreference = 'Stop'

# Windows PowerShell 默认代码页可能把 UTF-8 菜单名称显示成 ��；
# 统一脚本输出编码，避免把控制台显示问题误判为数据库乱码。
# Do not mutate console encoding here; Windows PowerShell 5 may expose a null
# console encoding in redirected sessions. The Java verifier compares database values directly.
$javaHome = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { 'C:\Program Files\Eclipse Adoptium\jdk-17.0.17.10-hotspot' }
$connector = (Get-ChildItem "$env:USERPROFILE\.m2\repository\com\mysql\mysql-connector-j" -Recurse -Filter 'mysql-connector-j-*.jar' | Select-Object -Last 1).FullName
$classDir = Join-Path $env:TEMP ('daodao-menu-check-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $classDir | Out-Null
try {
  & "$javaHome\bin\javac.exe" -encoding UTF-8 -cp $connector -d $classDir "$PSScriptRoot\VerifyMenuHierarchy.java"
  & "$javaHome\bin\java.exe" -cp "$classDir;$connector" VerifyMenuHierarchy $MysqlHost $MysqlPort $MysqlDatabase $MysqlUser $MysqlPassword
  if ($LASTEXITCODE -ne 0) { throw 'Menu hierarchy verification failed.' }
} finally { if (Test-Path $classDir) { Remove-Item $classDir -Recurse -Force } }
