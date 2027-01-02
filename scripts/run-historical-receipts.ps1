param(
  [ValidatePattern('^[a-z0-9]{20}$')][string]$ProjectRef = 'fzrmbcinmqgiwwjirnax',
  [switch]$Queue,
  [switch]$Verify,
  [switch]$Confirm
)
$ErrorActionPreference = 'Stop'
if ($Queue -and !$Confirm) { throw 'Queue mode requires -Confirm.' }
if ($Queue -and $Verify) { throw 'Choose queue or verify.' }

function Invoke-ReceiptSql([string]$Sql) {
  $result = & npx --yes supabase db query "--remote=$ProjectRef" --yes $Sql 2>$null
  if ($LASTEXITCODE) { throw 'Database request failed.' }
  return ($result | ConvertFrom-Json).rows
}

function Invoke-ReceiptScan([string]$Mode) {
  $after = $null
  $totals = @{}
  $scanned = 0
  do {
    $cursor = if ($after) { "'" + $after + "'" } else { 'null' }
    # The secret stays in Vault and is sent only to this project's fixed Edge endpoint.
    $sql = "SELECT net.http_post(url := 'https://$ProjectRef.supabase.co/functions/v1/migrate_historical_receipts', " +
      "headers := jsonb_build_object('Content-Type','application/json','x-receipt-worker-secret'," +
      "(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='receipt_worker_secret')), " +
      "body := jsonb_build_object('mode','$Mode','after',$cursor), timeout_milliseconds := 120000) AS request_id;"
    $request = (Invoke-ReceiptSql $sql)[0].request_id
    if (!$request -or $request -notmatch '^\d+$') { throw 'Invalid request ID.' }
    $response = $null
    for ($i=0; $i -lt 60 -and !$response; $i++) {
      Start-Sleep -Seconds 2
      $response = (Invoke-ReceiptSql "SELECT status_code,content FROM net._http_response WHERE id=$request LIMIT 1;") | Select-Object -First 1
    }
    if (!$response -or $response.status_code -ne 200) { throw "Receipt page failed. Resume safely by rerunning the scan." }
    $page = $response.content | ConvertFrom-Json
    $scanned += [int]$page.scanned
    foreach ($entry in $page.counts.PSObject.Properties) {
      $totals[$entry.Name] = [int]$totals[$entry.Name] + [int]$entry.Value
    }
    $after = $page.next
    if ($after -and $after -notmatch '^[0-9a-fA-F-]{36}$') { throw 'Invalid cursor.' }
    Write-Output (@{mode=$Mode;scanned=$scanned;counts=$totals} | ConvertTo-Json -Compress)
  } while ($after)
  if (@($totals.Keys | Where-Object { $_ -like 'failed:*' }).Count) { throw 'Some receipt checks failed; review counts before queueing.' }
}

if ($Verify) { Invoke-ReceiptScan 'verify' }
else {
  Invoke-ReceiptScan 'dry-run'
  if ($Queue) { Invoke-ReceiptScan 'queue' }
}
