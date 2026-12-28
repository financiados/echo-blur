const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');

const ffmpegPath = require('ffmpeg-static').replace('app.asar', 'app.asar.unpacked');
const ffprobePath = require('ffprobe-static').path.replace('app.asar', 'app.asar.unpacked');
const vsEngine = require('./vs-engine');

let cachedCapabilities = null;
let cachedGpus = null;

/**
 * List Windows GPU device names cleanly.
 */
function detectGpuDevices() {
  if (cachedGpus) return Promise.resolve(cachedGpus);
  return new Promise((resolve) => {
    const proc = spawn(
      'powershell',
      ['-NoProfile', '-Command', 'Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name'],
      { windowsHide: true }
    );
    let out = '';
    proc.stdout.on('data', (d) => { out += d.toString(); });
    proc.on('error', () => {
      cachedGpus = ['GPU predeterminada'];
      resolve(cachedGpus);
    });
    proc.on('close', () => {
      const list = out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      cachedGpus = list.length ? list : ['GPU predeterminada'];
      resolve(cachedGpus);
    });
  });
}

/**
 * Probe a video file with ffprobe and return metadata.
 */
function probeVideo(filePath) {
  return new Promise((resolve, reject) => {
    const args = [
      '-v', 'quiet',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      filePath
    ];

    const proc = spawn(ffprobePath, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (d) => { stdout += d.toString(); });
    proc.stderr.on('data', (d) => { stderr += d.toString(); });

    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code !== 0) {
        return reject(new Error(stderr || `ffprobe exited with code ${code}`));
      }
      try {
        const data = JSON.parse(stdout);
        const videoStream = (data.streams || []).find((s) => s.codec_type === 'video');
        const audioStream = (data.streams || []).find((s) => s.codec_type === 'audio');
        if (!videoStream) {
          return reject(new Error('El archivo no contiene pista de video.'));
        }

        let fps = 60;
        const rateStr = videoStream.avg_frame_rate || videoStream.r_frame_rate || '60/1';
        if (rateStr.includes('/')) {
          const [num, den] = rateStr.split('/').map(Number);
          if (den && num) fps = Math.round((num / den) * 100) / 100;
        } else {
          const parsed = Number(rateStr);
          if (!Number.isNaN(parsed) && parsed > 0) fps = parsed;
        }

        const duration = Number(data.format?.duration || videoStream.duration || 0);
        const size = Number(data.format?.size || 0);

        resolve({
          width: videoStream.width || 1920,
          height: videoStream.height || 1080,
          fps: Math.max(1, Math.min(fps, 1000)),
          duration,
          size,
          hasAudio: Boolean(audioStream),
          codec: videoStream.codec_name || 'unknown'
        });
      } catch (err) {
        reject(err);
      }
    });
  });
}

/**
 * Generate a fast JPEG thumbnail for a clip in the temp cache.
 */
function generateThumbnail(filePath, duration) {
  return new Promise((resolve, reject) => {
    const thumbDir = path.join(os.tmpdir(), 'echo-blur-cache', 'thumbs');
    fs.mkdirSync(thumbDir, { recursive: true });

    const hash = crypto.createHash('md5').update(`${filePath}-${Date.now()}`).digest('hex');
    const outPath = path.join(thumbDir, `${hash}.jpg`);
    const seekSec = duration > 1.5 ? Math.min(duration * 0.12, 1.5) : 0;

    const args = [
      '-y',
      '-noaccurate_seek',
      '-ss', String(seekSec.toFixed(2)),
      '-i', filePath,
      '-vframes', '1',
      '-vf', 'scale=280:-2:flags=fast_bilinear',
      '-q:v', '6',
      outPath
    ];

    const proc = spawn(ffmpegPath, args, { windowsHide: true });
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0 && fs.existsSync(outPath)) {
        resolve(outPath);
      } else {
        reject(new Error(stderr || 'No se pudo generar miniatura.'));
      }
    });
  });
}

function testEncoder(encoderName) {
  return new Promise((resolve) => {
    const args = [
      '-v', 'error',
      '-f', 'lavfi',
      '-i', 'color=c=black:s=256x256:d=0.05:r=30',
      '-frames:v', '1',
      '-c:v', encoderName,
      '-f', 'null',
      '-'
    ];
    const proc = spawn(ffmpegPath, args, { windowsHide: true });
    const timer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch {}
      resolve(false);
    }, 3000);

    proc.on('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      resolve(code === 0);
    });
  });
}

/**
 * Probe exact hardware capabilities for H.264, H.265/HEVC, and AV1 across AMD, NVIDIA & Intel.
 */
async function detectHardwareEncoder() {
  if (cachedCapabilities) return cachedCapabilities;

  const vendors = [
    { vendor: 'nvidia', label: 'NVIDIA NVENC', h264: 'h264_nvenc', hevc: 'hevc_nvenc', av1: 'av1_nvenc' },
    { vendor: 'amd', label: 'AMD AMF', h264: 'h264_amf', hevc: 'hevc_amf', av1: 'av1_amf' },
    { vendor: 'intel', label: 'Intel QSV', h264: 'h264_qsv', hevc: 'hevc_qsv', av1: 'av1_qsv' }
  ];

  let activeVendor = null;
  for (const v of vendors) {
    if (await testEncoder(v.h264)) {
      activeVendor = v;
      break;
    }
  }

  let hevcHw = false;
  let av1Hw = false;
  if (activeVendor) {
    [hevcHw, av1Hw] = await Promise.all([
      testEncoder(activeVendor.hevc),
      testEncoder(activeVendor.av1)
    ]);
  }

  const vs = vsEngine.detectVapourSynth();
  const codecs = {
    h264: {
      hw: Boolean(activeVendor),
      hwName: activeVendor ? activeVendor.h264 : null,
      cpuName: 'libx264',
      label: activeVendor ? `H.264 (${activeVendor.label})` : 'H.264 (CPU)'
    },
    hevc: {
      hw: hevcHw,
      hwName: hevcHw ? activeVendor.hevc : null,
      cpuName: 'libx265',
      label: hevcHw ? `H.265 / HEVC (${activeVendor.label})` : 'H.265 / HEVC (CPU)'
    },
    av1: {
      hw: av1Hw,
      hwName: av1Hw ? activeVendor.av1 : null,
      cpuName: 'libaom-av1',
      label: av1Hw ? `AV1 (${activeVendor.label})` : 'AV1 (CPU)'
    }
  };

  cachedCapabilities = {
    name: activeVendor ? activeVendor.h264 : 'libx264',
    hevc: hevcHw ? activeVendor.hevc : 'libx265',
    av1: av1Hw ? activeVendor.av1 : 'libaom-av1',
    vendor: activeVendor ? activeVendor.vendor : 'cpu',
    vsAvailable: vs.available,
    hasSvp: Boolean(vs.hasSvp),
    hasRife: Boolean(vs.hasRife),
    codecs,
    label: vs.available
      ? `SVP GPU · ${activeVendor ? activeVendor.label : 'CPU'}`
      : activeVendor
        ? activeVendor.label
        : 'CPU (x264)'
  };

  return cachedCapabilities;
}

function parseBound(boundStr) {
  const match = String(boundStr || '[0,2]').match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (!match) return [0, 2];
  const a = Number(match[1]);
  const b = Number(match[2]);
  return Number.isFinite(a) && Number.isFinite(b) && a !== b ? [a, b] : [0, 2];
}

function computeFrameCount(options, isPreview = false) {
  if (options.blurEnabled === false) return 1;
  if (options.frameCountMode === 'manual') {
    return Math.max(3, Math.min(31, Number(options.manualBlurFrames || 13)));
  }
  const shutterAngle = Math.max(0, Math.min(360, Number(options.shutterAngle ?? Math.round((options.amount ?? 160) * 1.8))));
  if (shutterAngle <= 0) return 1;

  const intensity = shutterAngle / 180; // 0..2
  const interpOn = options.interpolationEnabled !== false && String(options.interpolation || 'No') !== 'No';

  if (isPreview) {
    return Math.max(2, Math.min(12, Math.round(2 + intensity * 4.5)));
  }
  if (!interpOn) {
    return Math.max(2, Math.min(12, Math.round(2 + intensity * 4.5)));
  }
  const interpNum = Number(options.interpolatedFps || options.interpolation) || 600;
  if (interpNum >= 1800) return Math.max(4, Math.min(16, Math.round(4 + intensity * 6)));
  if (interpNum >= 900) return Math.max(3, Math.min(14, Math.round(3 + intensity * 5)));
  return Math.max(3, Math.min(12, Math.round(2 + intensity * 4.5)));
}

function computeWeightsArray(frameCount, options = {}) {
  const n = Math.max(1, frameCount);
  const mode = options.blurWeighting || options.curve || 'equal';

  if (mode === 'custom' && Array.isArray(options.customWeights) && options.customWeights.length >= 2) {
    const src = options.customWeights;
    const out = [];
    for (let i = 0; i < n; i++) {
      const pos = (i / Math.max(1, n - 1)) * (src.length - 1);
      const lo = Math.floor(pos);
      const hi = Math.min(src.length - 1, Math.ceil(pos));
      const frac = pos - lo;
      const v = src[lo] * (1 - frac) + src[hi] * frac;
      out.push(Math.max(0.02, Math.min(1, v)));
    }
    return out;
  }

  const weights = [];
  const stdDev = Math.max(0.1, Number(options.gaussianStdDev ?? 1.0));
  const mean = Number(options.gaussianMean ?? 2.0);
  const [bMin, bMax] = parseBound(options.gaussianBound);

  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    let w = 1;

    if (mode === 'equal') {
      w = 1;
    } else if (mode === 'vegas') {
      const edge = Math.min(t, 1 - t) * 4;
      w = Math.min(1, 0.35 + 0.65 * Math.min(1, edge));
    } else if (mode === 'ascending' || mode === 'trail') {
      w = 0.15 + 0.85 * Math.pow(t, 1.4);
    } else if (mode === 'descending') {
      w = 0.15 + 0.85 * Math.pow(1 - t, 1.4);
    } else if (mode === 'pyramid') {
      w = Math.max(0.1, 1 - Math.abs(t - 0.5) * 1.7);
    } else if (mode === 'gaussian_sym') {
      const x = (t - 0.5) * 4;
      w = Math.exp(-0.5 * Math.pow(x / stdDev, 2));
    } else if (mode === 'gaussian_reverse') {
      const x = (t - 0.5) * 4;
      const bell = Math.exp(-0.5 * Math.pow(x / Math.max(0.5, stdDev), 2));
      w = 0.15 + 0.85 * (1 - bell);
    } else {
      const x = bMin + t * (bMax - bMin);
      w = Math.exp(-0.5 * Math.pow((x - mean) / stdDev, 2));
    }
    weights.push(Math.max(0.02, w));
  }

  const maxW = Math.max(...weights, 0.0001);
  return weights.map((w) => Number((w / maxW).toFixed(4)));
}

function buildScaleFilter(resolution, isPreview) {
  if (isPreview) return "scale='min(640,iw)':-2:flags=fast_bilinear";
  const r = String(resolution || 'original').toLowerCase();
  if (r === '2160p') return 'scale=-2:2160:flags=lanczos';
  if (r === '1440p') return 'scale=-2:1440:flags=lanczos';
  if (r === '1080p') return 'scale=-2:1080:flags=lanczos';
  if (r === '720p') return 'scale=-2:720:flags=lanczos';
  return 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
}

/**
 * FFmpeg fallback filter graph (used when VapourSynth is absent or user explicitly picks CPU MCI).
 */
function buildBlurFilterGraph(options, isPreview = false) {
  const blurOn = options.blurEnabled !== false;
  const shutterAngle = Math.max(0, Math.min(360, Number(options.shutterAngle ?? Math.round((options.amount ?? 160) * 1.8))));
  const targetFps = Math.max(15, Math.min(240, Number(options.fps || 120)));
  const sourceFps = Number(options.sourceFps || 60);
  const interpOn = options.interpolationEnabled !== false && String(options.interpolation || 'No') !== 'No';
  const interpMethod = String(options.interpolationMethod || 'svp');
  const interpFpsSetting = Number(options.interpolatedFps || options.interpolation) || 600;
  const blurGamma = Math.max(0.1, Math.min(3.0, Number(options.blurGamma ?? 1.0)));

  const filters = [buildScaleFilter(options.resolution, isPreview)];

  if (!isPreview && options.deduplicate) {
    const thr = Number(options.deduplicateThreshold ?? 0.001);
    const hi = Math.max(64, Math.min(1536, Math.round(thr * 768000)));
    filters.push(`mpdecimate=hi=${hi}:lo=${Math.round(hi * 0.5)}:frac=0.33`);
  }

  if (!isPreview && options.timescaleEnabled) {
    const inTs = Math.max(0.25, Math.min(4.0, Number(options.inputTimescale ?? 1.0)));
    if (Math.abs(inTs - 1.0) > 0.01) {
      filters.push(`setpts=PTS/${inTs.toFixed(4)}`);
    }
  }

  if (blurOn && shutterAngle > 0 && Math.abs(blurGamma - 1.0) > 0.02) {
    filters.push(`eq=gamma=${blurGamma.toFixed(2)}`);
  }

  if (blurOn && shutterAngle > 0) {
    const frames = computeFrameCount(options, isPreview);
    const weights = computeWeightsArray(frames, options).join(' ');

    if (isPreview) {
      if (interpOn && sourceFps < 90) {
        filters.push(`fps=${Math.min(120, Math.round(sourceFps * 2))}`);
      }
      filters.push(`tmix=frames=${frames}:weights='${weights}'`);
      filters.push(`fps=${Math.min(targetFps, 60)}`);
    } else if (!interpOn) {
      filters.push(`tmix=frames=${frames}:weights='${weights}'`);
      filters.push(`fps=${targetFps}`);
    } else if (interpMethod === 'mci') {
      const midFps = Math.min(Math.max(targetFps, interpFpsSetting >= 1800 ? 180 : 120), 240);
      const scd = options.sceneDetection !== false ? 'fdiff' : 'none';
      filters.push(`minterpolate=fps=${midFps}:mi_mode=mci:mc_mode=obmc:me_mode=bilat:me=epzs:mb_size=16:search_param=12:scd=${scd}`);
      filters.push(`tmix=frames=${frames}:weights='${weights}'`);
      filters.push(`fps=${targetFps}`);
    } else {
      const mult = interpFpsSetting >= 1800 ? 3 : 2;
      const midFps = Math.min(Math.max(targetFps, Math.round(sourceFps * mult)), 180);
      if (interpFpsSetting >= 1800 && midFps > sourceFps) {
        filters.push(`minterpolate=fps=${midFps}:mi_mode=blend`);
      } else if (midFps > sourceFps) {
        filters.push(`fps=${midFps}`);
      }
      filters.push(`tmix=frames=${frames}:weights='${weights}'`);
      filters.push(`fps=${targetFps}`);
    }
  } else {
    filters.push(`fps=${isPreview ? Math.min(targetFps, 60) : targetFps}`);
  }

  if (!isPreview && options.timescaleEnabled) {
    const outTs = Math.max(0.25, Math.min(4.0, Number(options.outputTimescale ?? 1.0)));
    if (Math.abs(outTs - 1.0) > 0.01) {
      filters.push(`setpts=PTS/${outTs.toFixed(4)}`);
    }
  }

  if (!isPreview && options.filtersEnabled && options.customFfmpegFilters && options.customFfmpegFilters.trim()) {
    filters.push(options.customFfmpegFilters.trim());
  }

  filters.push('format=yuv420p');
  return filters.join(',');
}

function buildAudioArgs(options, isPreview = false) {
  if (isPreview) return ['-c:a', 'aac', '-b:a', '96k'];

  const tsOn = Boolean(options.timescaleEnabled);
  const inTs = tsOn ? Math.max(0.25, Math.min(4.0, Number(options.inputTimescale ?? 1.0))) : 1.0;
  const outTs = tsOn ? Math.max(0.25, Math.min(4.0, Number(options.outputTimescale ?? 1.0))) : 1.0;
  const totalSpeed = inTs * outTs;

  if (!tsOn || Math.abs(totalSpeed - 1.0) <= 0.01) {
    return ['-c:a', 'copy'];
  }

  if (options.adjustAudioPitch) {
    const rate = Math.round(48000 * totalSpeed);
    return ['-af', `asetrate=${rate},aresample=48000`, '-c:a', 'aac', '-b:a', '192k'];
  }

  const parts = [];
  let rem = totalSpeed;
  while (rem > 2.0) { parts.push('atempo=2.0'); rem /= 2.0; }
  while (rem < 0.5) { parts.push('atempo=0.5'); rem /= 0.5; }
  parts.push(`atempo=${rem.toFixed(4)}`);
  return ['-af', parts.join(','), '-c:a', 'aac', '-b:a', '192k'];
}

/**
 * Build encoder args supporting H.264, H.265/HEVC, AV1 (GPU & CPU) and CRF vs Target Bitrate.
 */
function buildEncoderArgs(encoderInfo, options, isPreview = false) {
  const useGpuPreview = isPreview && options.gpuPreview !== false && encoderInfo && encoderInfo.vendor !== 'cpu';
  if (isPreview) {
    if (useGpuPreview && encoderInfo.vendor === 'amd') {
      return ['-c:v', 'h264_amf', '-usage', 'lowlatency', '-quality', 'speed', '-rc', 'cqp', '-qp_i', '25', '-qp_p', '25', '-movflags', '+faststart'];
    }
    if (useGpuPreview && encoderInfo.vendor === 'nvidia') {
      return ['-c:v', 'h264_nvenc', '-preset', 'p1', '-rc', 'vbr', '-cq', '25', '-b:v', '0', '-movflags', '+faststart'];
    }
    if (useGpuPreview && encoderInfo.vendor === 'intel') {
      return ['-c:v', 'h264_qsv', '-global_quality', '25', '-movflags', '+faststart'];
    }
    return ['-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'fastdecode', '-crf', '26', '-movflags', '+faststart'];
  }

  const codecChoice = String(options.encodePreset || 'h264').toLowerCase();
  const codecCap = encoderInfo.codecs?.[codecChoice] || encoderInfo.codecs?.h264;
  const useGpu = options.gpuEncoding !== false && Boolean(codecCap?.hw);
  const rateControl = String(options.rateControl || 'crf'); // 'crf' | 'bitrate'
  const bitrateMbps = Math.max(2, Math.min(200, Number(options.bitrateMbps || 20)));
  const qpVal = Math.max(0, Math.min(51, Math.round(Number(options.qualityCrf ?? 16))));
  const qualityTier = String(options.quality || 'Alta');

  if (useGpu && codecCap?.hwName) {
    const codec = codecCap.hwName;
    if (encoderInfo.vendor === 'amd') {
      const amfQuality = qualityTier === 'Máxima' ? 'quality' : qualityTier === 'Normal' ? 'speed' : 'balanced';
      if (rateControl === 'bitrate') {
        return [
          '-c:v', codec,
          '-usage', 'transcoding',
          '-quality', amfQuality,
          '-rc', 'vbr_peak',
          '-b:v', `${bitrateMbps}M`,
          '-maxrate', `${Math.round(bitrateMbps * 1.35)}M`,
          '-bufsize', `${Math.round(bitrateMbps * 2)}M`,
          '-movflags', '+faststart'
        ];
      }
      const amfQp = Math.max(12, Math.min(51, qpVal + 4));
      return [
        '-c:v', codec,
        '-usage', 'transcoding',
        '-quality', amfQuality,
        '-rc', 'cqp',
        '-qp_i', String(amfQp),
        '-qp_p', String(amfQp),
        ...(codecChoice === 'h264' ? ['-qp_b', String(amfQp)] : []),
        '-movflags', '+faststart'
      ];
    }

    if (encoderInfo.vendor === 'nvidia') {
      const preset = qualityTier === 'Máxima' ? 'p6' : qualityTier === 'Normal' ? 'p2' : 'p4';
      if (rateControl === 'bitrate') {
        return [
          '-c:v', codec, '-preset', preset, '-rc', 'vbr',
          '-b:v', `${bitrateMbps}M`, '-maxrate', `${Math.round(bitrateMbps * 1.35)}M`,
          '-bufsize', `${Math.round(bitrateMbps * 2)}M`, '-movflags', '+faststart'
        ];
      }
      return ['-c:v', codec, '-preset', preset, '-rc', 'vbr', '-cq', String(qpVal), '-b:v', '0', '-movflags', '+faststart'];
    }

    if (encoderInfo.vendor === 'intel') {
      if (rateControl === 'bitrate') {
        return ['-c:v', codec, '-b:v', `${bitrateMbps}M`, '-maxrate', `${Math.round(bitrateMbps * 1.35)}M`, '-movflags', '+faststart'];
      }
      return ['-c:v', codec, '-global_quality', String(qpVal), '-movflags', '+faststart'];
    }
  }

  // CPU encoders: libx264, libx265, libaom-av1
  if (codecChoice === 'av1') {
    const cpuUsed = qualityTier === 'Máxima' ? '4' : qualityTier === 'Normal' ? '8' : '6';
    if (rateControl === 'bitrate') {
      return ['-c:v', 'libaom-av1', '-cpu-used', cpuUsed, '-row-mt', '1', '-b:v', `${bitrateMbps}M`, '-movflags', '+faststart'];
    }
    return ['-c:v', 'libaom-av1', '-cpu-used', cpuUsed, '-row-mt', '1', '-crf', String(Math.min(63, qpVal + 10)), '-b:v', '0', '-movflags', '+faststart'];
  }

  const cpuCodec = codecChoice === 'hevc' ? 'libx265' : 'libx264';
  const preset = qualityTier === 'Máxima' ? 'medium' : qualityTier === 'Normal' ? 'ultrafast' : 'veryfast';
  if (rateControl === 'bitrate') {
    return ['-c:v', cpuCodec, '-preset', preset, '-b:v', `${bitrateMbps}M`, '-maxrate', `${Math.round(bitrateMbps * 1.35)}M`, '-bufsize', `${Math.round(bitrateMbps * 2)}M`, '-movflags', '+faststart'];
  }
  return ['-c:v', cpuCodec, '-preset', preset, '-crf', String(qpVal), '-movflags', '+faststart'];
}

/**
 * Generate GPU-accelerated live preview clip.
 */
async function renderPreview(inputPath, options, duration, startSec = 0, onProgress) {
  const encoderInfo = await detectHardwareEncoder();
  const previewDir = path.join(os.tmpdir(), 'echo-blur-cache', 'previews');
  fs.mkdirSync(previewDir, { recursive: true });

  const hash = crypto
    .createHash('md5')
    .update(JSON.stringify({ inputPath, options, startSec, t: Date.now() }))
    .digest('hex');
  const outPath = path.join(previewDir, `preview_${hash}.mp4`);

  const vsEnv = vsEngine.detectVapourSynth();
  if (vsEnv.available && options.interpolationMethod !== 'mci') {
    const encArgs = buildEncoderArgs(encoderInfo, options, true);
    const audioArgs = buildAudioArgs(options, true);
    const task = vsEngine.runVapourSynthPipeline({
      inputPath,
      outPath,
      options,
      encoderArgs: encArgs,
      audioArgs,
      isPreview: true,
      previewStartSec: startSec || 0,
      onProgress
    });

    // If GPU preview encode fails, retry cleanly with libx264 ultrafast
    const safePromise = task.promise.catch((err) => {
      if (err.message === 'CANCELLED') throw err;
      if (options.gpuPreview !== false && !options._previewCpuFallback) {
        return renderPreview(
          inputPath,
          { ...options, gpuPreview: false, _previewCpuFallback: true },
          duration,
          startSec,
          onProgress
        ).then((t) => t.promise);
      }
      throw err;
    });

    return { promise: safePromise, cancel: task.cancel };
  }

  const previewDuration = duration > 0 ? Math.min(duration, 6) : 6;
  const safeStart = duration > 7 ? Math.max(0, Math.min(startSec, duration - previewDuration)) : 0;
  const vf = buildBlurFilterGraph(options, true);
  const encArgs = buildEncoderArgs(encoderInfo, options, true);
  const audioArgs = buildAudioArgs(options, true);

  const args = [
    '-y',
    '-threads', '0',
    ...(safeStart > 0.2 ? ['-ss', safeStart.toFixed(2)] : []),
    '-i', inputPath,
    '-t', String(previewDuration.toFixed(2)),
    '-vf', vf,
    ...encArgs,
    ...audioArgs,
    '-progress', 'pipe:1',
    '-nostats',
    outPath
  ];

  const proc = spawn(ffmpegPath, args, { windowsHide: true });
  let cancelled = false;
  let stderr = '';

  const promise = new Promise((resolve, reject) => {
    let buffer = '';
    proc.stdout.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (line.startsWith('out_time_us=')) {
          const us = Number(line.split('=')[1]);
          if (!Number.isNaN(us) && previewDuration > 0 && onProgress) {
            const pct = Math.max(0, Math.min(99, Math.round((us / 1_000_000 / previewDuration) * 100)));
            onProgress(pct);
          }
        }
      }
    });

    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (cancelled) {
        try { fs.unlinkSync(outPath); } catch {}
        return reject(new Error('CANCELLED'));
      }
      if (code === 0 && fs.existsSync(outPath)) {
        if (onProgress) onProgress(100);
        resolve(outPath);
      } else {
        reject(new Error(stderr.slice(-500) || `FFmpeg preview falló (código ${code})`));
      }
    });
  });

  return {
    promise,
    cancel: () => {
      cancelled = true;
      try { proc.kill('SIGKILL'); } catch {}
    }
  };
}

function resolveOutputPath(inputPath, options) {
  const parsed = path.parse(inputPath);
  const customDir = (options.outputPath || options.customOutputDir || '').trim();
  const dir = customDir && fs.existsSync(customDir) ? customDir : parsed.dir;

  const extRaw = String(options.container || 'mp4').replace(/^\./, '').toLowerCase();
  const ext = ['mp4', 'mkv', 'mov'].includes(extRaw) ? extRaw : 'mp4';

  let suffix = (options.suffix || '_blur').replace(/[<>:"/\\|?*]/g, '');
  if (options.detailedFilenames) {
    const shutter = Math.round(Number(options.shutterAngle ?? 180));
    const fps = Math.round(Number(options.fps || 120));
    const codec = String(options.encodePreset || 'h264');
    suffix = `_blur_${shutter}deg_${fps}fps_${codec}`;
  }

  let candidate = path.join(dir, `${parsed.name}${suffix}.${ext}`);
  let counter = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${parsed.name}${suffix}_${counter}.${ext}`);
    counter++;
  }
  return candidate;
}

/**
 * Render final blurred video with full codec/resolution/bitrate/adaptive support.
 */
async function renderFinalClip(inputPath, options, duration, onProgress) {
  const encoderInfo = await detectHardwareEncoder();
  const outPath = resolveOutputPath(inputPath, options);
  const encArgs = buildEncoderArgs(encoderInfo, options, false);
  const audioArgs = buildAudioArgs(options, false);
  const codecChoice = String(options.encodePreset || 'h264').toLowerCase();
  const codecCap = encoderInfo.codecs?.[codecChoice] || encoderInfo.codecs?.h264;
  const usedCodecLabel = options.gpuEncoding !== false && codecCap?.hw ? codecCap.hwName : codecCap?.cpuName || 'libx264';

  const vsEnv = vsEngine.detectVapourSynth();
  if (vsEnv.available && options.interpolationMethod !== 'mci') {
    const task = vsEngine.runVapourSynthPipeline({
      inputPath,
      outPath,
      options,
      encoderArgs: encArgs,
      audioArgs,
      isPreview: false,
      onProgress
    });

    const wrappedPromise = task.promise
      .then((finalPath) => ({
        outputPath: finalPath,
        encoderUsed: `${options.interpolationMethod === 'rife' ? 'RIFE' : 'SVP'}+${usedCodecLabel}`
      }))
      .catch((err) => {
        if (err.message === 'CANCELLED') throw err;
        if (options.gpuEncoding !== false && !options._cpuFallback) {
          return renderFinalClip(
            inputPath,
            { ...options, gpuEncoding: false, _cpuFallback: true },
            duration,
            onProgress
          ).then((t) => t.promise);
        }
        throw err;
      });

    return { promise: wrappedPromise, cancel: task.cancel };
  }

  const vf = buildBlurFilterGraph(options, false);
  const hwDecodeArgs = options.gpuDecoding !== false && encoderInfo.vendor !== 'cpu'
    ? ['-hwaccel', 'd3d11va']
    : [];

  const tsOn = Boolean(options.timescaleEnabled);
  const totalSpeed = tsOn
    ? Math.max(0.25, Math.min(4.0, Number(options.inputTimescale ?? 1.0))) *
      Math.max(0.25, Math.min(4.0, Number(options.outputTimescale ?? 1.0)))
    : 1.0;
  const expectedDuration = duration > 0 ? duration / totalSpeed : duration;

  const args = [
    '-y',
    '-threads', '0',
    ...hwDecodeArgs,
    '-i', inputPath,
    '-vf', vf,
    ...encArgs,
    ...audioArgs,
    '-progress', 'pipe:1',
    '-nostats',
    outPath
  ];

  const proc = spawn(ffmpegPath, args, { windowsHide: true });
  let cancelled = false;
  let stderr = '';

  const promise = new Promise((resolve, reject) => {
    let buffer = '';
    proc.stdout.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (line.startsWith('out_time_us=')) {
          const us = Number(line.split('=')[1]);
          if (!Number.isNaN(us) && expectedDuration > 0 && onProgress) {
            const pct = Math.max(0, Math.min(99, Math.round((us / 1_000_000 / expectedDuration) * 100)));
            onProgress(pct);
          }
        }
      }
    });

    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (cancelled) {
        try { fs.unlinkSync(outPath); } catch {}
        return reject(new Error('CANCELLED'));
      }
      if (code === 0 && fs.existsSync(outPath)) {
        if (options.copyDates) {
          try {
            const stat = fs.statSync(inputPath);
            fs.utimesSync(outPath, stat.atime, stat.mtime);
          } catch {}
        }
        if (onProgress) onProgress(100);
        resolve({ outputPath: outPath, encoderUsed: usedCodecLabel });
      } else {
        if ((options.gpuEncoding !== false || options.gpuDecoding !== false) && !options._cpuFallback) {
          renderFinalClip(
            inputPath,
            { ...options, gpuEncoding: false, gpuDecoding: false, _cpuFallback: true },
            duration,
            onProgress
          )
            .then((task) => task.promise)
            .then(resolve)
            .catch(reject);
          return;
        }
        reject(new Error(stderr.slice(-600) || `FFmpeg falló con código ${code}`));
      }
    });
  });

  return {
    promise,
    cancel: () => {
      cancelled = true;
      try { proc.kill('SIGKILL'); } catch {}
    }
  };
}

function cleanupTempCache() {
  try {
    const cacheDir = path.join(os.tmpdir(), 'echo-blur-cache');
    if (fs.existsSync(cacheDir)) {
      fs.rmSync(cacheDir, { recursive: true, force: true });
    }
  } catch {}
}

module.exports = {
  detectGpuDevices,
  probeVideo,
  generateThumbnail,
  detectHardwareEncoder,
  computeFrameCount,
  computeWeightsArray,
  renderPreview,
  renderFinalClip,
  cleanupTempCache
};
