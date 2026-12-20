[CmdletBinding()]
param(
    [ValidateSet('Validate', 'Identity', 'PlanHosting', 'PlanBackendCors', 'InspectChangeSet', 'ApplyChangeSet', 'GetConfig', 'Build', 'Release', 'Verify', 'Rollback')]
    [string] $Action = 'Validate',
    [string] $Profile = 'bookmate',
    [string] $Region = 'ap-south-1',
    [ValidatePattern('^[a-zA-Z][a-zA-Z0-9-]{0,63}$')]
    [string] $HostingStack = 'bookmate-web',
    [ValidatePattern('^[a-zA-Z][a-zA-Z0-9-]{0,63}$')]
    [string] $BackendStack = 'bookmate-dev',
    [ValidatePattern('^\d{12}$')]
    [string] $ExpectedAccountId,
    [string] $ChangeSetArn,
    [switch] $ApproveCorsPermissionChanges,
    [string] $BackendArtifactBucket,
    [string] $IndexVersionId
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$template = Join-Path $repo 'infrastructure/hosting.yaml'
$dist = Join-Path $repo 'dist'
$awsContext = @('--region', $Region, '--no-cli-pager', '--no-cli-auto-prompt')
if ($Profile) { $awsContext += @('--profile', $Profile) }

function Invoke-AwsJson {
    param([Parameter(Mandatory)][string[]] $Arguments)
    $result = & aws @Arguments @awsContext --output json
    if ($LASTEXITCODE -ne 0) { throw "AWS CLI failed: $($Arguments[0..1] -join ' ')." }
    if ($result) { return ConvertFrom-Json -InputObject ($result -join "`n") }
}

function Get-Stack {
    param([string] $Name)
    (Invoke-AwsJson -Arguments @('cloudformation', 'describe-stacks', '--stack-name', $Name)).Stacks[0]
}

function Get-Outputs {
    param([string] $Name)
    $outputs = @{}
    foreach ($item in (Get-Stack $Name).Outputs) { $outputs.Add($item.OutputKey, $item.OutputValue) }
    return $outputs
}

function Get-BackendConfig {
    $values = Get-Outputs $BackendStack
    $regionRegex = [regex]::Escape($Region)
    if ($values.AwsRegion -cne $Region -or
        $values.ApiBaseUrl -cnotmatch "^https://[a-z0-9]+\.execute-api\.$regionRegex\.amazonaws\.com/[a-z][a-z0-9-]{0,19}$" -or
        $values.WebSocketUrl -cnotmatch "^wss://[a-z0-9]+\.execute-api\.$regionRegex\.amazonaws\.com/[a-z][a-z0-9-]{0,19}$" -or
        $values.CognitoUserPoolId -cnotmatch "^${regionRegex}_[A-Za-z0-9]+$" -or
        $values.CognitoClientId -cnotmatch '^[a-z0-9]{5,128}$') {
        throw "Missing or unexpected backend public outputs for $BackendStack in $Region."
    }
    [ordered]@{
        VITE_API_BASE_URL = $values.ApiBaseUrl
        VITE_AWS_REGION = $values.AwsRegion
        VITE_COGNITO_USER_POOL_ID = $values.CognitoUserPoolId
        VITE_COGNITO_CLIENT_ID = $values.CognitoClientId
        VITE_WS_URL = $values.WebSocketUrl
    }
}

function Get-HostingConfig {
    $values = Get-Outputs $HostingStack
    if ($values.FrontendUrl -cnotmatch '^https://[a-z0-9]+\.cloudfront\.net$' -or
        $values.FrontendBucketName -cnotmatch '^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$' -or
        $values.FrontendBucketDomain -cne "$($values.FrontendBucketName).s3.$Region.amazonaws.com" -or
        $values.FrontendDistributionId -cnotmatch '^[A-Z0-9]+$') {
        throw "Missing or unexpected frontend hosting outputs for $HostingStack."
    }
    return $values
}

function Get-Origins {
    param($Stack = (Get-Stack $BackendStack))
    $found = @($Stack.Parameters | Where-Object ParameterKey -CEQ 'AllowedOrigins')
    if ($found.Count -ne 1) { throw 'The backend must have one AllowedOrigins parameter.' }
    $origins = @()
    foreach ($value in ($found[0].ParameterValue -split ',')) {
        $origin = $value.Trim()
        if ($origin -cnotmatch '^https?://[a-zA-Z0-9.-]+(:[0-9]{1,5})?$') { throw 'The existing origins contain an invalid value.' }
        $origins += $origin
    }
    return $origins
}

function Get-LiveHttpApiOrigins {
    $api = Invoke-AwsJson -Arguments @('cloudformation', 'describe-stack-resource', '--stack-name', $BackendStack, '--logical-resource-id', 'HttpApi')
    $resource = $api.StackResourceDetail
    if ($resource.ResourceType -cne 'AWS::ApiGatewayV2::Api' -or $resource.PhysicalResourceId -cnotmatch '^[a-z0-9]+$') {
        throw 'The backend HTTP API physical ID could not be verified.'
    }
    $httpConfig = Invoke-AwsJson -Arguments @('apigatewayv2', 'get-api', '--api-id', $resource.PhysicalResourceId)
    if ($httpConfig.ProtocolType -cne 'HTTP') { throw 'The backend HttpApi resource is not an HTTP API.' }
    if ($httpConfig.PSObject.Properties['CorsConfiguration'] -and $httpConfig.CorsConfiguration -and
        $httpConfig.CorsConfiguration.PSObject.Properties['AllowOrigins']) { return $httpConfig.CorsConfiguration.AllowOrigins }
}

function New-CorsTemplateUrl {
    param([hashtable] $Hosting, [object] $Stack)
    $bucket = $BackendArtifactBucket
    if (-not $bucket) { $bucket = (Get-Outputs 'aws-sam-cli-managed-default').SourceBucket }
    $mediaBucket = @($Stack.Outputs | Where-Object OutputKey -CEQ 'BookImagesBucketName')
    if ($bucket -cnotmatch '^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$' -or $bucket -ceq $Hosting.FrontendBucketName -or
        $mediaBucket.Count -ne 1 -or $bucket -ceq $mediaBucket[0].OutputValue) {
        throw 'Use an existing private backend SAM artifact bucket, separate from the frontend and media buckets.'
    }
    Invoke-AwsJson -Arguments @('s3api', 'head-bucket', '--bucket', $bucket, '--expected-bucket-owner', $ExpectedAccountId) | Out-Null

    $deployed = Invoke-AwsJson -Arguments @('cloudformation', 'get-template', '--stack-name', $BackendStack, '--template-stage', 'Original')
    $originalFile = [IO.Path]::GetTempFileName()
    $candidateFile = [IO.Path]::GetTempFileName()
    try {
        $original = $deployed.TemplateBody
        if ($original -isnot [string]) { $original = ConvertTo-Json -InputObject $original -Depth 100 }
        [IO.File]::WriteAllText($originalFile, $original)
        # Normalize the deployed, already packaged SAM input to JSON. Remote CodeUri references stay intact.
        & aws cloudformation package --template-file $originalFile --s3-bucket $bucket --use-json --output-template-file $candidateFile @awsContext | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'Could not normalize the original packaged backend template.' }
        $candidate = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($candidateFile))
        $api = $candidate.Resources.HttpApi
        if ($candidate.Transform -cnotcontains 'AWS::Serverless-2016-10-31' -or $api.Type -cne 'AWS::Serverless::HttpApi' -or
            $api.Properties.CorsConfiguration.AllowOrigins.Ref -cne 'AllowedOrigins') {
            throw 'The deployed original template must contain the SAM HttpApi and its AllowedOrigins reference.'
        }
        if ($api.Properties.PSObject.Properties['DefinitionUri']) { throw 'The deployed HTTP API must use an inline SAM OpenAPI definition.' }
        if (-not $api.Properties.PSObject.Properties['DefinitionBody']) {
            $api.Properties | Add-Member -NotePropertyName DefinitionBody -NotePropertyValue ([pscustomobject]@{
                openapi = '3.0.1'
                info = [pscustomobject]@{ title = @{ Ref = 'AWS::StackName' }; version = '1.0' }
                paths = @{}
            })
        }

        # Force an OpenAPI body change even if the stack parameter already contains the correct origin.
        $revision = [Guid]::NewGuid().ToString('N')
        $api.Properties.DefinitionBody.info | Add-Member -NotePropertyName description -NotePropertyValue @{
            'Fn::Join' = @('', @("Allowed frontend origins ($revision): ", @{ 'Fn::Join' = @(', ', @{ Ref = 'AllowedOrigins' }) }))
        } -Force
        [IO.File]::WriteAllText($candidateFile, (ConvertTo-Json -InputObject $candidate -Depth 100))
        $key = "bookmate-cors/$revision.json"
        Invoke-AwsJson -Arguments @('s3api', 'put-object', '--bucket', $bucket, '--key', $key,
            '--body', $candidateFile, '--expected-bucket-owner', $ExpectedAccountId, '--content-type', 'application/json') | Out-Null
        return "https://$bucket.s3.$Region.amazonaws.com/$key"
    } finally {
        Remove-Item -LiteralPath $originalFile, $candidateFile
    }
}

function Build-Frontend {
    param([System.Collections.IDictionary] $Config)
    $previous = @{}
    Push-Location $repo
    try {
        foreach ($entry in $Config.GetEnumerator()) {
            $previous[$entry.Key] = [Environment]::GetEnvironmentVariable($entry.Key, 'Process')
            [Environment]::SetEnvironmentVariable($entry.Key, $entry.Value, 'Process')
        }
        & pnpm build --mode hosting --emptyOutDir
        if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
    } finally {
        foreach ($key in $previous.Keys) { [Environment]::SetEnvironmentVariable($key, $previous[$key], 'Process') }
        Pop-Location
    }
    $html = Get-Content -Raw -LiteralPath (Join-Path $dist 'index.html')
    Assert-Csp -Html $html -Config $Config
    Get-EntryAsset $html | Out-Null
}

function Get-EntryAsset {
    param([string] $Html)
    if ($Html -cnotmatch 'src="/(assets/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8}\.js)"') { throw 'The shell does not reference a hashed entry bundle.' }
    return $Matches[1]
}

function Assert-Csp {
    param([string] $Html, [System.Collections.IDictionary] $Config)
    $meta = [regex]::Match($Html, '<meta http-equiv="Content-Security-Policy" content="([^"]+)"')
    $csp = [Net.WebUtility]::HtmlDecode($meta.Groups[1].Value)
    $connection = @((($csp -split ';') | ForEach-Object { $_.Trim() } | Where-Object { $_.StartsWith('connect-src ') }) -split ' ')
    $expected = @(
        ([Uri]$Config.VITE_API_BASE_URL).GetLeftPart([UriPartial]::Authority),
        ([Uri]$Config.VITE_WS_URL).GetLeftPart([UriPartial]::Authority),
        "https://cognito-idp.$Region.amazonaws.com",
        "https://*.s3.$Region.amazonaws.com"
    )
    foreach ($destination in $expected) {
        if ($connection -cnotcontains $destination) { throw "The production CSP omits $destination." }
    }
    if ($csp -cnotmatch "script-src 'self'" -or $connection -contains '*') { throw 'The production CSP is too broad.' }
}

function New-ChangeSet {
    param([string] $Stack, [string] $Prefix, [string] $Type, [string[]] $Options)
    $name = "$Prefix-$([DateTime]::UtcNow.ToString('yyyyMMddHHmmss'))-$([Guid]::NewGuid().ToString('N').Substring(0, 8))"
    $change = Invoke-AwsJson -Arguments (@('cloudformation', 'create-change-set', '--stack-name', $Stack,
        '--change-set-name', $name, '--change-set-type', $Type) + $Options)
    $result = & aws cloudformation wait change-set-create-complete --stack-name $Stack --change-set-name $change.Id @awsContext
    $waitCode = $LASTEXITCODE
    if ($result) { Write-Host $result }
    $detail = Invoke-AwsJson -Arguments @('cloudformation', 'describe-change-set', '--stack-name', $Stack, '--change-set-name', $change.Id)
    $reason = if ($detail.PSObject.Properties['StatusReason']) { $detail.StatusReason } else { '' }
    if ($waitCode -ne 0 -and $reason -notmatch "didn't contain changes|No updates are to be performed") {
        throw "Change set creation failed: $reason"
    }
    [pscustomobject]@{ ChangeSetArn = $change.Id; Stack = $Stack; Status = $detail.Status; Reason = $reason; Changes = $detail.Changes }
}

function Get-ChangeSetReview {
    param([object[]] $Changes)
    foreach ($change in $Changes) {
        $resource = $change.ResourceChange
        $replacement = if ($resource.PSObject.Properties['Replacement']) { $resource.Replacement }
        $policyAction = if ($resource.PSObject.Properties['PolicyAction']) { $resource.PolicyAction }
        $details = if ($resource.PSObject.Properties['Details']) { $resource.Details }
        $targets = @(
            foreach ($entry in $details) {
                if ($null -eq $entry -or -not $entry.PSObject.Properties['Target'] -or $null -eq $entry.Target) {
                    [pscustomobject]@{ Attribute = $null }
                    continue
                }
                $source = $entry | Select-Object Evaluation, ChangeSource, CausingEntity
                $entry.Target | Select-Object Attribute, Name, Path, RequiresRecreation, AttributeChangeType,
                    @{Name = 'Evaluation'; Expression = { $source.Evaluation }},
                    @{Name = 'ChangeSource'; Expression = { $source.ChangeSource }},
                    @{Name = 'CausingEntity'; Expression = { $source.CausingEntity }}
            }
        )
        [pscustomobject]@{
            LogicalId = $resource.LogicalResourceId
            Type = $resource.ResourceType
            Action = $resource.Action
            Replacement = $replacement
            PolicyAction = $policyAction
            BlocksApply = $resource.Action -eq 'Remove' -or $replacement -in @('True', 'Conditional') -or $policyAction -like 'ReplaceAnd*'
            Targets = $targets
        }
    }
}

function Test-CorsPermissionChange {
    param($Permission, [object[]] $Review)
    $ruleId = switch -CaseSensitive ($Permission.LogicalId) {
        'AdminFunctionRunOperationsPermission' { 'AdminFunctionRunOperations' }
        'CommunityFunctionEventReminderSweepPermission' { 'CommunityFunctionEventReminderSweep' }
        default { return $false }
    }
    if ($Permission.Type -cne 'AWS::Lambda::Permission' -or $Permission.Action -cne 'Modify' -or
        $Permission.Replacement -cne 'Conditional' -or $Permission.Targets.Count -eq 0) { return $false }

    foreach ($property in $Permission.Targets) {
        if ($property.Attribute -cne 'Properties' -or
            ($property.Name -and $property.Name -cne 'SourceArn') -or
            ($property.Path -and $property.Path -cne '/Properties/SourceArn') -or
            (-not $property.Name -and -not $property.Path) -or
            ($property.AttributeChangeType -and $property.AttributeChangeType -cne 'Modify') -or
            $property.RequiresRecreation -cne 'Always' -or $property.Evaluation -cne 'Dynamic' -or
            $property.ChangeSource -cne 'ResourceAttribute' -or $property.CausingEntity -cne "$ruleId.Arn") { return $false }
    }

    $rules = @($Review | Where-Object { $_.LogicalId -ceq $ruleId })
    return $rules.Count -eq 1 -and $rules[0].Type -ceq 'AWS::Events::Rule' -and $rules[0].Action -ceq 'Modify' -and
        $rules[0].Replacement -ceq 'False' -and -not $rules[0].BlocksApply
}

function Invalidate-Shell {
    param([hashtable] $Hosting)
    $id = $Hosting.FrontendDistributionId
    $job = Invoke-AwsJson -Arguments @('cloudfront', 'create-invalidation', '--distribution-id', $id, '--paths', '/', '/index.html')
    & aws cloudfront wait invalidation-completed --distribution-id $id --id $job.Invalidation.Id @awsContext
    if ($LASTEXITCODE -ne 0) { throw 'CloudFront invalidation did not complete.' }
}

function Assert-HttpStatus {
    param([string] $Uri, [int[]] $Allowed)
    Add-Type -AssemblyName System.Net.Http
    $handler = [Net.Http.HttpClientHandler]::new()
    $handler.AllowAutoRedirect = $false
    $client = [Net.Http.HttpClient]::new($handler)
    try {
        $client.Timeout = [TimeSpan]::FromSeconds(20)
        $response = $client.GetAsync($Uri, [Net.Http.HttpCompletionOption]::ResponseHeadersRead).GetAwaiter().GetResult()
        try { $status = [int]$response.StatusCode } finally { $response.Dispose() }
    } finally {
        $client.Dispose()
    }
    if ($Allowed -notcontains $status) { throw "Unexpected HTTP status $status for $Uri." }
}

function Test-Frontend {
    param([hashtable] $Hosting, [System.Collections.IDictionary] $Config)
    $origin = $Hosting.FrontendUrl
    $homeResponse = Invoke-WebRequest -UseBasicParsing -Uri "$origin/" -TimeoutSec 20
    Assert-Csp -Html $homeResponse.Content -Config $Config
    if ($homeResponse.Headers['Content-Security-Policy'] -notmatch "frame-ancestors 'none'" -or
        $homeResponse.Headers['Strict-Transport-Security'] -notmatch 'max-age=31536000' -or
        $homeResponse.Headers['X-Content-Type-Options'] -ne 'nosniff' -or $homeResponse.Headers['X-Frame-Options'] -ne 'DENY' -or
        $homeResponse.Headers['Referrer-Policy'] -ne 'no-referrer' -or $homeResponse.Headers['Cache-Control'] -notmatch 'no-store') {
        throw 'CloudFront shell headers did not match the release configuration.'
    }
    $asset = Get-EntryAsset $homeResponse.Content
    $route = Invoke-WebRequest -UseBasicParsing -Uri "$origin/marketplace" -TimeoutSec 20
    if ((Get-EntryAsset $route.Content) -cne $asset) { throw 'The SPA deep link served a different entry bundle.' }
    $static = Invoke-WebRequest -UseBasicParsing -Uri "$origin/$asset" -Method Head -TimeoutSec 20
    if ($static.Headers['Cache-Control'] -notmatch 'max-age=31536000.*immutable' -or
        $static.Headers['Content-Type'] -notmatch 'application/javascript|text/javascript') {
        throw 'The hashed entry bundle did not match the cache and MIME configuration.'
    }
    Assert-HttpStatus -Uri "http://$(([Uri]$origin).Host)/" -Allowed @(301, 307, 308)
    Assert-HttpStatus -Uri "https://$($Hosting.FrontendBucketDomain)/index.html" -Allowed @(403)
    Assert-HttpStatus -Uri "$origin/assets/does-not-exist-$([Guid]::NewGuid().ToString('N')).js" -Allowed @(403, 404)

    $health = Invoke-WebRequest -UseBasicParsing -Uri "$($Config.VITE_API_BASE_URL)/health" -Headers @{ Origin = $origin } -TimeoutSec 20
    if ($health.Headers['Access-Control-Allow-Origin'] -cne $origin -or (ConvertFrom-Json $health.Content).status -ne 'ok') {
        throw 'The backend health check or exact HTTP CORS origin failed.'
    }
    $apiPreflight = Invoke-WebRequest -UseBasicParsing -Uri "$($Config.VITE_API_BASE_URL)/me" -Method Options -TimeoutSec 20 -Headers @{
        Origin = $origin
        'Access-Control-Request-Method' = 'GET'
        'Access-Control-Request-Headers' = 'authorization'
    }
    if ($apiPreflight.Headers['Access-Control-Allow-Origin'] -cne $origin -or
        ($apiPreflight.Headers['Access-Control-Allow-Headers'] -join ',') -notmatch '(?i)(^|,)\s*authorization\s*(,|$)') {
        throw 'API Gateway rejected the authenticated browser preflight.'
    }
    $mediaBucket = (Get-Outputs $BackendStack).BookImagesBucketName
    if ($mediaBucket -cnotmatch '^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$') { throw 'Invalid backend image bucket output.' }
    $upload = Invoke-WebRequest -UseBasicParsing -Uri "https://$mediaBucket.s3.$Region.amazonaws.com/" -Method Options -TimeoutSec 20 -Headers @{
        Origin = $origin
        'Access-Control-Request-Method' = 'POST'
        'Access-Control-Request-Headers' = 'Content-Type'
    }
    if ($upload.Headers['Access-Control-Allow-Origin'] -cne $origin) { throw 'The media bucket rejected the configured upload origin.' }
    Write-Host "Verified CloudFront, SPA routing, cache metadata, private origin, API and media CORS at $origin."
}

if ($Action -eq 'Validate') {
    & sam validate --lint --template-file $template --region $Region
    if ($LASTEXITCODE -ne 0) { throw 'Hosting template lint failed.' }
    return
}
if (-not $ExpectedAccountId) { throw 'Specify the approved 12-digit account with -ExpectedAccountId.' }
$identity = Invoke-AwsJson -Arguments @('sts', 'get-caller-identity')
if ($identity.Account -cne $ExpectedAccountId) { throw 'The AWS caller belongs to an unexpected account.' }

switch ($Action) {
    'Identity' { $identity; break }
    'PlanHosting' {
        $kind = 'UPDATE'
        $savedPreference = $ErrorActionPreference
        try {
            $ErrorActionPreference = 'Continue'
            $description = & aws cloudformation describe-stacks --stack-name $HostingStack @awsContext --output json 2>&1
            $describeCode = $LASTEXITCODE
        } finally {
            $ErrorActionPreference = $savedPreference
        }
        if ($describeCode -ne 0) {
            if (($description -join "`n") -notmatch '\bdoes not exist\b') { throw "Cannot determine the status of $HostingStack." }
            $kind = 'CREATE'
        } elseif (($description -join "`n") -match '"StackStatus"\s*:\s*"REVIEW_IN_PROGRESS"') {
            $kind = 'CREATE'
        }
        New-ChangeSet -Stack $HostingStack -Prefix 'bookmate-hosting' -Type $kind -Options @('--template-body', "file://$template")
        break
    }
    'PlanBackendCors' {
        $hosting = Get-HostingConfig
        $origin = $hosting.FrontendUrl
        $stack = Get-Stack $BackendStack
        $current = @(Get-Origins -Stack $stack)
        $desired = if ($current -ccontains $origin) { $current } else { @($current) + $origin }
        $live = @(Get-LiveHttpApiOrigins)
        if ($current -ccontains $origin -and $live.Count -eq @($desired).Count -and
            @($desired | Where-Object { $live -cnotcontains $_ }).Count -eq 0) {
            Write-Host 'The stack parameter and live HTTP API already allow the same exact origins.'
            break
        }
        $parameters = @()
        foreach ($item in $stack.Parameters) {
            if ($item.ParameterKey -cnotmatch '^[A-Za-z0-9]+$') { throw 'Unexpected CloudFormation parameter name.' }
            if ($item.ParameterKey -ceq 'AllowedOrigins') {
                $parameters += @{ ParameterKey = $item.ParameterKey; ParameterValue = $desired -join ',' }
            } else {
                $parameters += @{ ParameterKey = $item.ParameterKey; UsePreviousValue = $true }
            }
        }
        if ($parameters.Count -ne $stack.Parameters.Count -or $parameters.Count -eq 0) { throw 'Incomplete CloudFormation parameter list.' }
        $parameterFile = [IO.Path]::GetTempFileName()
        try {
            [IO.File]::WriteAllText($parameterFile, (ConvertTo-Json -InputObject $parameters -Compress))
            $templateUrl = New-CorsTemplateUrl -Hosting $hosting -Stack $stack
            New-ChangeSet -Stack $BackendStack -Prefix 'bookmate-cors' -Type 'UPDATE' -Options @(
                '--template-url', $templateUrl, '--capabilities', 'CAPABILITY_IAM', '--parameters', "file://$parameterFile")
        } finally {
            Remove-Item -LiteralPath $parameterFile
        }
        break
    }
    { $_ -in @('InspectChangeSet', 'ApplyChangeSet') } {
        $expected = [regex]::Escape("arn:aws:cloudformation:${Region}:${ExpectedAccountId}:changeSet/")
        if ($ChangeSetArn -cnotmatch "^${expected}bookmate-(hosting|cors)-[A-Za-z0-9-]+/[a-f0-9-]+$") {
            throw 'Supply the reviewed change set ARN from the matching plan command.'
        }
        $detail = Invoke-AwsJson -Arguments @('cloudformation', 'describe-change-set', '--change-set-name', $ChangeSetArn)
        $target = if ($detail.ChangeSetName.StartsWith('bookmate-hosting-')) { $HostingStack } else { $BackendStack }
        if ($detail.StackName -cne $target) { throw 'The change set targets an unexpected stack.' }
        $review = @(
            if ($detail.PSObject.Properties['Changes']) { Get-ChangeSetReview -Changes $detail.Changes }
        )
        if ($Action -eq 'InspectChangeSet') {
            [pscustomobject]@{ Stack = $target; Status = $detail.Status; ExecutionStatus = $detail.ExecutionStatus; Changes = $review }
            break
        }
        if ($detail.ExecutionStatus -ne 'AVAILABLE') { throw 'The change set is unavailable for execution.' }
        $blocked = @($review | Where-Object BlocksApply)
        $approvedPermissions = @()
        if ($ApproveCorsPermissionChanges) {
            if ($target -cne 'bookmate-dev' -or $detail.ChangeSetName -cnotlike 'bookmate-cors-*') {
                throw 'Permission approval is available only for a bookmate-dev CORS change set.'
            }
            $approvedPermissions = @($blocked | Where-Object { Test-CorsPermissionChange $_ $review })
            $blocked = @($blocked | Where-Object { $_ -notin $approvedPermissions })
        }
        if ($blocked.Count -gt 0) {
            $reasons = foreach ($entry in $blocked) {
                "$($entry.LogicalId) [$($entry.Type), action=$($entry.Action), replacement=$($entry.Replacement), policy=$($entry.PolicyAction)]"
            }
            throw "No changes were executed for $target. CloudFormation reported a removal or possible replacement: $($reasons -join ', '). Run -Action InspectChangeSet with this ARN to review the affected properties."
        }
        if ($approvedPermissions.Count -gt 0) {
            $permissionIds = $approvedPermissions.LogicalId -join ', '
            Write-Host "Reviewed conditional SourceArn replacements for $target ($ChangeSetArn): $permissionIds"
            if ((Read-Host 'Type APPROVE CORS PERMISSIONS to proceed') -cne 'APPROVE CORS PERMISSIONS') {
                throw 'Permission replacements were not confirmed. No changes were executed.'
            }
        }
        $stackStatus = (Get-Stack $target).StackStatus
        Invoke-AwsJson -Arguments @('cloudformation', 'execute-change-set', '--change-set-name', $ChangeSetArn) | Out-Null
        $waiter = if ($stackStatus -eq 'REVIEW_IN_PROGRESS') { 'stack-create-complete' } else { 'stack-update-complete' }
        & aws cloudformation wait $waiter --stack-name $target @awsContext
        if ($LASTEXITCODE -ne 0) { throw 'The stack update did not complete. Check the CloudFormation events.' }
        break
    }
    'GetConfig' { [pscustomobject](Get-BackendConfig); break }
    'Build' { Build-Frontend (Get-BackendConfig); break }
    'Release' {
        $hostConfig = Get-HostingConfig
        if (@(Get-Origins) -cnotcontains $hostConfig.FrontendUrl) { throw 'Apply the backend CORS change set before publishing.' }
        $config = Get-BackendConfig
        Build-Frontend $config
        $bucket = $hostConfig.FrontendBucketName
        $destination = "s3://$bucket/"
        & aws s3 sync (Join-Path $dist 'assets') "${destination}assets/" --cache-control 'public,max-age=31536000,immutable' --only-show-errors @awsContext
        if ($LASTEXITCODE -ne 0) { throw 'Hashed asset upload failed.' }
        & aws s3 cp $dist $destination --recursive --exclude 'assets/*' --exclude 'index.html' --exclude '.*' --cache-control 'public,max-age=300' --only-show-errors @awsContext
        if ($LASTEXITCODE -ne 0) { throw 'Static file upload failed.' }
        $release = Invoke-AwsJson -Arguments @('s3api', 'put-object', '--bucket', $bucket, '--key', 'index.html',
            '--body', (Join-Path $dist 'index.html'), '--content-type', 'text/html; charset=utf-8', '--cache-control', 'no-store')
        Write-Host "Published shell version $($release.VersionId). Record it for rollback."
        Invalidate-Shell $hostConfig
        Test-Frontend $hostConfig $config
        break
    }
    'Verify' { Test-Frontend (Get-HostingConfig) (Get-BackendConfig); break }
    'Rollback' {
        if (-not $IndexVersionId -or $IndexVersionId -eq 'null') { throw 'Supply the previous versioned index.html object ID.' }
        $hostConfig = Get-HostingConfig
        $bucket = $hostConfig.FrontendBucketName
        $source = "$bucket/index.html?versionId=$([Uri]::EscapeDataString($IndexVersionId))"
        Invoke-AwsJson -Arguments @('s3api', 'copy-object', '--bucket', $bucket, '--key', 'index.html', '--copy-source', $source) | Out-Null
        Invalidate-Shell $hostConfig
        Test-Frontend $hostConfig (Get-BackendConfig)
        break
    }
}
