param(
  [string]$MysqlHost='127.0.0.1',
  [string]$MysqlPort='3307',
  [string]$MysqlDatabase='daodao_rv_next_dev',
  [string]$MysqlUser='root',
  [string]$MysqlPassword=''
)
$ErrorActionPreference='Stop'
$javaHome=if($env:JAVA_HOME){$env:JAVA_HOME}else{'C:\Program Files\Eclipse Adoptium\jdk-17.0.17.10-hotspot'}
$connector=(Get-ChildItem "$env:USERPROFILE\.m2\repository\com\mysql\mysql-connector-j" -Recurse -Filter 'mysql-connector-j-*.jar'|Select-Object -Last 1).FullName
$classDir=Join-Path $env:TEMP ('daodao-v97-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $classDir|Out-Null
try {
  & "$javaHome\bin\javac.exe" -encoding UTF-8 -cp $connector -d $classDir "$PSScriptRoot\ApplySqlFile.java"
  if($LASTEXITCODE -ne 0){throw 'V97 migration helper compilation failed.'}
  $sql=Resolve-Path (Join-Path $PSScriptRoot '..\docs\database\V97__phase4_crowdfunding_withdrawal_idempotency.sql')
  & "$javaHome\bin\java.exe" -cp "$classDir;$connector" ApplySqlFile $MysqlHost $MysqlPort $MysqlDatabase $MysqlUser $MysqlPassword $sql
  if($LASTEXITCODE -ne 0){throw 'V97 migration failed.'}
} finally {
  if(Test-Path $classDir){Remove-Item -LiteralPath $classDir -Recurse -Force}
}
