[CmdletBinding()]
param(
    [switch] $Apply,
    [switch] $ApprovePublish,
    [string] $Owner,
    [string] $Email,
    [string] $ImageDirectory,
    [string] $Batch = 'hackathon-v1'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$seed = Join-Path $PSScriptRoot 'seed-demo.mjs'
$seedArguments = @('--batch', $Batch)
if ($Owner) { $seedArguments += @('--owner', $Owner) }
if ($ImageDirectory) { $seedArguments += @('--image-dir', $ImageDirectory) }
if (-not $Apply) {
    & node $seed --dry-run @seedArguments
    if ($LASTEXITCODE -ne 0) { throw 'BookMate dry-run failed.' }
    return
}
if (-not $ApprovePublish -or -not $Owner -or -not $Email -or -not $ImageDirectory) {
    throw 'Apply requires explicit approval, an approved lender subject and email, and an authorized image directory.'
}

$secureCredential = Read-Host 'Approved Cognito demo lender password' -AsSecureString
$buffer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureCredential)
$priorEncoding = $OutputEncoding
try {
    $OutputEncoding = [Text.UTF8Encoding]::new($false)
    [Runtime.InteropServices.Marshal]::PtrToStringBSTR($buffer) |
        & node $seed --apply --approve-publish --email $Email @seedArguments
    if ($LASTEXITCODE -ne 0) { throw 'BookMate demo publication failed. Retry with the same batch after resolving the error.' }
} finally {
    $OutputEncoding = $priorEncoding
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($buffer)
    $secureCredential.Dispose()
}
