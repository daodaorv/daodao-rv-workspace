param(
  [string]$MysqlHost = '127.0.0.1',
  [string]$MysqlPort = '3307',
  [string]$MysqlSourceDatabase = 'daodao_rv_next_dev',
  [string]$MysqlUser = 'root',
  [string]$MysqlPassword = '',
  [int]$BackendPort = 3812,
  [string]$Username = 'admin',
  [string]$Password = 'admin123'
)
$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..')
$jar = (Get-ChildItem "$env:USERPROFILE\.m2\repository\com\mysql\mysql-connector-j" -Recurse -Filter 'mysql-connector-j-*.jar' | Select-Object -Last 1).FullName
$javaHome = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { 'C:\Program Files\Eclipse Adoptium\jdk-17.0.17.10-hotspot' }
$runId = (New-Guid).Guid.Replace('-', '')
$classDir = Join-Path $env:TEMP ("daodao-http-auth-$runId")
$dbId = (New-Guid).Guid.Replace('-', '').Substring(0, 16)
$db = "daodao_test_run_$dbId"
$backend = "http://127.0.0.1:$BackendPort"
$process = $null
New-Item -ItemType Directory -Path $classDir | Out-Null
function Invoke-Json($method, $url, $body, $session) {
  $params = @{ Method=$method; Uri=$url; WebSession=$session; UseBasicParsing=$true; ErrorAction='Stop' }
  if ($null -ne $body) { $params.ContentType='application/json'; $params.Body=($body | ConvertTo-Json -Compress) }
  Invoke-WebRequest @params
}
try {
  & "$javaHome\bin\javac.exe" -encoding UTF-8 -cp $jar -d $classDir (Join-Path $PSScriptRoot 'CloneMysqlDatabase.java')
  & "$javaHome\bin\javac.exe" -encoding UTF-8 -cp $jar -d $classDir (Join-Path $PSScriptRoot 'DropMysqlDatabase.java')
  & "$javaHome\bin\javac.exe" -encoding UTF-8 -cp $jar -d $classDir (Join-Path $PSScriptRoot 'SeedRentalHttpData.java')
  & "$javaHome\bin\javac.exe" -encoding UTF-8 -cp $jar -d $classDir (Join-Path $PSScriptRoot 'SeedTourHttpData.java')
  & "$javaHome\bin\javac.exe" -encoding UTF-8 -cp $jar -d $classDir (Join-Path $PSScriptRoot 'SeedCampsiteHttpData.java')
  & "$javaHome\bin\javac.exe" -encoding UTF-8 -cp $jar -d $classDir (Join-Path $PSScriptRoot 'SeedServiceFeeHttpData.java')
  & "$javaHome\bin\javac.exe" -encoding UTF-8 -cp $jar -d $classDir (Join-Path $PSScriptRoot 'SeedCrowdfundingHttpData.java')
  & "$javaHome\bin\javac.exe" -encoding UTF-8 -cp $jar -d $classDir (Join-Path $PSScriptRoot 'VerifyCrowdfundingWithdrawalHttpDatabase.java')
  & "$javaHome\bin\javac.exe" -encoding UTF-8 -cp $jar -d $classDir (Join-Path $PSScriptRoot 'VerifyRentalHttpDatabase.java')
  & "$javaHome\bin\javac.exe" -encoding UTF-8 -cp $jar -d $classDir (Join-Path $PSScriptRoot 'VerifyFulfillmentHttpDatabase.java')
  & "$javaHome\bin\javac.exe" -encoding UTF-8 -cp $jar -d $classDir (Join-Path $PSScriptRoot 'SeedStaticParkingHttpData.java')
  & "$javaHome\bin\javac.exe" -encoding UTF-8 -cp $jar -d $classDir (Join-Path $PSScriptRoot 'SeedHostingSelfUseHttpData.java')
  & "$javaHome\bin\javac.exe" -encoding UTF-8 -cp $jar -d $classDir (Join-Path $PSScriptRoot 'SeedStaticParkingPublicHttpData.java')
  & "$javaHome\bin\javac.exe" -encoding UTF-8 -cp $jar -d $classDir (Join-Path $PSScriptRoot 'SeedVehiclePublicHttpData.java')
  & "$javaHome\bin\javac.exe" -encoding UTF-8 -cp $jar -d $classDir (Join-Path $PSScriptRoot 'VerifyVehiclePublicProfileAdminHttpDatabase.java')
  if ($LASTEXITCODE -ne 0) { throw 'CloneMysqlDatabase compilation failed.' }
  & "$javaHome\bin\java.exe" -cp "$classDir;$jar" CloneMysqlDatabase $MysqlHost $MysqlPort $MysqlSourceDatabase $db $MysqlUser $MysqlPassword
  if ($LASTEXITCODE -ne 0) { throw 'Temporary database clone failed.' }
  & "$javaHome\bin\java.exe" -cp "$classDir;$jar" SeedRentalHttpData $MysqlHost $MysqlPort $db $MysqlUser $MysqlPassword
  if ($LASTEXITCODE -ne 0) { throw 'Temporary rental fixture seed failed.' }
  $tourFixture = & "$javaHome\bin\java.exe" -cp "$classDir;$jar" SeedTourHttpData $MysqlHost $MysqlPort $db $MysqlUser $MysqlPassword
  if ($LASTEXITCODE -ne 0) { throw 'Temporary tour fixture seed failed.' }
  Write-Output $tourFixture
  $tourMatch = [regex]::Match(($tourFixture -join ' '), 'productId=(\d+) serviceDate=(\S+) amount=(\S+)')
  if (-not $tourMatch.Success) { throw "Tour fixture output was invalid: $tourFixture" }
  $tourProductId = [long]$tourMatch.Groups[1].Value
  $tourDate = $tourMatch.Groups[2].Value
  $tourAmount = [decimal]$tourMatch.Groups[3].Value
  $campsiteFixture = & "$javaHome\bin\java.exe" -cp "$classDir;$jar" SeedCampsiteHttpData $MysqlHost $MysqlPort $db $MysqlUser $MysqlPassword
  if ($LASTEXITCODE -ne 0) { throw 'Temporary campsite fixture seed failed.' }
  Write-Output $campsiteFixture
  $campsiteMatch = [regex]::Match(($campsiteFixture -join ' '), 'productId=(\d+) checkIn=(\S+) checkOut=(\S+) amount=(\S+)')
  if (-not $campsiteMatch.Success) { throw "Campsite fixture output was invalid: $campsiteFixture" }
  $campsiteProductId = [long]$campsiteMatch.Groups[1].Value
  $campsiteCheckIn = $campsiteMatch.Groups[2].Value
  $campsiteCheckOut = $campsiteMatch.Groups[3].Value
  $campsiteAmount = [decimal]$campsiteMatch.Groups[4].Value
  $feeFixture = & "$javaHome\bin\java.exe" -cp "$classDir;$jar" SeedServiceFeeHttpData $MysqlHost $MysqlPort $db $MysqlUser $MysqlPassword
  if ($LASTEXITCODE -ne 0) { throw 'Temporary service fee fixture seed failed.' }
  Write-Output $feeFixture
  $feeMatch = [regex]::Match(($feeFixture -join ' '), 'tourInsuranceId=(\d+) tourServiceId=(\d+) campsiteInsuranceId=(\d+) campsiteServiceId=(\d+) tourAmount=(\S+) campsiteAmount=(\S+)')
  if (-not $feeMatch.Success) { throw "Service fee fixture output was invalid: $feeFixture" }
  $tourInsuranceId = [long]$feeMatch.Groups[1].Value
  $tourServiceId = [long]$feeMatch.Groups[2].Value
  $campsiteInsuranceId = [long]$feeMatch.Groups[3].Value
  $campsiteServiceId = [long]$feeMatch.Groups[4].Value
  $complexTourAmount = [decimal]$feeMatch.Groups[5].Value
  $complexCampsiteAmount = [decimal]$feeMatch.Groups[6].Value
  $crowdfundingFixture = & "$javaHome\bin\java.exe" -cp "$classDir;$jar" SeedCrowdfundingHttpData $MysqlHost $MysqlPort $db $MysqlUser $MysqlPassword
  if ($LASTEXITCODE -ne 0) { throw 'Temporary crowdfunding fixture seed failed.' }
  Write-Output $crowdfundingFixture
  $crowdfundingMatch = [regex]::Match(($crowdfundingFixture -join ' '), 'projectId=(\d+) sharePrice=(\S+) withdrawalAvailable=(\S+)')
  if (-not $crowdfundingMatch.Success) { throw "Crowdfunding fixture output was invalid: $crowdfundingFixture" }
  $crowdfundingProjectId = [long]$crowdfundingMatch.Groups[1].Value
  $crowdfundingSharePrice = [decimal]$crowdfundingMatch.Groups[2].Value
  $parkingFixture = & "$javaHome\bin\java.exe" -cp "$classDir;$jar" SeedStaticParkingHttpData $MysqlHost $MysqlPort $db $MysqlUser $MysqlPassword
  if ($LASTEXITCODE -ne 0) { throw 'Temporary static parking fixture seed failed.' }
  Write-Output $parkingFixture
  $parkingMatch = [regex]::Match(($parkingFixture -join ' '), 'customerId=(\d+) vehicleId=(\d+) packageId=(\d+)')
  if (-not $parkingMatch.Success) { throw "Static parking fixture output was invalid: $parkingFixture" }
  $parkingCustomerId = [long]$parkingMatch.Groups[1].Value
  $parkingVehicleId = [long]$parkingMatch.Groups[2].Value
  $parkingPackageId = [long]$parkingMatch.Groups[3].Value
  $hostingFixture = & "$javaHome\bin\java.exe" -cp "$classDir;$jar" SeedHostingSelfUseHttpData $MysqlHost $MysqlPort $db $MysqlUser $MysqlPassword
  if ($LASTEXITCODE -ne 0) { throw 'Temporary hosting self-use fixture seed failed.' }
  Write-Output $hostingFixture
  $hostingMatch = [regex]::Match(($hostingFixture -join ' '), 'username=(\S+) phone=(\d+) customerId=(\d+) applicationId=(\d+) vehicleId=(\d+)')
  if (-not $hostingMatch.Success) { throw "Hosting self-use fixture output was invalid: $hostingFixture" }
  $hostingUsername = $hostingMatch.Groups[1].Value
  $hostingPhone = $hostingMatch.Groups[2].Value
  $hostingApplicationId = [long]$hostingMatch.Groups[4].Value
  $hostingVehicleId = [long]$hostingMatch.Groups[5].Value
  $publicParkingFixture = & "$javaHome\bin\java.exe" -cp "$classDir;$jar" SeedStaticParkingPublicHttpData $MysqlHost $MysqlPort $db $MysqlUser $MysqlPassword $hostingMatch.Groups[3].Value $hostingVehicleId $parkingPackageId
  if ($LASTEXITCODE -ne 0) { throw 'Temporary public static parking fixture seed failed.' }
  Write-Output $publicParkingFixture
  $publicParkingMatch = [regex]::Match(($publicParkingFixture -join ' '), 'applicationId=(\d+) endDate=(\S+)')
  if (-not $publicParkingMatch.Success) { throw "Public static parking fixture output was invalid: $publicParkingFixture" }
  $publicParkingApplicationId = [long]$publicParkingMatch.Groups[1].Value
  $publicParkingEndDate = [datetime]::Parse($publicParkingMatch.Groups[2].Value)
  $vehiclePublicFixture = & "$javaHome\bin\java.exe" -cp "$classDir;$jar" SeedVehiclePublicHttpData $MysqlHost $MysqlPort $db $MysqlUser $MysqlPassword
  if ($LASTEXITCODE -ne 0) { throw 'Temporary vehicle public fixture seed failed.' }
  Write-Output $vehiclePublicFixture
  $jarPath = Join-Path $root 'ruoyi-platform\ruoyi-admin\target\ruoyi-admin.jar'
  if (!(Test-Path $jarPath)) { throw "Backend jar not found: $jarPath. Build it first." }
  $javaArgs = @(
    '-jar', $jarPath,
    "--server.port=$BackendPort",
    "--spring.datasource.druid.master.url=jdbc:mysql://$MysqlHost`:$MysqlPort/$db`?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true",
    '--spring.data.redis.database=1',
    '--daodao.auth.isolated-test.enabled=true',
    '--daodao.auth.isolated-test.database-prefix=daodao_test_run_'
  )
  $process = Start-Process -FilePath "$javaHome\bin\java.exe" -ArgumentList $javaArgs -WorkingDirectory $root -PassThru -WindowStyle Hidden
  $ready = $false
  for ($i=0; $i -lt 60; $i++) { Start-Sleep -Milliseconds 500; try { $r=Invoke-WebRequest -UseBasicParsing "$backend/ready/identity"; if (($r.Content | ConvertFrom-Json).database -eq $db) { $ready=$true; break } } catch {} }
  if (!$ready) { throw "Temporary backend did not become ready for database: $db" }
  $session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
  $captcha = Invoke-Json GET "$backend/captchaImage" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($captcha.captchaEnabled -ne $false) { throw 'Isolated test backend did not disable captcha.' }
  $login = Invoke-Json POST "$backend/login" @{username=$Username;password=$Password;code='';uuid='isolated-test'} $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($login.code -ne 200 -or [string]::IsNullOrWhiteSpace($login.token)) { throw "HTTP authentication failed: $($login | ConvertTo-Json -Compress)" }
  $session.Headers['Authorization'] = "Bearer $($login.token)"
  $routers = Invoke-Json GET "$backend/getRouters" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($routers.code -ne 200) { throw 'Authenticated getRouters did not return 200.' }
  $suffix = (New-Guid).Guid.Replace('-', '').Substring(0,8)
  $created = Invoke-Json POST "$backend/api/admin/v1/stores" @{name="HTTP-acceptance-store-$suffix";city='TestCity';latitude=30.0;longitude=120.0} $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($created.code -ne 200) { throw "Authenticated write failed: $($created | ConvertTo-Json -Compress)" }
  Write-Output "HTTP_AUTH_WRITE_PASS database=$db backendPort=$BackendPort routerCode=$($routers.code) writeCode=$($created.code)"

  $vehicles = Invoke-Json GET "$backend/api/admin/v1/vehicles?pageNum=1&pageSize=100&operationStatus=available&assetStatus=active" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  $vehicle = @($vehicles.rows) | Where-Object { $_.operationStatus -eq 'available' -and $_.assetStatus -eq 'active' } | Select-Object -First 1
  if ($null -eq $vehicle) { throw "No active available vehicle found for rental acceptance: $($vehicles | ConvertTo-Json -Compress)" }
  $customers = Invoke-Json GET "$backend/api/admin/v1/customers?pageNum=1&pageSize=100" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  $customer = @($customers.rows) | Select-Object -First 1
  if ($null -eq $customer) { throw "No customer found for rental acceptance: $($customers | ConvertTo-Json -Compress)" }
  $start = (Get-Date).Date.AddDays(30).ToString('yyyy-MM-dd')
  $end = (Get-Date).Date.AddDays(32).ToString('yyyy-MM-dd')
  $quote = Invoke-Json POST "$backend/api/admin/v1/rental-orders/quote" @{vehicleId=[long]$vehicle.id;rentalStartDate=$start;rentalEndDate=$end} $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($quote.code -ne 200 -or $null -eq $quote.data -or [string]::IsNullOrWhiteSpace([string]$quote.data.priceVersion)) { throw "Rental quote failed: $($quote | ConvertTo-Json -Compress)" }
  $key = "http-rental-$((New-Guid).Guid)"
  $orderBody = @{customerId=[long]$customer.id;vehicleId=[long]$vehicle.id;rentalStartDate=$start;rentalEndDate=$end;totalAmount=[decimal]$quote.data.totalAmount;priceVersion=[string]$quote.data.priceVersion;idempotencyKey=$key;couponCode=$null}
  $order = Invoke-Json POST "$backend/api/admin/v1/rental-orders" $orderBody $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($order.code -ne 200 -or $null -eq $order.data.id) { throw "Rental order create failed: $($order | ConvertTo-Json -Compress)" }
  $orderId = [long]$order.data.id
  $duplicate = Invoke-Json POST "$backend/api/admin/v1/rental-orders" $orderBody $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($duplicate.code -ne 200 -or [long]$duplicate.data.id -ne $orderId) { throw "Rental idempotency failed: $($duplicate | ConvertTo-Json -Compress)" }
  $calendar = Invoke-Json GET "$backend/api/admin/v1/vehicles/$($vehicle.id)/calendar?fromDate=$start&toDate=$end&status=active" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  $locked = @($calendar.data) | Where-Object { [long]$_.sourceId -eq $orderId -and $_.sourceType -eq 'order' }
  if ($calendar.code -ne 200 -or @($locked).Count -ne 1) { throw "Rental calendar lock not found: $($calendar | ConvertTo-Json -Compress)" }
  $conflictBody = $orderBody.Clone(); $conflictBody.idempotencyKey = "http-rental-conflict-$((New-Guid).Guid)"
  $conflict = Invoke-Json POST "$backend/api/admin/v1/rental-orders" $conflictBody $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($conflict.code -eq 200) { throw "Overlapping rental was accepted: $($conflict | ConvertTo-Json -Compress)" }
  $cancel = Invoke-Json POST "$backend/api/admin/v1/rental-orders/$orderId/cancel" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($cancel.code -ne 200) { throw "Rental cancel failed: $($cancel | ConvertTo-Json -Compress)" }
  & "$javaHome\bin\java.exe" -cp "$classDir;$jar" VerifyRentalHttpDatabase $MysqlHost $MysqlPort $db $MysqlUser $MysqlPassword $orderId $vehicle.id
  if ($LASTEXITCODE -ne 0) { throw 'Rental durable database verification failed.' }
  $timeline = Invoke-Json GET "$backend/api/admin/v1/rental-orders/$orderId/timeline" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($timeline.code -ne 200 -or @($timeline.data).Count -lt 2) { throw "Rental timeline audit verification failed: $($timeline | ConvertTo-Json -Compress)" }
  Write-Output "RENTAL_HTTP_CLOSURE_PASS orderId=$orderId vehicleId=$($vehicle.id) quoteCode=$($quote.code) conflictCode=$($conflict.code) cancelCode=$($cancel.code)"

  $maintenanceReason = "HTTP maintenance acceptance $((New-Guid).Guid)"
  $maintenance = Invoke-Json POST "$backend/api/admin/v1/vehicles/$($vehicle.id)/maintenance" @{reason=$maintenanceReason} $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($maintenance.code -ne 200) { throw "Vehicle maintenance start failed: $($maintenance | ConvertTo-Json -Compress)" }
  $maintenanceVehicle = Invoke-Json GET "$backend/api/admin/v1/vehicles/$($vehicle.id)" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($maintenanceVehicle.code -ne 200 -or $maintenanceVehicle.data.operationStatus -ne 'unavailable' -or $maintenanceVehicle.data.operationReason -ne $maintenanceReason) { throw "Vehicle maintenance state was not persisted: $($maintenanceVehicle | ConvertTo-Json -Compress)" }
  $maintenanceCalendar = Invoke-Json GET "$backend/api/admin/v1/vehicles/$($vehicle.id)/calendar?fromDate=$((Get-Date).Date.ToString('yyyy-MM-dd'))&toDate=$((Get-Date).Date.AddDays(1).ToString('yyyy-MM-dd'))&status=active" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  $maintenanceLock = @($maintenanceCalendar.data) | Where-Object { $_.sourceType -eq 'maintenance' -and $_.status -eq 'active' }
  if ($maintenanceCalendar.code -ne 200 -or @($maintenanceLock).Count -ne 1) { throw "Vehicle maintenance calendar lock not found: $($maintenanceCalendar | ConvertTo-Json -Compress)" }
  $maintenanceRestore = Invoke-Json POST "$backend/api/admin/v1/vehicles/$($vehicle.id)/maintenance-restore" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($maintenanceRestore.code -ne 200) { throw "Vehicle maintenance restore failed: $($maintenanceRestore | ConvertTo-Json -Compress)" }
  $restoredVehicle = Invoke-Json GET "$backend/api/admin/v1/vehicles/$($vehicle.id)" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  $releasedCalendar = Invoke-Json GET "$backend/api/admin/v1/vehicles/$($vehicle.id)/calendar?fromDate=$((Get-Date).Date.ToString('yyyy-MM-dd'))&toDate=$((Get-Date).Date.AddDays(1).ToString('yyyy-MM-dd'))&status=active" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  $remainingMaintenanceLock = @($releasedCalendar.data) | Where-Object { $_.sourceType -eq 'maintenance' -and $_.status -eq 'active' }
  if ($restoredVehicle.code -ne 200 -or $restoredVehicle.data.operationStatus -ne 'available' -or $restoredVehicle.data.operationReason) { throw "Vehicle maintenance restore state was not persisted: $($restoredVehicle | ConvertTo-Json -Compress)" }
  if ($releasedCalendar.code -ne 200 -or @($remainingMaintenanceLock).Count -ne 0) { throw "Vehicle maintenance calendar release failed: $($releasedCalendar | ConvertTo-Json -Compress)" }
  Write-Output "VEHICLE_MAINTENANCE_HTTP_CLOSURE_PASS vehicleId=$($vehicle.id) startCode=$($maintenance.code) restoreCode=$($maintenanceRestore.code) released=1"

  $publicAdminList = Invoke-Json GET "$backend/api/admin/v1/vehicle-public-profiles?status=published&pageNum=1&pageSize=20" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($publicAdminList.code -ne 200 -or @($publicAdminList.rows | Where-Object { [long]$_.vehicleId -eq 5 }).Count -ne 1) { throw "Vehicle public profile admin list failed: $($publicAdminList | ConvertTo-Json -Compress)" }
  $publicAdminDetail = Invoke-Json GET "$backend/api/admin/v1/vehicle-public-profiles/5" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($publicAdminDetail.code -ne 200 -or $publicAdminDetail.data.publicCode -ne 'vehicle-5') { throw "Vehicle public profile admin detail failed: $($publicAdminDetail | ConvertTo-Json -Compress)" }
  $publicAdminUpdate = Invoke-Json PUT "$backend/api/admin/v1/vehicle-public-profiles/5" @{seats=6;basicInsurance=120.00;coverAssetId='1';galleryJson='["gallery-admin"]';equipmentJson='["fridge","microwave"]';featuresJson='["family-trip"]';servicesJson='["basic-service"]';richContentJson='{"schema":"daodaorv.rich-content","blocks":[]}' } $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($publicAdminUpdate.code -ne 200) { throw "Vehicle public profile admin update failed: $($publicAdminUpdate | ConvertTo-Json -Compress)" }
  foreach ($publicStatus in @('published','offline','published')) {
    $publicStatusResult = Invoke-Json POST "$backend/api/admin/v1/vehicle-public-profiles/5/status?status=$publicStatus" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
    if ($publicStatusResult.code -ne 200) { throw "Vehicle public profile admin status $publicStatus failed: $($publicStatusResult | ConvertTo-Json -Compress)" }
  }
  & "$javaHome\bin\java.exe" -cp "$classDir;$jar" VerifyVehiclePublicProfileAdminHttpDatabase $MysqlHost $MysqlPort $db $MysqlUser $MysqlPassword 5 1
  if ($LASTEXITCODE -ne 0) { throw 'Vehicle public profile admin durable database verification failed.' }
  Write-Output "VEHICLE_PUBLIC_PROFILE_ADMIN_HTTP_CLOSURE_PASS vehicleId=5 listCode=$($publicAdminList.code) detailCode=$($publicAdminDetail.code) updateCode=$($publicAdminUpdate.code) finalStatus=published"

  $customerSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
  $customerLogin = Invoke-Json POST "$backend/api/v1/auth/login" @{phone=$hostingPhone;password=$Password} $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($customerLogin.code -ne 0 -or [string]::IsNullOrWhiteSpace($customerLogin.data.token) -or [long]$customerLogin.data.userInfo.customerId -ne [long]$hostingMatch.Groups[3].Value) { throw "Customer HTTP authentication failed: $($customerLogin | ConvertTo-Json -Compress)" }
  $customerSession.Headers['Authorization'] = "Bearer $($customerLogin.data.token)"
  Write-Output "CUSTOMER_PASSWORD_HTTP_AUTH_PASS customerId=$($hostingMatch.Groups[3].Value) loginCode=$($customerLogin.code)"
  $parkingPlans = Invoke-Json GET "$backend/api/v1/hosting/static-parking/plans" $null $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($parkingPlans.code -ne 200 -or @($parkingPlans.data.plans | Where-Object { [long]$_.id -eq $parkingPackageId }).Count -ne 1) { throw "Static parking public plans failed: $($parkingPlans | ConvertTo-Json -Compress)" }
  $parkingApplications = Invoke-Json GET "$backend/api/v1/hosting/static-parking/applications" $null $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($parkingApplications.code -ne 200 -or @($parkingApplications.data.applications | Where-Object { [long]$_.id -eq $publicParkingApplicationId }).Count -ne 1) { throw "Static parking public applications failed: $($parkingApplications | ConvertTo-Json -Compress)" }
  $parkingQuote = Invoke-Json POST "$backend/api/v1/hosting/static-parking/applications/$publicParkingApplicationId/renewal-quote" @{endDate=$publicParkingEndDate.AddDays(2).ToString('yyyy-MM-dd');amountSnapshot=100.00} $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($parkingQuote.code -ne 200 -or $parkingQuote.data.status -ne 'quote' -or $parkingQuote.data.paymentStatus -ne 'unpaid') { throw "Static parking renewal quote failed: $($parkingQuote | ConvertTo-Json -Compress)" }
  $parkingBadQuote = Invoke-Json POST "$backend/api/v1/hosting/static-parking/applications/$publicParkingApplicationId/renewal-quote" @{endDate=$publicParkingEndDate.AddDays(2).ToString('yyyy-MM-dd');amountSnapshot=101.00} $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($parkingBadQuote.code -eq 200) { throw "Static parking invalid renewal amount was accepted: $($parkingBadQuote | ConvertTo-Json -Compress)" }
  $renewalKey = "http-static-renewal-$((New-Guid).Guid)"
  $customerSession.Headers['idempotency-key'] = $renewalKey
  $renewalIntentBody = @{endDate=$publicParkingEndDate.AddDays(2).ToString('yyyy-MM-dd');amountSnapshot=100.00}
  $renewalIntent = Invoke-Json POST "$backend/api/v1/hosting/static-parking/applications/$publicParkingApplicationId/renewal-intent" $renewalIntentBody $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($renewalIntent.code -ne 200 -or $renewalIntent.data.status -ne 'created' -or $renewalIntent.data.paymentStatus -ne 'unpaid') { throw "Static parking renewal intent failed: $($renewalIntent | ConvertTo-Json -Compress)" }
  $renewalDuplicate = Invoke-Json POST "$backend/api/v1/hosting/static-parking/applications/$publicParkingApplicationId/renewal-intent" $renewalIntentBody $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($renewalDuplicate.code -ne 200 -or [long]$renewalDuplicate.data.id -ne [long]$renewalIntent.data.id) { throw "Static parking renewal idempotency failed: $($renewalDuplicate | ConvertTo-Json -Compress)" }
  $customerSession.Headers.Remove('idempotency-key')
  Write-Output "STATIC_PARKING_PUBLIC_READ_PASS packageId=$parkingPackageId plansCode=$($parkingPlans.code) applicationsCode=$($parkingApplications.code) quoteCode=$($parkingQuote.code) rejectCode=$($parkingBadQuote.code) intentCode=$($renewalIntent.code) duplicateCode=$($renewalDuplicate.code)"
  $tourList = Invoke-Json GET "$backend/api/v1/tours" $null $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($tourList.code -ne 200 -or @($tourList.data | Where-Object { [long]$_.id -eq $tourProductId }).Count -ne 1) { throw "Tour list failed: $($tourList | ConvertTo-Json -Compress)" }
  $tourBatches = Invoke-Json GET "$backend/api/v1/tours/$tourProductId/batches" $null $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($tourBatches.code -ne 200 -or @($tourBatches.data).Count -ne 1) { throw "Tour batches failed: $($tourBatches | ConvertTo-Json -Compress)" }
  $tourKey = "http-tour-$((New-Guid).Guid)"
  $tourBody = @{tourId=$tourProductId;adults=2;children=0;serviceDate=$tourDate;amountSnapshot=$complexTourAmount;insurancePlanId=$tourInsuranceId;additionalServices=@(@{id=$tourServiceId;quantity=2});idempotencyKey=$tourKey}
  $tourOrder = Invoke-Json POST "$backend/api/v1/tours/bookings" $tourBody $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($tourOrder.code -ne 200 -or $null -eq $tourOrder.data.id) { throw "Tour booking create failed: $($tourOrder | ConvertTo-Json -Compress)" }
  $tourOrderId = [long]$tourOrder.data.id
  $tourDuplicate = Invoke-Json POST "$backend/api/v1/tours/bookings" $tourBody $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($tourDuplicate.code -ne 200 -or [long]$tourDuplicate.data.id -ne $tourOrderId) { throw "Tour booking idempotency failed: $($tourDuplicate | ConvertTo-Json -Compress)" }
  $tourBadAmount = $tourBody.Clone(); $tourBadAmount.idempotencyKey = "http-tour-bad-$((New-Guid).Guid)"; $tourBadAmount.amountSnapshot = $complexTourAmount + 1
  $tourRejected = Invoke-Json POST "$backend/api/v1/tours/bookings" $tourBadAmount $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($tourRejected.code -eq 200) { throw "Tour amount snapshot mismatch was accepted: $($tourRejected | ConvertTo-Json -Compress)" }
  $tourCancel = Invoke-Json POST "$backend/api/v1/tours/bookings/$($tourOrder.data.orderNo)/cancel" $null $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($tourCancel.code -ne 200) { throw "Tour booking cancel failed: $($tourCancel | ConvertTo-Json -Compress)" }
  $tourAfter = Invoke-Json GET "$backend/api/v1/tours/$tourProductId/batches" $null $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($tourAfter.code -ne 200 -or [int]$tourAfter.data[0].currentPeople -ne 0) { throw "Tour availability release failed: $($tourAfter | ConvertTo-Json -Compress)" }
  $tourSnapshots = Invoke-Json GET "$backend/api/v1/tours/bookings/$($tourOrder.data.orderNo)" $null $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($tourSnapshots.code -ne 200) { throw "Tour complex booking detail failed: $($tourSnapshots | ConvertTo-Json -Compress)" }
  Write-Output "TOUR_COMPLEX_FEE_HTTP_CLOSURE_PASS productId=$tourProductId orderId=$tourOrderId amount=$complexTourAmount listCode=$($tourList.code) duplicateCode=$($tourDuplicate.code) rejectCode=$($tourRejected.code) cancelCode=$($tourCancel.code) released=1"
  $campsiteList = Invoke-Json GET "$backend/api/v1/campsites" $null $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($campsiteList.code -ne 200 -or @($campsiteList.data | Where-Object { [long]$_.id -eq $campsiteProductId }).Count -ne 1) { throw "Campsite list failed: $($campsiteList | ConvertTo-Json -Compress)" }
  $campsiteDetail = Invoke-Json GET "$backend/api/v1/campsites/$campsiteProductId" $null $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($campsiteDetail.code -ne 200 -or [long]$campsiteDetail.data.id -ne $campsiteProductId) { throw "Campsite detail failed: $($campsiteDetail | ConvertTo-Json -Compress)" }
  $campsiteKey = "http-campsite-$((New-Guid).Guid)"
  $campsiteBody = @{campsiteId=$campsiteProductId;checkInDate=$campsiteCheckIn;checkOutDate=$campsiteCheckOut;guests=2;amountSnapshot=$complexCampsiteAmount;insurancePlanId=$campsiteInsuranceId;additionalServices=@(@{id=$campsiteServiceId;quantity=1});idempotencyKey=$campsiteKey}
  $campsiteOrder = Invoke-Json POST "$backend/api/v1/campsites/bookings" $campsiteBody $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($campsiteOrder.code -ne 200 -or $null -eq $campsiteOrder.data.id) { throw "Campsite booking create failed: $($campsiteOrder | ConvertTo-Json -Compress)" }
  $campsiteOrderId = [long]$campsiteOrder.data.id
  $campsiteDuplicate = Invoke-Json POST "$backend/api/v1/campsites/bookings" $campsiteBody $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($campsiteDuplicate.code -ne 200 -or [long]$campsiteDuplicate.data.id -ne $campsiteOrderId) { throw "Campsite booking idempotency failed: $($campsiteDuplicate | ConvertTo-Json -Compress)" }
  $campsiteBadAmount = $campsiteBody.Clone(); $campsiteBadAmount.idempotencyKey = "http-campsite-bad-$((New-Guid).Guid)"; $campsiteBadAmount.amountSnapshot = $complexCampsiteAmount + 1
  $campsiteRejected = Invoke-Json POST "$backend/api/v1/campsites/bookings" $campsiteBadAmount $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($campsiteRejected.code -eq 200) { throw "Campsite amount snapshot mismatch was accepted: $($campsiteRejected | ConvertTo-Json -Compress)" }
  $campsiteCancel = Invoke-Json POST "$backend/api/v1/campsites/bookings/$($campsiteOrder.data.orderNo)/cancel" $null $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($campsiteCancel.code -ne 200) { throw "Campsite booking cancel failed: $($campsiteCancel | ConvertTo-Json -Compress)" }
  $campsiteDetailAfter = Invoke-Json GET "$backend/api/v1/campsites/$campsiteProductId" $null $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($campsiteDetailAfter.code -ne 200) { throw "Campsite complex booking detail failed: $($campsiteDetailAfter | ConvertTo-Json -Compress)" }
  Write-Output "CAMPSITE_COMPLEX_FEE_HTTP_CLOSURE_PASS productId=$campsiteProductId orderId=$campsiteOrderId amount=$complexCampsiteAmount listCode=$($campsiteList.code) duplicateCode=$($campsiteDuplicate.code) rejectCode=$($campsiteRejected.code) cancelCode=$($campsiteCancel.code) released=1"
  $crowdfundingList = Invoke-Json GET "$backend/api/v1/crowdfunding/projects" $null $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($crowdfundingList.code -ne 200 -or @($crowdfundingList.data | Where-Object { [long]$_.id -eq $crowdfundingProjectId }).Count -ne 1) { throw "Crowdfunding project list failed: $($crowdfundingList | ConvertTo-Json -Compress)" }
  $crowdfundingKey = "http-crowdfunding-$((New-Guid).Guid)"
  $crowdfundingBody = @{projectId=$crowdfundingProjectId;shareCount=2;contactName='HTTP测试客户';contactPhone='13900000000';note='隔离认购';riskDisclosureVersion='crowdfunding-risk-v1';riskConfirmed=$true;riskConfirmText='我已阅读并理解众筹风险揭示';clientRequestId=$crowdfundingKey}
  $crowdfundingOrder = Invoke-Json POST "$backend/api/v1/crowdfunding/participate" $crowdfundingBody $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($crowdfundingOrder.code -ne 200 -or $null -eq $crowdfundingOrder.data.id) { throw "Crowdfunding participation failed: $($crowdfundingOrder | ConvertTo-Json -Compress)" }
  $crowdfundingDuplicate = Invoke-Json POST "$backend/api/v1/crowdfunding/participate" $crowdfundingBody $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($crowdfundingDuplicate.code -ne 200 -or [long]$crowdfundingDuplicate.data.id -ne [long]$crowdfundingOrder.data.id) { throw "Crowdfunding idempotency failed: $($crowdfundingDuplicate | ConvertTo-Json -Compress)" }
  $crowdfundingBadRisk = $crowdfundingBody.Clone(); $crowdfundingBadRisk.clientRequestId = "http-crowdfunding-bad-$((New-Guid).Guid)"; $crowdfundingBadRisk.riskConfirmText = '不同意'
  $crowdfundingRejected = Invoke-Json POST "$backend/api/v1/crowdfunding/participate" $crowdfundingBadRisk $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($crowdfundingRejected.code -eq 200) { throw "Crowdfunding invalid risk confirmation was accepted: $($crowdfundingRejected | ConvertTo-Json -Compress)" }
  Write-Output "CROWDFUNDING_HTTP_CLOSURE_PASS projectId=$crowdfundingProjectId subscriptionId=$($crowdfundingOrder.data.id) listCode=$($crowdfundingList.code) duplicateCode=$($crowdfundingDuplicate.code) rejectCode=$($crowdfundingRejected.code) amount=$($crowdfundingSharePrice * 2)"
  $withdrawalKey = "http-withdrawal-$((New-Guid).Guid)"
  $session.Headers['idempotency-key'] = $withdrawalKey
  $withdrawalBody = @{amount=100.00;method='bank_card';account='****1234'}
  $withdrawal = Invoke-Json POST "$backend/api/v1/crowdfunding/withdraw" $withdrawalBody $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($withdrawal.code -ne 200 -or $null -eq $withdrawal.data.id) { throw "Crowdfunding withdrawal failed: $($withdrawal | ConvertTo-Json -Compress)" }
  $withdrawalDuplicate = Invoke-Json POST "$backend/api/v1/crowdfunding/withdraw" $withdrawalBody $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($withdrawalDuplicate.code -ne 200 -or [long]$withdrawalDuplicate.data.id -ne [long]$withdrawal.data.id) { throw "Crowdfunding withdrawal idempotency failed: $($withdrawalDuplicate | ConvertTo-Json -Compress)" }
  & "$javaHome\bin\java.exe" -cp "$classDir;$jar" VerifyCrowdfundingWithdrawalHttpDatabase $MysqlHost $MysqlPort $db $MysqlUser $MysqlPassword $withdrawalKey
  if ($LASTEXITCODE -ne 0) { throw 'Crowdfunding withdrawal database verification failed.' }
  Write-Output "CROWDFUNDING_WITHDRAWAL_IDEMPOTENCY_HTTP_CLOSURE_PASS withdrawalId=$($withdrawal.data.id) duplicateId=$($withdrawalDuplicate.data.id)"
  $selfUseStart = (Get-Date).Date.AddDays(180).ToString('yyyy-MM-dd')
  $selfUseEnd = (Get-Date).Date.AddDays(181).ToString('yyyy-MM-dd')
  $selfUse = Invoke-Json POST "$backend/api/v1/hosting/self-use" @{applicationId=$hostingApplicationId;vehicleId=$hostingVehicleId;startDate=$selfUseStart;endDate=$selfUseEnd} $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($selfUse.code -ne 200 -or $null -eq $selfUse.data.id) { throw "Hosting self-use create failed: $($selfUse | ConvertTo-Json -Compress)" }
  $selfUseId = [long]$selfUse.data.id
  $selfUseCalendar = Invoke-Json GET "$backend/api/v1/hosting/self-use?applicationId=$hostingApplicationId" $null $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($selfUseCalendar.code -ne 200 -or @($selfUseCalendar.data).Count -ne 1) { throw "Hosting self-use list failed: $($selfUseCalendar | ConvertTo-Json -Compress)" }
  $selfUseCancel = Invoke-Json POST "$backend/api/v1/hosting/self-use/$selfUseId/cancel?applicationId=$hostingApplicationId" $null $customerSession | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($selfUseCancel.code -ne 200) { throw "Hosting self-use cancellation failed: $($selfUseCancel | ConvertTo-Json -Compress)" }
  $selfUseReleased = Invoke-Json GET "$backend/api/admin/v1/vehicles/$hostingVehicleId/calendar?fromDate=$selfUseStart&toDate=$selfUseEnd&status=active" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  $remainingSelfUseLock = @($selfUseReleased.data) | Where-Object { $_.sourceType -eq 'hosting_self_use' -and [long]$_.sourceId -eq $selfUseId }
  if ($selfUseReleased.code -ne 200 -or @($remainingSelfUseLock).Count -ne 0) { throw "Hosting self-use calendar release failed: $($selfUseReleased | ConvertTo-Json -Compress)" }
  Write-Output "HOSTING_SELF_USE_HTTP_CLOSURE_PASS applicationId=$hostingApplicationId bookingId=$selfUseId createCode=$($selfUse.code) cancelCode=$($selfUseCancel.code) released=1"

  $publicStart = (Get-Date).Date.AddDays(240).ToString('yyyy-MM-dd')
  $publicEnd = (Get-Date).Date.AddDays(242).ToString('yyyy-MM-dd')
  $publicList = Invoke-Json GET "$backend/api/v1/vehicles?storeId=1&startDate=$publicStart&endDate=$publicEnd&page=1&pageSize=20" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($publicList.code -ne 0 -or @($publicList.data.list).Count -lt 1) { throw "Vehicle public list failed: $($publicList | ConvertTo-Json -Compress)" }
  $publicDetail = Invoke-Json GET "$backend/api/v1/vehicles/vehicle-5" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($publicDetail.code -ne 0 -or $publicDetail.data.id -ne 'vehicle-5' -or $publicDetail.data.richContent.schema -ne 'daodaorv.rich-content') { throw "Vehicle public detail failed: $($publicDetail | ConvertTo-Json -Compress)" }
  $favoriteOn = Invoke-Json POST "$backend/api/v1/vehicles/vehicle-5/favorite" @{} $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($favoriteOn.code -ne 0 -or $favoriteOn.data.favorited -ne $true) { throw "Vehicle favorite enable failed: $($favoriteOn | ConvertTo-Json -Compress)" }
  $favoriteOff = Invoke-Json POST "$backend/api/v1/vehicles/vehicle-5/favorite" @{} $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($favoriteOff.code -ne 0 -or $favoriteOff.data.favorited -ne $false) { throw "Vehicle favorite disable failed: $($favoriteOff | ConvertTo-Json -Compress)" }
  $lock = Invoke-Json POST "$backend/api/v1/vehicles/lock" @{vehicleId='vehicle-5';orderNo='HTTP_VEHICLE_LOCK';startDate=$publicStart;endDate=$publicEnd} $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($lock.code -ne 0 -or [string]::IsNullOrWhiteSpace([string]$lock.data.lockId)) { throw "Vehicle inventory lock failed: $($lock | ConvertTo-Json -Compress)" }
  $unlock = Invoke-Json POST "$backend/api/v1/vehicles/unlock" @{lockId=$lock.data.lockId} $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($unlock.code -ne 0 -or $unlock.data.unlocked -ne $true) { throw "Vehicle inventory unlock failed: $($unlock | ConvertTo-Json -Compress)" }
  Write-Output "VEHICLE_PUBLIC_HTTP_CLOSURE_PASS publicCode=vehicle-5 listCode=$($publicList.code) detailCode=$($publicDetail.code) favoriteCode=$($favoriteOn.code) lockCode=$($lock.code) unlockCode=$($unlock.code)"

  $fulfillmentKey = "http-fulfillment-$((New-Guid).Guid)"
  $fulfillmentBody = $orderBody.Clone(); $fulfillmentBody.idempotencyKey = $fulfillmentKey
  $fulfillment = Invoke-Json POST "$backend/api/admin/v1/rental-orders" $fulfillmentBody $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($fulfillment.code -ne 200 -or $null -eq $fulfillment.data.id) { throw "Fulfillment order create failed: $($fulfillment | ConvertTo-Json -Compress)" }
  $fulfillmentOrderId = [long]$fulfillment.data.id
  $confirmed = Invoke-Json POST "$backend/api/admin/v1/rental-orders/$fulfillmentOrderId/confirm" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($confirmed.code -ne 200 -or $null -eq $confirmed.data.id) { throw "Rental order confirm failed: $($confirmed | ConvertTo-Json -Compress)" }
  $pickupTaskId = [long]$confirmed.data.id
  $claimed = Invoke-Json POST "$backend/api/admin/v1/fulfillment-tasks/$pickupTaskId/claim" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($claimed.code -ne 200) { throw "Pickup task claim failed: $($claimed | ConvertTo-Json -Compress)" }
  $started = Invoke-Json POST "$backend/api/admin/v1/fulfillment-tasks/$pickupTaskId/start" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($started.code -ne 200) { throw "Pickup task start failed: $($started | ConvertTo-Json -Compress)" }
  $pickup = Invoke-Json POST "$backend/api/admin/v1/fulfillment-tasks/$pickupTaskId/pickup-record" @{taskId=$pickupTaskId;customerConfirmed=$true;odometer=100;vehicleCondition='vehicle condition normal';fuelLevel=80;notes='HTTP pickup acceptance'} $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($pickup.code -ne 200 -or $null -eq $pickup.data.returnTask.id) { throw "Pickup record failed: $($pickup | ConvertTo-Json -Compress)" }
  $returnTaskId = [long]$pickup.data.returnTask.id
  $returnClaim = Invoke-Json POST "$backend/api/admin/v1/fulfillment-tasks/$returnTaskId/claim" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($returnClaim.code -ne 200) { throw "Return task claim failed: $($returnClaim | ConvertTo-Json -Compress)" }
  $returnStart = Invoke-Json POST "$backend/api/admin/v1/fulfillment-tasks/$returnTaskId/start" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($returnStart.code -ne 200) { throw "Return task start failed: $($returnStart | ConvertTo-Json -Compress)" }
  $returnRecord = Invoke-Json POST "$backend/api/admin/v1/fulfillment-tasks/$returnTaskId/return-record" @{taskId=$returnTaskId;customerConfirmed=$true;odometer=260;vehicleCondition='return condition normal';fuelLevel=60;notes='HTTP return handover'} $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($returnRecord.code -ne 200) { throw "Return record failed: $($returnRecord | ConvertTo-Json -Compress)" }
  $acceptance = Invoke-Json POST "$backend/api/admin/v1/fulfillment-tasks/$returnTaskId/acceptance" @{taskId=$returnTaskId;result='passed';customerConfirmed=$true;vehicleCondition='acceptance passed';exceptionSummary=$null;notes='HTTP fulfillment acceptance'} $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($acceptance.code -ne 200) { throw "Fulfillment acceptance failed: $($acceptance | ConvertTo-Json -Compress)" }
  & "$javaHome\bin\java.exe" -cp "$classDir;$jar" VerifyFulfillmentHttpDatabase $MysqlHost $MysqlPort $db $MysqlUser $MysqlPassword $fulfillmentOrderId $pickupTaskId $returnTaskId
  if ($LASTEXITCODE -ne 0) { throw 'Fulfillment durable database verification failed.' }
  Write-Output "FULFILLMENT_HTTP_CLOSURE_PASS orderId=$fulfillmentOrderId pickupTaskId=$pickupTaskId returnTaskId=$returnTaskId confirmCode=$($confirmed.code) pickupCode=$($pickup.code) returnCode=$($returnRecord.code) acceptanceCode=$($acceptance.code)"

  $parkingStart = (Get-Date).Date.AddDays(90).ToString('yyyy-MM-dd')
  $parkingEnd = (Get-Date).Date.AddDays(120).ToString('yyyy-MM-dd')
  $parking = Invoke-Json POST "$backend/api/admin/v1/static-parking" @{customerId=$parkingCustomerId;vehicleId=$parkingVehicleId;packageId=$parkingPackageId;startDate=$parkingStart;endDate=$parkingEnd;amountSnapshot=100.00} $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($parking.code -ne 200 -or $null -eq $parking.data.id) { throw "Static parking create failed: $($parking | ConvertTo-Json -Compress)" }
  $parkingId = [long]$parking.data.id
  foreach ($nextStatus in @('approved','entered','active')) {
    $transition = Invoke-Json POST "$backend/api/admin/v1/static-parking/$parkingId/status?status=$nextStatus" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
    if ($transition.code -ne 200) { throw "Static parking status $nextStatus failed: $($transition | ConvertTo-Json -Compress)" }
  }
  $parkingCalendar = Invoke-Json GET "$backend/api/admin/v1/vehicles/$parkingVehicleId/calendar?fromDate=$parkingStart&toDate=$parkingEnd&status=active" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  $parkingLock = @($parkingCalendar.data) | Where-Object { [long]$_.sourceId -eq $parkingId -and $_.sourceType -eq 'static_parking' }
  if ($parkingCalendar.code -ne 200 -or @($parkingLock).Count -ne 1) { throw "Static parking calendar lock not found: $($parkingCalendar | ConvertTo-Json -Compress)" }
  $parkingCancel = Invoke-Json POST "$backend/api/admin/v1/static-parking/$parkingId/status?status=cancelled" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  if ($parkingCancel.code -ne 200) { throw "Static parking cancellation failed: $($parkingCancel | ConvertTo-Json -Compress)" }
  $parkingReleased = Invoke-Json GET "$backend/api/admin/v1/vehicles/$parkingVehicleId/calendar?fromDate=$parkingStart&toDate=$parkingEnd&status=active" $null $session | Select-Object -ExpandProperty Content | ConvertFrom-Json
  $remainingParkingLock = @($parkingReleased.data) | Where-Object { [long]$_.sourceId -eq $parkingId -and $_.sourceType -eq 'static_parking' }
  if ($parkingReleased.code -ne 200 -or @($remainingParkingLock).Count -ne 0) { throw "Static parking calendar release failed: $($parkingReleased | ConvertTo-Json -Compress)" }
  Write-Output "STATIC_PARKING_HTTP_CLOSURE_PASS applicationId=$parkingId vehicleId=$parkingVehicleId createCode=$($parking.code) cancelCode=$($parkingCancel.code) released=1"
} finally {
  if ($process) { Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue }
  try { & "$javaHome\bin\java.exe" -cp "$classDir;$jar" DropMysqlDatabase $MysqlHost $MysqlPort $db $MysqlUser $MysqlPassword | Out-Null } catch {}
  if (Test-Path $classDir) { Remove-Item -LiteralPath $classDir -Recurse -Force }
}
