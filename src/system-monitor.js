const os = require('os');
const { spawn } = require('child_process');

/**
 * Real-time Windows CPU / GPU / VRAM hardware telemetry monitor.
 * - CPU % computed directly via os.cpus() tick deltas (zero overhead, locale-independent).
 * - GPU % and Dedicated VRAM MB streamed from a single persistent hidden PowerShell
 *   performance-counter loop (no per-tick process spawn spikes).
 */
class SystemMonitor {
  constructor() {
    this.prevCpuTimes = this.readCpuTotals();
    this.gpuPct = 0;
    this.vramUsedMb = 0;
    this.vramTotalMb = 0;
    this.psProc = null;
    this.interval = null;
    this.onData = null;
  }

  readCpuTotals() {
    const cpus = os.cpus();
    let idle = 0;
    let total = 0;
    for (const c of cpus) {
      idle += c.times.idle;
      total += c.times.user + c.times.nice + c.times.sys + c.times.irq + c.times.idle;
    }
    return { idle, total };
  }

  sampleCpuPct() {
    const cur = this.readCpuTotals();
    const idleDiff = cur.idle - this.prevCpuTimes.idle;
    const totalDiff = cur.total - this.prevCpuTimes.total;
    this.prevCpuTimes = cur;
    if (totalDiff <= 0) return 0;
    return Math.max(0, Math.min(100, Math.round((1 - idleDiff / totalDiff) * 100)));
  }

  start(callback) {
    this.stop();
    this.onData = callback;

    // Persistent hidden PowerShell watcher polling Windows GPU & VRAM counters every 2s
    const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$totalBytes = (Get-ItemProperty 'HKLM:\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*' -Name 'HardwareInformation.qwMemorySize' | Select-Object -ExpandProperty 'HardwareInformation.qwMemorySize' -First 1)
if (-not $totalBytes) {
  $totalBytes = (Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty AdapterRAM -First 1)
}
$totalMb = [math]::Round([double]$totalBytes / 1MB)
while ($true) {
  $gpuVal = 0
  $vramMb = 0
  try {
    $eng = (Get-Counter '\\GPU Engine(*)\\Utilization Percentage').CounterSamples | Where-Object { $_.InstanceName -match 'engtype_3D|engtype_Video|engtype_Compute|engtype_Copy' }
    if ($eng) {
      $sum = ($eng | Measure-Object CookedValue -Sum).Sum
      $gpuVal = [math]::Min(100, [math]::Round($sum))
    }
  } catch {}
  try {
    $mem = (Get-Counter '\\GPU Adapter Memory(*)\\Dedicated Usage').CounterSamples
    if ($mem) {
      $vramMb = [math]::Round(($mem | Measure-Object CookedValue -Sum).Sum / 1MB)
    }
  } catch {}
  $obj = [PSCustomObject]@{ gpu = [int]$gpuVal; vramUsedMb = [int]$vramMb; vramTotalMb = [int]$totalMb }
  Write-Output ($obj | ConvertTo-Json -Compress)
  [Console]::Out.Flush()
  Start-Sleep -Seconds 2
}
`;

    try {
      this.psProc = spawn(
        'powershell',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
        { windowsHide: true }
      );

      let buf = '';
      this.psProc.stdout.on('data', (chunk) => {
        buf += chunk.toString();
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() || '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('{')) continue;
          try {
            const parsed = JSON.parse(trimmed);
            if (typeof parsed.gpu === 'number') this.gpuPct = parsed.gpu;
            if (typeof parsed.vramUsedMb === 'number') this.vramUsedMb = parsed.vramUsedMb;
            if (typeof parsed.vramTotalMb === 'number' && parsed.vramTotalMb > 0) {
              this.vramTotalMb = parsed.vramTotalMb;
            }
          } catch {}
        }
      });

      this.psProc.on('error', () => {});
    } catch {}

    // Emit unified snapshot every 2 seconds
    this.interval = setInterval(() => {
      if (!this.onData) return;
      this.onData({
        cpuPct: this.sampleCpuPct(),
        gpuPct: this.gpuPct,
        vramUsedMb: this.vramUsedMb,
        vramTotalMb: this.vramTotalMb
      });
    }, 2000);
  }

  stop() {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
    if (this.psProc) {
      try { this.psProc.kill('SIGKILL'); } catch {}
      this.psProc = null;
    }
    this.onData = null;
  }
}

module.exports = SystemMonitor;
