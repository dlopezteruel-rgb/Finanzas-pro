[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$PublicOrigin,
  [ValidateRange(1, 12)][int]$Hours = 8,
  [switch]$CheckOnly
)

$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'The preview launcher requires Windows.' }
if ($PublicOrigin -cnotmatch '\Ahttps://[a-z0-9]+(?:-[a-z0-9]+)*\.trycloudflare\.com\z') {
  throw 'An exact temporary HTTPS origin is required.'
}

$repo = Split-Path -Parent $PSScriptRoot
$secretDirectory = '.secrets/auth0-development'
$authFile = "$secretDirectory/auth0.env"
$registryFile = "$secretDirectory/registry.env"
$ownerSid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$allowedSids = @($ownerSid, 'S-1-5-18') # Current owner and SYSTEM.

Push-Location -LiteralPath $repo
try {
  foreach ($path in @($authFile, $registryFile)) {
    & git check-ignore -q -- $path
    if ($LASTEXITCODE -ne 0) { throw 'Private configuration files must be ignored and untracked.' }
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw 'Private configuration file missing.' }
  }
  foreach ($path in @('.secrets', $secretDirectory, $authFile, $registryFile)) {
    $item = Get-Item -LiteralPath $path -Force
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Private configuration must use local, non-linked paths.' }
  }
  foreach ($path in @($secretDirectory, $authFile, $registryFile)) {
    $acl = Get-Acl -LiteralPath $path
    if (-not $acl.AreAccessRulesProtected -or $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $ownerSid) {
      throw 'Private configuration must be owner-controlled with inheritance disabled.'
    }
    foreach ($rule in $acl.Access) {
      $sid = $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value
      if ($rule.AccessControlType -eq 'Allow' -and $allowedSids -notcontains $sid) {
        throw 'Unexpected access to private configuration.'
      }
    }
  }

  $previousOrigin = $env:FINANZAS_MOBILE_ORIGIN
  $previousExpiry = $env:FINANZAS_MOBILE_EXPIRES_AT
  try {
    $env:FINANZAS_MOBILE_ORIGIN = $PublicOrigin
    $env:FINANZAS_MOBILE_EXPIRES_AT = [DateTime]::UtcNow.AddHours($Hours).ToString('o')
    $arguments = @('--use-system-ca', "--env-file=$authFile", "--env-file=$registryFile", '--import', 'tsx', 'scripts/mobilePreview.start.ts')
    if ($CheckOnly) { $arguments += '--check-only' }
    & node @arguments
    if ($LASTEXITCODE -ne 0) { throw 'Mobile preview failed.' }
  } finally {
    $env:FINANZAS_MOBILE_ORIGIN = $previousOrigin
    $env:FINANZAS_MOBILE_EXPIRES_AT = $previousExpiry
  }
} finally {
  Pop-Location
}
