#requires -Version 7.0
param([switch]$Remote,[string]$RoutingCsv)
$ErrorActionPreference='Stop'
$root=(Resolve-Path "$PSScriptRoot/../../..").Path
$issues=@(); $unknown=@()
function Get-Quantile($Items, $P) {
    $values=@($Items | Where-Object { $null -ne $_ } | Sort-Object)
    if (!$values.Count) {return '未知'}
    if ($P -eq 0.5 -and $values.Count % 2 -eq 0) {return ($values[$values.Count/2-1]+$values[$values.Count/2])/2}
    return $values[[math]::Ceiling($values.Count*$P)-1]
}
function Get-ReadOnlyGitHubData([string[]]$Arguments) {
    $text=gh @Arguments --repo daodaorv/daodao-rv-workspace 2>$null
    if ($LASTEXITCODE) {throw 'GitHub 查询失败'}
    $text | ConvertFrom-Json
}
if($RoutingCsv){$RoutingCsv=$ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($RoutingCsv)}
Push-Location $root
try {
    $head=git rev-parse HEAD
    if ($LASTEXITCODE) {throw '无法定位仓库'}
    "HEAD $head"
    $scripts=(Get-Content package.json -Raw|ConvertFrom-Json).scripts.PSObject.Properties.Name
    foreach ($file in 'AGENTS.md','docs/Codex项目协作手册.md','docs/development-environment.md','.agents/skills/daodaorv-workflow/SKILL.md','.agents/skills/daodaorv-verify/SKILL.md','.agents/skills/daodaorv-acceptance/SKILL.md') {
        $text=Get-Content $file -Raw
        foreach ($match in [regex]::Matches($text,'\bnpm(?:\.cmd)? run ([a-zA-Z0-9:_-]+)(?![\w:-])(?! --prefix)')) {
            if ($match.Groups[1].Value -notin $scripts) {$issues+="$file 缺少脚本 $($match.Groups[1].Value)"}
        }
        foreach ($link in [regex]::Matches($text,'\]\(([^)#]+\.md)(?:#[^)]*)?\)')) {
            $path=$link.Groups[1].Value
            if ($path -notmatch '^(?:[a-z]+:|[/\\])' -and !(Test-Path -LiteralPath (Join-Path (Split-Path (Resolve-Path $file)) $path))) {$issues+="$file 失效链接 $path"}
        }
    }
    foreach ($name in 'daodaorv-workflow','daodaorv-verify','daodaorv-acceptance','gh-fix-ci') {
        if (!(Test-Path ".agents/skills/$name/SKILL.md")) {$issues+="缺少技能 $name"}
    }
    foreach ($cmd in 'node','npm','gh','orca','gemini') {"$cmd 入口可见 $(!!(Get-Command $cmd -ErrorAction SilentlyContinue))"}
    if(Get-Command codex.cmd -ErrorAction SilentlyContinue){
        try {
            $mcp=codex.cmd mcp list --json 2>$null | ConvertFrom-Json
            if ($LASTEXITCODE) {throw 'MCP'}
            "CLI 已启用 MCP 数 $(@($mcp|Where-Object enabled).Count)，文档 MCP 已启用 $(!!($mcp|Where-Object {$_.name -eq 'openaiDeveloperDocs' -and $_.enabled}))，会话可调用性另验"
        } catch {$unknown+='Codex CLI 的 MCP 配置待核验'}
    } else {'MCP 配置待核验'}
    if(Test-Path admin-console/dist){$files=Get-ChildItem admin-console/dist -File -Recurse; "本地 PC 字节 $(($files|Measure-Object Length -Sum).Sum)，最新文件 $(($files.LastWriteTime|Sort-Object|Select-Object -Last 1))，版本待核对"}
    if($RoutingCsv){
        if(!(Test-Path -LiteralPath $RoutingCsv)){$unknown+='统计表不可用'}else{
            $rows=@(Import-Csv -LiteralPath $RoutingCsv|Where-Object { $_.原事项 -and $_.任务类型 }|Group-Object 原事项|ForEach-Object {$_.Group[-1]})
            "任务累计样本 $($rows.Count)"
            foreach($g in ($rows|Group-Object 任务类型)){
                $a=@($g.Group|Where-Object 首次验收通过否 -in '是','否');$b=@($a|Where-Object 首次验收通过否 -eq '是')
                $times=@($g.Group.总分钟|Where-Object {$_ -match '^\d+(\.\d+)?$'}|ForEach-Object {[double]$_})
                $rework=@($g.Group.返工次数|ForEach-Object {
                    $count=0
                    if ($_ -match '^\d+$' -and [int]::TryParse($_,[ref]$count)) {$count}
                })
                "$($g.Name) 总样本 $($g.Count) 首过 $(if($a.Count){"$($b.Count)/$($a.Count)"}else{"未知"}) 有效返工合计 $(if($rework.Count){($rework|Measure-Object -Sum).Sum}else{"未知"}) 有效返工样本 $($rework.Count)/$($g.Count) 分钟中位数 $(Get-Quantile $times 0.5) n=$($times.Count)"
                foreach($unit in ($g.Group|Where-Object {$_.单位 -and $_.费用或积分 -match '^\d+(\.\d+)?$'}|Group-Object 单位)){"费用 $($unit.Name) $(($unit.Group|Measure-Object 费用或积分 -Sum).Sum) n=$($unit.Count)"}
            }
        }
    }
    if($Remote){
        try{
            $prs=@(Get-ReadOnlyGitHubData @('pr','list','--limit','100','--json','number,headRefOid,statusCheckRollup'))
            "开放 PR 数 $($prs.Count)（上限 100）"
            if($prs.Count -eq 100){"开放 PR 已达上限，仅显示返回样本"}
            foreach($pr in $prs){
                "PR #$($pr.number) $($pr.headRefOid)"
                foreach($c in $pr.statusCheckRollup){
                    $checkId=if($c.detailsUrl -match '/actions/runs/(\d+)/job/(\d+)(?:[/?#]|$)') {"运行 $($Matches[1]) 检查 $($Matches[2])"} else {'运行与检查编号未知'}
                    "检查 $($c.name ?? $c.context) $($c.conclusion ?? $c.state) $($c.status) $checkId"
                }
            }
            $since=[datetime]::UtcNow.AddDays(-7).ToString('yyyy-MM-ddTHH:mm:ssZ')
            $runs=@(Get-ReadOnlyGitHubData @('run','list','--created',">=$since",'--limit','100','--json','databaseId,workflowDatabaseId,workflowName,headSha,attempt,status,conclusion,createdAt,updatedAt'))
            "近七天运行 $($runs.Count)（上限 100）";if($runs.Count -eq 100){"已达上限，仅统计返回样本"}
            foreach($w in ($runs|Group-Object workflowDatabaseId)){
                $secs=@($w.Group|Where-Object conclusion -eq success|ForEach-Object {[math]::Round(([datetimeoffset]$_.updatedAt-[datetimeoffset]$_.createdAt).TotalSeconds)})
                "$($w.Group[0].workflowName) 工作流 $($w.Name) 成功 n=$($secs.Count) p90秒 $(Get-Quantile $secs 0.9)"
                foreach($run in $w.Group){
                    "运行 $($run.databaseId) 尝试 $($run.attempt) $($run.headSha) $($run.status) $($run.conclusion)"
                    try {
                        $detail=Get-ReadOnlyGitHubData @('run','view',"$($run.databaseId)",'--attempt',"$($run.attempt)",'--json','databaseId,headSha,attempt,jobs')
                        if ($detail.databaseId -ne $run.databaseId -or $detail.headSha -ne $run.headSha -or $detail.attempt -ne $run.attempt) {throw '运行身份变化'}
                        foreach($job in $detail.jobs){
                            "运行 $($run.databaseId) 尝试 $($run.attempt) 检查 $($job.databaseId) $($job.name) $($job.status) $($job.conclusion)"
                        }
                    } catch {$unknown+="运行 $($run.databaseId) 尝试 $($run.attempt) 的检查待核验"}
                }
            }
        }catch{$unknown+='GitHub 读取或统计失败，请核对授权和 gh 版本'}
    }
    $issues;$unknown
    if($issues.Count){exit 1}; if($unknown.Count){exit 2}
}finally{Pop-Location}
