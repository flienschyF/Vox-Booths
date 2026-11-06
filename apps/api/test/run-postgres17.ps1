param([switch]$Run)
# Operator-only PG17 provisioner. No existing database/service or credential file is accepted.
$ErrorActionPreference='Stop'
if(-not $Run){Write-Output 'Offline default: use -Run only with approval for a fresh disposable PostgreSQL 17 cluster.';exit 0}
$repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../..'))
$release=Get-Content -LiteralPath (Join-Path $repo 'apps/api/db/pg17-release.json') -Raw | ConvertFrom-Json
$toolRoot=Join-Path $env:USERPROFILE ('AppData/Local/VoxBazaar/tools/postgresql-'+$release.packageVersion)
$bin=Join-Path $toolRoot 'pgsql/bin'
$archive=Join-Path $toolRoot ('postgresql-'+$release.packageVersion+'-windows-x64-binaries.zip')
if($release.archiveUrl -ne 'https://get.enterprisedb.com/postgresql/postgresql-17.11-5-windows-x64-binaries.zip' -or $release.archiveSha256 -ne '80379b2c04d51c30225532e0ae04509899141e9957ed096fe749d7fd9df8f82f'){throw 'Unreviewed PG17 release profile'}
if((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $release.archiveSha256){throw 'Publisher archive checksum mismatch'}
foreach($file in $release.files.PSObject.Properties){if((Get-FileHash -LiteralPath (Join-Path $bin $file.Name) -Algorithm SHA256).Hash.ToLowerInvariant() -ne $file.Value){throw 'Extracted PG17 tool/DLL checksum mismatch'}}
$version=& (Join-Path $bin 'postgres.exe') --version
if($version.Trim() -ne ('postgres (PostgreSQL) '+$release.postgresVersion)){throw 'Unexpected PG17 executable version'}
$original=@(& netstat.exe -ano | Where-Object {$_ -match ':5432\s+.*LISTENING'}) -join "`n"
if(@(& netstat.exe -ano | Where-Object {$_ -match ':55432\s+.*LISTENING'}).Count){throw 'Disposable port is occupied; nothing started'}
$runId=[Guid]::NewGuid().ToString('N')
$root=Join-Path ([IO.Path]::GetTempPath()) ('voxbazaar-pg17-native-'+$runId)
if(Test-Path -LiteralPath $root){throw 'Fresh run directory already exists'}
[IO.Directory]::CreateDirectory($root)|Out-Null
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
& icacls.exe $root /inheritance:r /grant:r ('*'+$sid+':(OI)(CI)F') /grant:r '*S-1-5-18:(OI)(CI)F' | Out-Null
if($LASTEXITCODE -ne 0){throw 'Private directory ACL creation failed'}
function New-SyntheticSecret { $b=New-Object byte[] 32;$rng=[Security.Cryptography.RandomNumberGenerator]::Create();try{$rng.GetBytes($b)}finally{$rng.Dispose()};[Convert]::ToBase64String($b) }
$data=Join-Path $root 'cluster'
$passwordFile=Join-Path $root 'init-password.txt'
$adminSecret=New-SyntheticSecret
[IO.File]::WriteAllText($passwordFile,$adminSecret)
& (Join-Path $bin 'initdb.exe') -D $data -U vb_pg17_admin --auth=scram-sha-256 --pwfile=$passwordFile --encoding=UTF8 --locale=C *> (Join-Path $root 'initdb.log')
if($LASTEXITCODE -ne 0){throw 'Fresh PG17 initialization failed; diagnostics retained privately'}
Remove-Item -LiteralPath $passwordFile
[IO.File]::AppendAllText((Join-Path $data 'postgresql.conf'),"`nlisten_addresses = '::1'`nport = 55432`nmax_connections = 50`npassword_encryption = 'scram-sha-256'`n")
$controlData=& (Join-Path $bin 'pg_controldata.exe') -D $data
$systemId=([regex]::Match(($controlData -join "`n"),'Database system identifier:\s*(\d+)')).Groups[1].Value
if($systemId -notmatch '^\d{16,20}$'){throw 'Missing native PG17 identity'}
[IO.File]::WriteAllText((Join-Path $root 'isolation-marker.txt'),$runId)
$exitCode=1
$clusterPid=$null
try {
 $start=Start-Process -FilePath (Join-Path $bin 'pg_ctl.exe') -ArgumentList @('-D',('"'+$data+'"'),'-l',('"'+(Join-Path $root 'server.log')+'"'),'-w','start') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $root 'start.log') -RedirectStandardError (Join-Path $root 'start-error.log')
 if(-not $start.WaitForExit(15000)){throw 'PG17 startup client timeout'}
 $pidLines=[IO.File]::ReadAllLines((Join-Path $data 'postmaster.pid'))
 $clusterPid=[int]$pidLines[0]
 if([int]$pidLines[3] -ne 55432 -or [IO.Path]::GetFullPath($pidLines[1]) -ne [IO.Path]::GetFullPath($data)){throw 'Fresh PG17 PID data mismatch'}
 $proc=Get-CimInstance Win32_Process -Filter "ProcessId = $clusterPid"
 if($proc.ExecutablePath -ne (Join-Path $bin 'postgres.exe') -or -not $proc.CommandLine.Replace('/','\').ToLowerInvariant().Contains($data.Replace('/','\').ToLowerInvariant())){throw 'Fresh PG17 process ownership mismatch'}
 $listeners=@(& netstat.exe -ano | Where-Object {$_ -match 'LISTENING\s+'+$clusterPid+'\s*$'})
 if($listeners.Count -ne 1 -or $listeners[0] -notmatch '\[::1\]:55432\s'){throw 'Fresh PG17 listener mismatch'}
 $c=@{run=$runId;root=$root;data=$data;bin=$bin;host='::1';port=55432;pid=$clusterPid;database=('vb_pg17_disposable_'+$runId.Substring(0,12));systemIdentifier=$systemId;adminUser='vb_pg17_admin';adminPassword=$adminSecret;appPassword=(New-SyntheticSecret);migratorPassword=(New-SyntheticSecret);operatorPassword=(New-SyntheticSecret);shadowPassword=(New-SyntheticSecret);openssl='C:\Program Files\Git\usr\bin\openssl.exe'}
 $hashText={param([string]$value) $sha=[Security.Cryptography.SHA256]::Create();try{([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($value)))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}}
 $record=@{format='voxbazaar-disposable-pg17-v1';postgresMajor=17;binaryArchiveSha256=$release.archiveSha256;run=$runId;systemIdentifier=$systemId;host='::1';port=55432;database=$c.database;dataDirectory=$data;credentialHashes=@{vb_app=(&$hashText $c.appPassword);vb_migrator=(&$hashText $c.migratorPassword)}}
 $enrollment=$record|ConvertTo-Json -Depth 5 -Compress
 $evidencePath=Join-Path $root 'evidence.json'
 [IO.File]::WriteAllText($evidencePath,$enrollment)
 [IO.File]::WriteAllText((Join-Path $data 'voxbazaar-disposable.json'),(@{run=$runId;systemIdentifier=$systemId;enrollmentSha256=(&$hashText $enrollment)}|ConvertTo-Json -Compress))
 $environment=@{NODE_ENV='test';LOCAL_DISPOSABLE_TEST='true';DATABASE_SCHEMA='voxbazaar';DISPOSABLE_DATABASE_NAME=$c.database;DISPOSABLE_DATABASE_EVIDENCE=$evidencePath;LOCAL_DATABASE_WRITE_APPROVAL=('migration:'+$c.database);MIGRATION_DATABASE_URL=('postgres://vb_migrator:'+ [Uri]::EscapeDataString($c.migratorPassword)+'@[::1]:55432/'+$c.database)}
 [IO.File]::WriteAllText((Join-Path $root 'environment.json'),($environment|ConvertTo-Json))
 $controlFile=Join-Path $root 'control.json'
 [IO.File]::WriteAllText($controlFile,($c|ConvertTo-Json))
 Write-Output ('ISOLATION VERIFIED PostgreSQL '+$release.postgresVersion+' [::1]:55432 PID='+$clusterPid+' system='+$systemId+' root='+$root)
 $exitCode=0
 foreach($phase in @('primary','recheck','postflight')) {
  $psi=New-Object Diagnostics.ProcessStartInfo
  $psi.FileName=(Get-Command bun.exe).Source
  $psi.Arguments='--no-env-file apps/api/test/postgres-isolated.integration.ts --profile=pg17 --run --control-file="'+$controlFile+'"'
  if($phase -ne 'primary'){$psi.Arguments+=' --'+$phase}
  $psi.WorkingDirectory=$repo;$psi.UseShellExecute=$false;$psi.CreateNoWindow=$true;$psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true
  $psi.EnvironmentVariables.Clear()
  foreach($key in @('PATH','SystemRoot')){$psi.EnvironmentVariables[$key]=[Environment]::GetEnvironmentVariable($key)}
  $psi.EnvironmentVariables['TEMP']=[IO.Path]::GetDirectoryName($root);$psi.EnvironmentVariables['TMP']=[IO.Path]::GetDirectoryName($root);$psi.EnvironmentVariables['NODE_ENV']='test'
  $p=New-Object Diagnostics.Process;$p.StartInfo=$psi;[void]$p.Start()
  $stdout=$p.StandardOutput.ReadToEndAsync();$stderr=$p.StandardError.ReadToEndAsync()
  if(-not $p.WaitForExit(180000)){$p.Kill();throw 'PG17 test process exceeded its bounded run time'}
  $text=$stdout.Result+"`n"+$stderr.Result
  foreach($secret in @($c.adminPassword,$c.appPassword,$c.migratorPassword,$c.operatorPassword,$c.shadowPassword)){$text=$text.Replace($secret,'[REDACTED]')}
  [IO.File]::WriteAllText((Join-Path $root ($phase+'.log')),$text)
  $text -split '\r?\n' | Where-Object {$_ -match '^(PASS |FAIL |SKIP |RISK |RESULTS )'} | ForEach-Object {Write-Output $_}
  if($p.ExitCode -ne 0){$exitCode=$p.ExitCode;Write-Output ('FAIL '+$phase+'; sanitized private diagnostics retained');break}
 }
} finally {
 if(Test-Path -LiteralPath (Join-Path $data 'postmaster.pid')){
  $current=[IO.File]::ReadAllLines((Join-Path $data 'postmaster.pid'))
  $cleanupPid=[int]$current[0]
  if(($clusterPid -and $cleanupPid -ne $clusterPid) -or [int]$current[3] -ne 55432 -or [IO.Path]::GetFullPath($current[1]) -ne [IO.Path]::GetFullPath($data)){throw 'Refusing cleanup: PG17 identity mismatch'}
  if([IO.File]::ReadAllText((Join-Path $root 'isolation-marker.txt')) -ne $runId){throw 'Refusing cleanup: marker mismatch'}
  $cleanupProcess=Get-CimInstance Win32_Process -Filter "ProcessId = $cleanupPid"
  if($cleanupProcess.ExecutablePath -ne (Join-Path $bin 'postgres.exe') -or -not $cleanupProcess.CommandLine.Replace('/','\').ToLowerInvariant().Contains($data.Replace('/','\').ToLowerInvariant())){throw 'Refusing cleanup: executable/data ownership mismatch'}
  if((Get-FileHash -LiteralPath (Join-Path $bin 'pg_ctl.exe') -Algorithm SHA256).Hash.ToLowerInvariant() -ne $release.files.'pg_ctl.exe'){throw 'Refusing cleanup: binary changed'}
  $stop=Start-Process -FilePath (Join-Path $bin 'pg_ctl.exe') -ArgumentList @('-D',('"'+$data+'"'),'-m','fast','-w','stop') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $root 'stop.log') -RedirectStandardError (Join-Path $root 'stop-error.log')
  if(-not $stop.WaitForExit(15000) -or (Test-Path -LiteralPath (Join-Path $data 'postmaster.pid'))){throw 'Disposable PG17 cleanup failed'}
 }
 if((@(& netstat.exe -ano | Where-Object {$_ -match ':5432\s+.*LISTENING'}) -join "`n") -ne $original){throw 'Existing PostgreSQL listener changed during testing'}
 if(@(& netstat.exe -ano | Where-Object {$_ -match ':55432\s+.*LISTENING'}).Count){throw 'Disposable PG17 listener remains'}
 Write-Output 'CLEANUP VERIFIED: only disposable PG17 stopped; original port-5432 service unchanged'
}
exit $exitCode
