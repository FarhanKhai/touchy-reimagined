# Exposes the WSL2 game server to your phone on the same Wi-Fi.
# Run ONCE from an *Administrator* PowerShell on Windows (re-run after a reboot if WSL's IP changes):
#   powershell -ExecutionPolicy Bypass -File .\wsl-expose.ps1 -Port 3000
# Undo:
#   powershell -ExecutionPolicy Bypass -File .\wsl-expose.ps1 -Port 3000 -Remove

param(
  [int]$Port = 3000,
  [string]$WslIp = '',
  [switch]$Remove
)

$ErrorActionPreference = 'Stop'
$ruleName = "Touchy Reimagined (WSL port $Port)"

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Write-Host "Please run this from an Administrator PowerShell (right-click > Run as administrator)." -ForegroundColor Red
  exit 1
}

# Always clear any old forwarding first
netsh interface portproxy delete v4tov4 listenport=$Port listenaddress=0.0.0.0 2>$null | Out-Null
Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue | Remove-NetFirewallRule

if ($Remove) {
  Write-Host "Removed port forwarding and firewall rule for port $Port." -ForegroundColor Yellow
  exit 0
}

$wslIp = $WslIp
if (-not $wslIp) {
  $raw = (wsl.exe sh -c "ip -4 addr show eth0 2>/dev/null || hostname -i 2>/dev/null") -join "`n"
  $m = [regex]::Match($raw, '\b(?!127\.)(\d{1,3}\.){3}\d{1,3}\b')
  if ($m.Success) { $wslIp = $m.Value }
}
if (-not $wslIp) {
  Write-Host "Could not detect the WSL IP. Is WSL running? You can also pass -WslIp <ip>." -ForegroundColor Red
  exit 1
}

netsh interface portproxy add v4tov4 listenport=$Port listenaddress=0.0.0.0 connectport=$Port connectaddress=$wslIp | Out-Null
New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port -Profile Any | Out-Null

$lanIp = (Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.InterfaceAlias -notmatch 'WSL|vEthernet|Loopback' -and $_.IPAddress -notlike '169.254*' } |
  Sort-Object { $_.InterfaceAlias -notmatch 'Wi-?Fi' } |
  Select-Object -First 1).IPAddress

Write-Host ""
Write-Host "Done! Forwarding Windows :$Port -> WSL $wslIp`:$Port" -ForegroundColor Green
Write-Host "Open this on your phone (same Wi-Fi):  http://$lanIp`:$Port/controller/" -ForegroundColor Cyan
Write-Host ""
Write-Host "Tip: if your Wi-Fi is set to 'Public network' in Windows, devices may still be isolated." -ForegroundColor DarkGray
