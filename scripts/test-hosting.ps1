$ErrorActionPreference = 'Stop'
$deploy = Join-Path $PSScriptRoot 'Deploy-BookMateWeb.ps1'
$fakeAccount = '111122223333'
$fakeOrigin = 'https://dexample.cloudfront.net'
$fixture = @{
    planned = $null
    origins = 'http://localhost:8443,http://127.0.0.1:8443,https://preview.example.com'
    created = 0
    changes = @()
    stack = 'bookmate-dev'
    changeSetName = 'bookmate-cors-test'
    executed = 0
    confirmations = 0
    liveOrigins = @('http://localhost:8443', 'http://127.0.0.1:8443')
    template = $null
    templateKey = ''
    reply = ''
}

function Read-Host {
    param([string] $Prompt)
    $fixture.confirmations += 1
    return $fixture.reply
}

function aws {
    $global:LASTEXITCODE = 0
    $operation = "$($args[0]) $($args[1])"
    switch ($operation) {
        'sts get-caller-identity' { return '{ "Account":"111122223333" }' }
        'cloudformation describe-stacks' {
            $name = $args[[Array]::IndexOf($args, '--stack-name') + 1]
            if ($name -eq 'aws-sam-cli-managed-default') {
                return '{"Stacks":[{"Outputs":[{"OutputKey":"SourceBucket","OutputValue":"example-sam-artifacts"}]}]}'
            }
            if ($name -eq 'bookmate-web') {
                return @{ Stacks = @(@{ Outputs = @(
                    @{ OutputKey = 'FrontendUrl'; OutputValue = $fakeOrigin }
                    @{ OutputKey = 'FrontendBucketName'; OutputValue = 'example-bookmate-web' }
                    @{ OutputKey = 'FrontendBucketDomain'; OutputValue = 'example-bookmate-web.s3.ap-south-1.amazonaws.com' }
                    @{ OutputKey = 'FrontendDistributionId'; OutputValue = 'EDIST1234' }
                ) }) } | ConvertTo-Json -Depth 6
            }
            return @{ Stacks = @(@{
                StackStatus = 'UPDATE_COMPLETE'
                Outputs = @(
                    @{ OutputKey = 'ApiBaseUrl'; OutputValue = 'https://fixturehttp.execute-api.ap-south-1.amazonaws.com/dev' }
                    @{ OutputKey = 'WebSocketUrl'; OutputValue = 'wss://fixturews.execute-api.ap-south-1.amazonaws.com/dev' }
                    @{ OutputKey = 'CognitoUserPoolId'; OutputValue = 'ap-south-1_Fixture' }
                    @{ OutputKey = 'CognitoClientId'; OutputValue = 'fixturepublicclient' }
                    @{ OutputKey = 'AwsRegion'; OutputValue = 'ap-south-1' }
                    @{ OutputKey = 'BookImagesBucketName'; OutputValue = 'example-bookmate-media' }
                    @{ OutputKey = 'ASecretLikeTestValue'; OutputValue = 'excluded' }
                )
                Parameters = @(
                    @{ ParameterKey = 'AllowedOrigins'; ParameterValue = $fixture.origins }
                    @{ ParameterKey = 'AiTextModel'; ParameterValue = 'apac.amazon.nova-micro-v1:0' }
                    @{ ParameterKey = 'AiTextFoundationArns'; ParameterValue = 'arn:aws:bedrock:ap-south-1::foundation-model/example,arn:aws:bedrock:ap-southeast-1::foundation-model/example' }
                    @{ ParameterKey = 'AiDailyQuota'; ParameterValue = '45' }
                    @{ ParameterKey = 'OperationsAlarmTopicArn'; ParameterValue = '' }
                )
            }) } | ConvertTo-Json -Depth 6
        }
        'cloudformation describe-stack-resource' {
            if ($args -cnotcontains 'HttpApi') { throw 'Expected the stack-owned HTTP API lookup.' }
            return '{"StackResourceDetail":{"PhysicalResourceId":"fixturehttp","ResourceType":"AWS::ApiGatewayV2::Api"}}'
        }
        'apigatewayv2 get-api' {
            if ($args -cnotcontains 'fixturehttp') { throw 'Expected the stack-owned physical API ID.' }
            return @{ ProtocolType = 'HTTP'; CorsConfiguration = @{ AllowOrigins = $fixture.liveOrigins } } | ConvertTo-Json -Depth 5
        }
        'cloudformation get-template' {
            if ($args -cnotcontains 'Original') { throw 'CORS planning must reprocess the deployed original SAM template.' }
            return @{
                TemplateBody = @{
                    Transform = 'AWS::Serverless-2016-10-31'
                    Resources = @{
                        HttpApi = @{
                            Type = 'AWS::Serverless::HttpApi'
                            Properties = @{
                                CorsConfiguration = @{ AllowOrigins = @{ Ref = 'AllowedOrigins' } }
                                Auth = @{ Authorizers = @{ CognitoJwt = @{ IdentitySource = '$request.header.Authorization' } } }
                            }
                        }
                        HealthFunction = @{ Properties = @{ CodeUri = 's3://example-sam-artifacts/existing-backend.zip' } }
                    }
                }
            } | ConvertTo-Json -Depth 15
        }
        'cloudformation package' {
            if ($args -cnotcontains '--use-json' -or $args -cnotcontains 'example-sam-artifacts') { throw 'Expected JSON normalization in the SAM artifact bucket.' }
            $source = $args[[Array]::IndexOf($args, '--template-file') + 1]
            $destination = $args[[Array]::IndexOf($args, '--output-template-file') + 1]
            [IO.File]::WriteAllText($destination, [IO.File]::ReadAllText($source))
            return
        }
        's3api head-bucket' {
            if ($args -cnotcontains 'example-sam-artifacts' -or $args -cnotcontains '--expected-bucket-owner' -or
                $args -cnotcontains $fakeAccount) { throw 'Expected to verify the existing artifact bucket owner.' }
            return
        }
        'cloudformation create-change-set' {
            $templateUrl = $args[[Array]::IndexOf($args, '--template-url') + 1]
            if ($args -ccontains '--use-previous-template' -or -not $fixture.template -or
                $templateUrl -cne "https://example-sam-artifacts.s3.ap-south-1.amazonaws.com/$($fixture.templateKey)") {
                throw 'CORS planning must submit the fresh template URL.'
            }
            $file = $args[[Array]::IndexOf($args, '--parameters') + 1]
            $fixture.planned = Get-Content -LiteralPath $file.Substring(7) -Raw | ConvertFrom-Json
            $fixture.created += 1
            return '{ "Id":"fixture-cors-change-set" }'
        }
        'cloudformation describe-change-set' {
            return @{
                Status = 'CREATE_COMPLETE'
                ExecutionStatus = 'AVAILABLE'
                StackName = $fixture.stack
                ChangeSetName = $fixture.changeSetName
                Changes = $fixture.changes
            } | ConvertTo-Json -Depth 8
        }
        'cloudformation execute-change-set' { $fixture.executed += 1; return }
        'cloudformation wait' { return }
        's3 sync' {
            if ($args -cnotcontains 'public,max-age=31536000,immutable' -or $args -contains '--delete') { throw 'Unexpected asset upload policy.' }
            $fixture.releaseSteps.Add('assets')
            return
        }
        's3 cp' {
            if ($args -cnotcontains 'public,max-age=300' -or $args -cnotcontains 'index.html') { throw 'Unexpected static upload policy.' }
            $fixture.releaseSteps.Add('static')
            return
        }
        's3api put-object' {
            if ($args -ccontains 'example-sam-artifacts') {
                $key = $args[[Array]::IndexOf($args, '--key') + 1]
                if ($key -cnotmatch '^bookmate-cors/[a-f0-9]{32}\.json$' -or $args -cnotcontains $fakeAccount) {
                    throw 'Expected a unique private template artifact in the approved account.'
                }
                $fixture.templateKey = $key
                $file = $args[[Array]::IndexOf($args, '--body') + 1]
                $fixture.template = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
                return '{}'
            }
            if ($args -cnotcontains 'no-store' -or $args -cnotcontains 'index.html') { throw 'Unexpected shell upload policy.' }
            $fixture.releaseSteps.Add('shell')
            return '{"VersionId":"fixture-shell-version"}'
        }
        'cloudfront create-invalidation' {
            if ($args -cnotcontains '/' -or $args -cnotcontains '/index.html' -or $args -contains '/*') { throw 'Unexpected invalidation paths.' }
            $fixture.releaseSteps.Add('invalidate')
            return '{"Invalidation":{"Id":"fixture-invalidation"}}'
        }
        'cloudfront wait' {
            if ($args -cnotcontains 'invalidation-completed' -or $args -cnotcontains 'fixture-invalidation') { throw 'Unexpected invalidation wait.' }
            $fixture.releaseSteps.Add('wait')
            return
        }
        default { throw "Unexpected AWS CLI call in test: $operation" }
    }
}

$run = @{ ExpectedAccountId = $fakeAccount }
$config = & $deploy -Action GetConfig @run
if (@($config.PSObject.Properties).Count -ne 5 -or $config.VITE_COGNITO_CLIENT_ID -cne 'fixturepublicclient') {
    throw 'Frontend configuration must expose exactly the five public stack-derived values.'
}

$plan = & $deploy -Action PlanBackendCors @run
if ($plan.Status -cne 'CREATE_COMPLETE' -or @($fixture.planned).Count -ne 5) {
    throw "Expected a complete CORS change set, got $($plan.Status) with $(@($fixture.planned).Count) parameters."
}
foreach ($entry in $fixture.planned) {
    if ($entry.ParameterKey -ceq 'AllowedOrigins') {
        if ($entry.ParameterValue -cne "$($fixture.origins),$fakeOrigin") { throw 'The CORS plan must append the exact CloudFront origin.' }
    } elseif ($entry.UsePreviousValue -ne $true -or $entry.PSObject.Properties['ParameterValue']) {
        throw "The CORS change set tried to rewrite $($entry.ParameterKey)."
    }
}
$plannedApi = $fixture.template.Resources.HttpApi.Properties
if ($plannedApi.CorsConfiguration.AllowOrigins.Ref -cne 'AllowedOrigins' -or
    $plannedApi.DefinitionBody.info.description.'Fn::Join'[1][1].'Fn::Join'[1].Ref -cne 'AllowedOrigins' -or
    $plannedApi.Auth.Authorizers.CognitoJwt.IdentitySource -cne '$request.header.Authorization' -or
    $fixture.template.Resources.HealthFunction.Properties.CodeUri -cne 's3://example-sam-artifacts/existing-backend.zip') {
    throw 'A fresh CORS plan must preserve the origin reference, JWT configuration, and existing code artifact.'
}

$firstTemplate = $fixture.templateKey
$fixture.origins += ",$fakeOrigin"
& $deploy -Action PlanBackendCors @run | Out-Null
$repair = @($fixture.planned | Where-Object ParameterKey -CEQ 'AllowedOrigins')
if ($fixture.created -ne 2 -or $fixture.templateKey -ceq $firstTemplate -or $repair[0].ParameterValue -cne $fixture.origins) {
    throw 'A stale live API must get a fresh template even if AllowedOrigins already contains the CloudFront origin.'
}
$fixture.liveOrigins = @($fixture.origins -split ',')
& $deploy -Action PlanBackendCors @run
if ($fixture.created -ne 2) { throw 'Repeated planning must skip only when the live and declared origins match.' }

$fixture.origins = '*'
$rejected = $false
try { & $deploy -Action PlanBackendCors @run } catch {
    if ($_.Exception.Message -notlike '*origins contain an invalid value*') { throw }
    $rejected = $true
}
if (-not $rejected -or $fixture.created -ne 2) { throw 'The plan must fail closed for wildcard origins.' }
Write-Host 'PASS public outputs, exact-origin update, preservation of all other parameters, repeat planning and wildcard rejection.'

$fixture.changes = @(
    @{ ResourceChange = @{
        LogicalResourceId = 'RealtimeTable'
        ResourceType = 'AWS::DynamoDB::Table'
        Action = 'Modify'
        Replacement = 'Conditional'
        Details = @(@{ Target = @{ Attribute = 'Properties'; Name = 'TableName'; RequiresRecreation = 'Always' }; Evaluation = 'Dynamic' })
    } }
    @{ ResourceChange = @{
        LogicalResourceId = 'LegacyApi'
        ResourceType = 'AWS::ApiGatewayV2::Api'
        Action = 'Remove'
        PolicyAction = 'Retain'
    } }
    @{ ResourceChange = @{
        LogicalResourceId = 'BookImages'
        ResourceType = 'AWS::S3::Bucket'
        Action = 'Modify'
        Replacement = 'False'
    } }
)
$arn = 'arn:aws:cloudformation:ap-south-1:111122223333:changeSet/bookmate-cors-test/12345678-aaaa-bbbb-cccc-123456789012'
$review = & $deploy -Action InspectChangeSet -ChangeSetArn $arn @run
if ($review.Changes.Count -ne 3 -or -not $review.Changes[0].BlocksApply -or
    $review.Changes[0].Targets[0].Name -ne 'TableName' -or -not $review.Changes[1].BlocksApply -or $review.Changes[2].BlocksApply) {
    throw 'The inspection must expose blocked resources and retain safe updates in the report.'
}
$blocked = $false
try { & $deploy -Action ApplyChangeSet -ChangeSetArn $arn @run } catch {
    if ($_.Exception.Message -notmatch 'RealtimeTable.+Conditional.+LegacyApi.+Remove') { throw }
    $blocked = $true
}
if (-not $blocked) { throw 'The script must block possible replacements and removals before executing.' }
Write-Host 'PASS read-only change set review and detailed replacement/removal guard.'

function New-CorsPermissionFixture {
    foreach ($ruleId in @('AdminFunctionRunOperations', 'CommunityFunctionEventReminderSweep')) {
        @{ ResourceChange = @{
            LogicalResourceId = $ruleId
            ResourceType = 'AWS::Events::Rule'
            Action = 'Modify'
            Replacement = 'False'
        } }
        @{ ResourceChange = @{
            LogicalResourceId = "${ruleId}Permission"
            ResourceType = 'AWS::Lambda::Permission'
            Action = 'Modify'
            Replacement = 'Conditional'
            Details = @(@{
                Evaluation = 'Dynamic'
                ChangeSource = 'ResourceAttribute'
                CausingEntity = "$ruleId.Arn"
                Target = @{ Attribute = 'Properties'; Name = 'SourceArn'; RequiresRecreation = 'Always' }
            })
        } }
    }
}

function Assert-CorsApplyRejected {
    param([string] $Reason, [switch] $Approve)
    $previousExecutions = $fixture.executed
    try {
        & $deploy -Action ApplyChangeSet -ChangeSetArn $arn -ApproveCorsPermissionChanges:$Approve @run
    } catch {
        if ($_.Exception.Message -notmatch $Reason -or $fixture.executed -ne $previousExecutions) { throw }
        return
    }
    throw 'The rejected change set reached execution or did not report an error.'
}

$fixture.changes = @(New-CorsPermissionFixture)
$fixture.reply = 'APPROVE CORS PERMISSIONS'
Assert-CorsApplyRejected -Reason 'AdminFunctionRunOperationsPermission.+Conditional'
if ($fixture.confirmations -ne 0) { throw 'Confirmation must not be requested before the operator opts in.' }

foreach ($case in @(
    @{ name = 'other permission'; edit = { $fixture.changes[1].ResourceChange.LogicalResourceId = 'OtherPermission' } }
    @{ name = 'case variation'; edit = { $fixture.changes[1].ResourceChange.LogicalResourceId = 'adminFunctionRunOperationsPermission' } }
    @{ name = 'different type'; edit = { $fixture.changes[1].ResourceChange.ResourceType = 'AWS::Cognito::UserPool' } }
    @{ name = 'certain replacement'; edit = { $fixture.changes[1].ResourceChange.Replacement = 'True' } }
    @{ name = 'missing target'; edit = { $fixture.changes[1].ResourceChange.Details += @{ Evaluation = 'Dynamic' } } }
    @{ name = 'different property'; edit = { $fixture.changes[1].ResourceChange.Details[0].Target.Name = 'Principal' } }
    @{ name = 'unrelated extra property'; edit = { $fixture.changes[1].ResourceChange.Details += @{ Target = @{ Attribute = 'Properties'; Name = 'FunctionName' } } } }
    @{ name = 'wrong reference'; edit = { $fixture.changes[1].ResourceChange.Details[0].CausingEntity = 'CommunityFunctionEventReminderSweep.Arn' } }
    @{ name = 'static evaluation'; edit = { $fixture.changes[1].ResourceChange.Details[0].Evaluation = 'Static' } }
    @{ name = 'rule replacement'; edit = { $fixture.changes[0].ResourceChange.Replacement = 'Conditional' } }
    @{ name = 'rule not in plan'; edit = { $fixture.changes = @($fixture.changes[1..3]) } }
    @{ name = 'unrelated conditional replacement'; edit = { $fixture.changes += @{ ResourceChange = @{ LogicalResourceId = 'Rentals'; ResourceType = 'AWS::DynamoDB::Table'; Action = 'Modify'; Replacement = 'Conditional' } } } }
    @{ name = 'retained removal'; edit = { $fixture.changes += @{ ResourceChange = @{ LogicalResourceId = 'BookImages'; ResourceType = 'AWS::S3::Bucket'; Action = 'Remove'; PolicyAction = 'Retain' } } } }
)) {
    $fixture.changes = @(New-CorsPermissionFixture)
    & $case.edit
    Assert-CorsApplyRejected -Reason 'No changes were executed' -Approve
    if ($fixture.confirmations -ne 0) { throw "An invalid case prompted for confirmation: $($case.name)." }
}

$fixture.changes = @(New-CorsPermissionFixture)
$fixture.stack = 'bookmate-other'
Assert-CorsApplyRejected -Reason 'unexpected stack' -Approve
try {
    & $deploy -Action ApplyChangeSet -ChangeSetArn $arn -BackendStack bookmate-other -ApproveCorsPermissionChanges @run
    throw 'A custom backend stack was accepted.'
} catch {
    if ($_.Exception.Message -notmatch 'only for a bookmate-dev CORS change set') { throw }
}
$fixture.stack = 'bookmate-dev'
$fixture.changeSetName = 'bookmate-hosting-test'
Assert-CorsApplyRejected -Reason 'unexpected stack' -Approve
$fixture.changeSetName = 'bookmate-cors-test'

$fixture.reply = 'yes'
Assert-CorsApplyRejected -Reason 'Permission replacements were not confirmed' -Approve
$fixture.reply = 'APPROVE CORS PERMISSIONS'
& $deploy -Action ApplyChangeSet -ChangeSetArn $arn -ApproveCorsPermissionChanges @run
if ($fixture.executed -ne 1 -or $fixture.confirmations -ne 2) {
    throw 'The exact permission changes should execute only after explicit operator confirmation.'
}

$fixture.changes = @(@{ ResourceChange = @{
    LogicalResourceId = 'BookImages'; ResourceType = 'AWS::S3::Bucket'; Action = 'Modify'; Replacement = 'False'
} })
& $deploy -Action ApplyChangeSet -ChangeSetArn $arn @run
if ($fixture.executed -ne 2 -or $fixture.confirmations -ne 2) {
    throw 'Ordinary in-place CORS changes should keep the existing apply behavior.'
}
Write-Host 'PASS scoped permission approval, confirmation, unchanged rules and rejection of unrelated destructive changes.'

# Load the real verification and invalidation functions using a read-only action.
. $deploy -Action GetConfig @run | Out-Null
$fixture.origins = $fakeOrigin
$fixture.releaseSteps = [Collections.Generic.List[string]]::new()
$fixture.shellCache = 'no-store'

function Build-Frontend { param($Config) $fixture.releaseSteps.Add('build') }
function Invoke-WebRequest {
    param([switch] $UseBasicParsing, [string] $Uri, [int] $TimeoutSec, [string] $Method, [hashtable] $Headers)
    switch -CaseSensitive ($Uri) {
        { $_ -in @("$fakeOrigin/", "$fakeOrigin/marketplace") } {
            if ($Uri -ceq "$fakeOrigin/") { $fixture.releaseSteps.Add('verify') }
            return @{
                Content = '<meta http-equiv="Content-Security-Policy" content="script-src ''self''; connect-src https://fixturehttp.execute-api.ap-south-1.amazonaws.com wss://fixturews.execute-api.ap-south-1.amazonaws.com https://cognito-idp.ap-south-1.amazonaws.com https://*.s3.ap-south-1.amazonaws.com"><script src="/assets/entry-Ab12Cd34.js"></script>'
                Headers = @{
                    'Cache-Control' = $fixture.shellCache
                    'Content-Security-Policy' = "frame-ancestors 'none'"
                    'Strict-Transport-Security' = 'max-age=31536000'
                    'X-Content-Type-Options' = 'nosniff'
                    'X-Frame-Options' = 'DENY'
                    'Referrer-Policy' = 'no-referrer'
                }
            }
        }
        "$fakeOrigin/assets/entry-Ab12Cd34.js" {
            if ($Method -cne 'Head') { throw 'Expected an asset HEAD request.' }
            return @{ Headers = @{ 'Cache-Control' = 'public,max-age=31536000,immutable'; 'Content-Type' = 'application/javascript' } }
        }
        'https://fixturehttp.execute-api.ap-south-1.amazonaws.com/dev/health' {
            if ($Headers.Origin -cne $fakeOrigin) { throw 'Expected the approved API origin.' }
            return @{ Content = '{"status":"ok"}'; Headers = @{ 'Access-Control-Allow-Origin' = $fakeOrigin } }
        }
        'https://fixturehttp.execute-api.ap-south-1.amazonaws.com/dev/me' {
            if ($Method -cne 'Options' -or $Headers.Origin -cne $fakeOrigin -or
                $Headers['Access-Control-Request-Headers'] -cne 'authorization') { throw 'Expected an authenticated API preflight.' }
            return @{ Headers = @{ 'Access-Control-Allow-Origin' = $fakeOrigin; 'Access-Control-Allow-Headers' = 'content-type,authorization' } }
        }
        'https://example-bookmate-media.s3.ap-south-1.amazonaws.com/' {
            if ($Method -cne 'Options' -or $Headers.Origin -cne $fakeOrigin -or
                $Headers['Access-Control-Request-Method'] -cne 'POST') { throw 'Expected a media upload preflight.' }
            return @{ Headers = @{ 'Access-Control-Allow-Origin' = $fakeOrigin } }
        }
        default { throw "Unexpected HTTP request: $Uri" }
    }
}
function Assert-HttpStatus {
    param([string] $Uri, [int[]] $Allowed)
    if (($Uri -ceq 'http://dexample.cloudfront.net/' -and $Allowed -contains 301) -or
        ($Uri -ceq 'https://example-bookmate-web.s3.ap-south-1.amazonaws.com/index.html' -and $Allowed -contains 403) -or
        ($Uri -clike "$fakeOrigin/assets/does-not-exist-*.js" -and $Allowed -contains 404)) { return }
    throw "Unexpected HTTP status check: $Uri"
}

$parsed = [Management.Automation.Language.Parser]::ParseFile($deploy, [ref]$null, [ref]$null)
$actionSwitch = $parsed.Find({ param($node) $node -is [Management.Automation.Language.SwitchStatementAst] -and
    $node.Extent.Text.StartsWith('switch ($Action)') }, $true)
foreach ($actionName in @('Release', 'Verify')) {
    $branch = $actionSwitch.Clauses | Where-Object {
        $_.Item1 -is [Management.Automation.Language.StringConstantExpressionAst] -and $_.Item1.Value -eq $actionName
    }
    & ([scriptblock]::Create("switch ('test') { 'test' $($branch.Item2.Extent.Text) }"))
}
if (($fixture.releaseSteps -join ',') -cne 'build,assets,static,shell,invalidate,wait,verify,verify') {
    throw 'Release must verify after invalidation, and standalone verification must only check the published frontend.'
}

$fixture.shellCache = 'public,max-age=300'
try {
    Test-Frontend (Get-HostingConfig) (Get-BackendConfig)
    throw 'The published shell cache safeguard was bypassed.'
} catch {
    if ($_.Exception.Message -notmatch 'CloudFront shell headers did not match') { throw }
}
Write-Host 'PASS mocked release order, invalidation, standalone verification and rejection of a cacheable shell.'
