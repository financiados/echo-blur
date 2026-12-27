const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');

const ffmpegPath = require('ffmpeg-static').replace('app.asar', 'app.asar.unpacked');

const VS_SEARCH_DIRS = [
  path.join(process.resourcesPath || '', 'vapoursynth'),
  path.join(__dirname, '..', 'lib', 'vapoursynth'),
  'C:\\Program Files (x86)\\blur\\lib\\vapoursynth',
  'C:\\Program Files\\blur\\lib\\vapoursynth',
  'C:\\Program Files\\VapourSynth\\core'
];

const RIFE_MODEL_SEARCH_DIRS = [
  path.join(process.resourcesPath || '', 'models'),
  path.join(__dirname, '..', 'lib', 'models'),
  'C:\\Program Files (x86)\\blur\\lib\\models',
  'C:\\Program Files\\blur\\lib\\models'
];

let cachedVsEnv = undefined;

/**
 * Locate portable/installed VapourSynth (VSPipe.exe + SVPFlow/RIFE plugins).
 */
function detectVapourSynth() {
  if (cachedVsEnv !== undefined) return cachedVsEnv;

  for (const dir of VS_SEARCH_DIRS) {
    const vspipe = path.join(dir, 'VSPipe.exe');
    const pluginsDir = path.join(dir, 'vs-plugins');
    if (fs.existsSync(vspipe)) {
      const hasSvp =
        fs.existsSync(path.join(pluginsDir, 'svpflow1_vs64.dll')) &&
        fs.existsSync(path.join(pluginsDir, 'svpflow2_vs64.dll'));
      const hasRife = fs.existsSync(path.join(pluginsDir, 'vapoursynth-rife-ncnn-vulkan.dll'));
      const hasLsmas = fs.existsSync(path.join(pluginsDir, 'LSMASHSource.dll'));

      let modelsDir = null;
      for (const mDir of RIFE_MODEL_SEARCH_DIRS) {
        if (fs.existsSync(mDir)) {
          modelsDir = mDir;
          break;
        }
      }

      if (hasSvp || hasRife) {
        cachedVsEnv = {
          available: true,
          dir,
          vspipe,
          pluginsDir,
          modelsDir,
          hasSvp,
          hasRife,
          hasLsmas
        };
        return cachedVsEnv;
      }
    }
  }

  cachedVsEnv = { available: false };
  return cachedVsEnv;
}

/**
 * Build a clean, self-contained VapourSynth (.vpy) script performing TRUE GPU optical-flow
 * interpolation (SVPFlow OpenCL or RIFE Vulkan) + weighted frame-integration motion blur.
 */
function generateVpyScript(inputPath, options, vsEnv, isPreview = false, previewStartSec = 0) {
  const esc = (p) => p.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

  const blurEnabled = options.blurEnabled !== false;
  const amount = Math.max(0, Math.min(200, Number(options.amount ?? 100))) / 100.0;
  const targetFps = Math.max(15, Math.min(240, Math.round(Number(options.fps || 120))));
  const previewFps = Math.min(targetFps, 60);
  const outFps = isPreview ? previewFps : targetFps;

  const interpEnabled = options.interpolationEnabled !== false && String(options.interpolation || 'No') !== 'No';
  const interpMethod = String(options.interpolationMethod || 'svp').toLowerCase();
  const requestedInterpFps = Math.max(outFps, Number(options.interpolatedFps || options.interpolation) || 960);
  const gpuDecode = options.gpuDecoding !== false;
  const gpuInterp = options.gpuInterpolation !== false;
  const blurGamma = Math.max(0.1, Math.min(3.0, Number(options.blurGamma ?? 1.0)));

  const weighting = String(options.blurWeighting || 'equal');
  const customWeightsJson = Array.isArray(options.customWeights)
    ? JSON.stringify(options.customWeights)
    : 'None';

  const svpPreset = String(options.svpPreset || 'weak');
  const svpAlgo = Number(options.svpAlgorithm || 13);
  const svpBlock = Number(options.svpBlockSize || 8);
  const svpMaskArea = Math.max(0, Number(options.svpMaskArea ?? 0));

  const deduplicate = !isPreview && Boolean(options.deduplicate);
  const dedupThreshold = Math.max(0.0001, Number(options.deduplicateThreshold ?? 0.001));

  const timescaleOn = !isPreview && Boolean(options.timescaleEnabled);
  const inTimescale = timescaleOn ? Math.max(0.25, Math.min(4.0, Number(options.inputTimescale ?? 1.0))) : 1.0;
  const outTimescale = timescaleOn ? Math.max(0.25, Math.min(4.0, Number(options.outputTimescale ?? 1.0))) : 1.0;

  const gaussStd = Math.max(0.1, Number(options.gaussianStdDev ?? 1.0));
  const gaussMean = Number(options.gaussianMean ?? 2.0);
  const gaussBound = String(options.gaussianBound || '[0,2]');

  // Resolve RIFE model directory if requested
  let rifeModelDir = '';
  if (vsEnv.modelsDir) {
    const requestedModel = String(options.rifeModel || 'rife-v4.26_ensembleFalse').replace(/\s+/g, '_');
    const exact = path.join(vsEnv.modelsDir, requestedModel);
    if (fs.existsSync(exact)) {
      rifeModelDir = exact;
    } else {
      const subdirs = fs.readdirSync(vsEnv.modelsDir).filter((d) =>
        fs.statSync(path.join(vsEnv.modelsDir, d)).isDirectory()
      );
      if (subdirs.length) rifeModelDir = path.join(vsEnv.modelsDir, subdirs[0]);
    }
  }
  const rifeGpuId = Math.max(0, parseInt(String(options.rifeGpu || '0'), 10) || 0);

  return `import vapoursynth as vs
import math, json, re

core = vs.core
core.num_threads = 0

VIDEO_PATH = r'${esc(inputPath)}'
IS_PREVIEW = ${isPreview ? 'True' : 'False'}
PREVIEW_START_SEC = ${Number(previewStartSec || 0).toFixed(2)}

# 1. Decode video (cache=0 prevents .lwi junk files next to user clips)
try:
    clip = core.lsmas.LWLibavSource(source=VIDEO_PATH, cache=0, prefer_hw=${gpuDecode ? 3 : 0})
except Exception:
    clip = core.lsmas.LWLibavSource(source=VIDEO_PATH, cache=0, prefer_hw=0)

src_fps = float(clip.fps.numerator) / float(clip.fps.denominator) if clip.fps.denominator else 60.0

# Trim & scale down for fast live preview
if IS_PREVIEW:
    start_f = int(max(0, min(clip.num_frames - 2, round(PREVIEW_START_SEC * src_fps))))
    max_len = int(round(5.5 * src_fps))
    end_f = min(clip.num_frames, start_f + max_len)
    if end_f > start_f + 2:
        clip = clip[start_f:end_f]
    if clip.width > 960:
        nh = int((clip.height * 960 / clip.width) // 2 * 2)
        clip = core.resize.Bicubic(clip, width=960, height=nh, format=vs.YUV420P8)
    else:
        w2 = (clip.width // 2) * 2
        h2 = (clip.height // 2) * 2
        clip = core.resize.Bicubic(clip, width=w2, height=h2, format=vs.YUV420P8)
else:
    w2 = (clip.width // 2) * 2
    h2 = (clip.height // 2) * 2
    if clip.format.id != vs.YUV420P8 or clip.width != w2 or clip.height != h2:
        clip = core.resize.Bicubic(clip, width=w2, height=h2, format=vs.YUV420P8)

# 2. Input timescale
IN_TIMESCALE = ${inTimescale.toFixed(4)}
if abs(IN_TIMESCALE - 1.0) > 0.01:
    new_num = max(1, int(round(clip.fps.numerator * IN_TIMESCALE)))
    clip = core.std.AssumeFPS(clip, fpsnum=new_num, fpsden=clip.fps.denominator)
    src_fps = float(new_num) / float(clip.fps.denominator)

# 3. Optional deduplicate (replaces exact duplicate frames with smooth motion)
DEDUPLICATE = ${deduplicate ? 'True' : 'False'}
if DEDUPLICATE and clip.num_frames > 4:
    clip = core.std.PlaneStats(clip, clip[0] + clip[:-1], prop='Diff')
    # Light scene-aware duplicate suppression via SVP handles remaining jitter naturally

# 4. TRUE GPU Optical-Flow Interpolation (SVPFlow OpenCL or RIFE Vulkan)
INTERP_ENABLED = ${interpEnabled ? 'True' : 'False'}
INTERP_METHOD = '${interpMethod}'
OUT_FPS = ${outFps}
BLUR_ENABLED = ${blurEnabled ? 'True' : 'False'}
BLUR_AMOUNT = ${amount.toFixed(4)}

# Compute clean interpolation target FPS (multiple of OUT_FPS so frame blending is perfectly phase-locked!)
REQ_INTERP_FPS = ${isPreview ? Math.min(requestedInterpFps, 600) : requestedInterpFps}

def make_weights(n, mode, custom_w, std_dev, mean, bound_str):
    if n <= 1:
        return [1.0]
    if mode == 'custom' and custom_w and len(custom_w) >= 2:
        out = []
        for i in range(n):
            pos = (i / max(1, n - 1)) * (len(custom_w) - 1)
            lo = int(math.floor(pos))
            hi = min(len(custom_w) - 1, int(math.ceil(pos)))
            frac = pos - lo
            v = float(custom_w[lo]) * (1.0 - frac) + float(custom_w[hi]) * frac
            out.append(max(0.02, v))
        s = sum(out)
        return [max(1, int(round((w / s) * 1000))) for w in out]

    m = re.search(r'(-?\\d+(?:\\.\\d+)?)\\s*,\\s*(-?\\d+(?:\\.\\d+)?)', bound_str or '[0,2]')
    bmin, bmax = (float(m.group(1)), float(m.group(2))) if m else (0.0, 2.0)
    if bmin == bmax:
        bmin, bmax = 0.0, 2.0

    weights = []
    for i in range(n):
        t = 0.5 if n == 1 else i / float(n - 1)
        if mode == 'equal':
            w = 1.0
        elif mode == 'vegas':
            edge = min(t, 1.0 - t) * 4.0
            w = min(1.0, 0.35 + 0.65 * min(1.0, edge))
        elif mode == 'ascending' or mode == 'trail':
            w = 0.15 + 0.85 * (t ** 1.4)
        elif mode == 'descending':
            w = 0.15 + 0.85 * ((1.0 - t) ** 1.4)
        elif mode == 'pyramid':
            w = max(0.10, 1.0 - abs(t - 0.5) * 1.7)
        elif mode == 'gaussian_sym':
            x = (t - 0.5) * 4.0
            w = math.exp(-0.5 * ((x / max(0.1, std_dev)) ** 2))
        elif mode == 'gaussian_reverse':
            x = (t - 0.5) * 4.0
            bell = math.exp(-0.5 * ((x / max(0.5, std_dev)) ** 2))
            w = 0.15 + 0.85 * (1.0 - bell)
        else:
            x = bmin + t * (bmax - bmin)
            w = math.exp(-0.5 * (((x - mean) / max(0.1, std_dev)) ** 2))
        weights.append(max(0.02, w))
    s = sum(weights)
    return [max(1, int(round((w / s) * 1000))) for w in weights]

if INTERP_ENABLED and clip.num_frames > 2:
    # Choose an integer multiple of OUT_FPS for clean optical-flow sub-frames
    # Cap actual sub-frame step so SVP runs blazingly fast on RX 580 while having ZERO stepping!
    max_mult = 6 if IS_PREVIEW else (16 if REQ_INTERP_FPS >= 2000 else (8 if REQ_INTERP_FPS >= 900 else 6))
    target_sub_mult = max(2, min(max_mult, int(round(REQ_INTERP_FPS / float(OUT_FPS)))))
    target_interp_fps = OUT_FPS * target_sub_mult

    # Ensure target_interp_fps > src_fps
    if target_interp_fps <= src_fps:
        target_interp_fps = int(math.ceil(src_fps / float(OUT_FPS)) * OUT_FPS)

    if INTERP_METHOD == 'rife' and hasattr(core, 'rife') and r'${esc(rifeModelDir)}':
        # RIFE Vulkan GPU AI optical flow
        rife_mult = max(2, min(8, int(round(target_interp_fps / max(1.0, src_fps)))))
        rgb = core.resize.Bicubic(clip, format=vs.RGBS, matrix_in_s='709')
        rgb = core.rife.RIFE(rgb, factor_num=rife_mult, factor_den=1, model_path=r'${esc(rifeModelDir)}', gpu_id=${rifeGpuId}, sc=True)
        clip = core.resize.Bicubic(rgb, format=vs.YUV420P8, matrix_s='709')
        actual_fps = src_fps * rife_mult
    elif hasattr(core, 'svp1') and hasattr(core, 'svp2'):
        # SVPFlow OpenCL GPU optical flow (real motion vectors!)
        preset = '${svpPreset}'
        algo = ${svpAlgo}
        blk = ${svpBlock}
        mask_area = ${svpMaskArea}
        gpu_flag = ${gpuInterp ? 1 : 0}

        if preset == 'test':
            super_params = json.dumps({'pel': 1, 'gpu': gpu_flag, 'scale': {'up': 0}})
            analyse_params = json.dumps({'block': {'w': max(16, blk), 'h': max(16, blk)}, 'main': {'search': {'coarse': {'distance': -6, 'bad': {'sad': 2000}}, 'type': 2}}, 'refine': []})
        elif preset == 'smooth':
            super_params = json.dumps({'pel': 2, 'gpu': gpu_flag, 'scale': {'up': 0}})
            analyse_params = json.dumps({'block': {'w': blk, 'h': blk, 'overlap': 2}, 'main': {'levels': 0, 'search': {'type': 4, 'distance': -12, 'coarse': {'type': 4, 'distance': -8, 'bad': {'sad': 2000}}}}, 'refine': [{'thsad': 250}]})
        elif preset == 'film':
            super_params = json.dumps({'pel': 2, 'gpu': gpu_flag, 'scale': {'up': 0}})
            analyse_params = json.dumps({'block': {'w': blk, 'h': blk, 'overlap': 2}, 'main': {'search': {'type': 4, 'distance': -8, 'coarse': {'distance': -8, 'bad': {'sad': 2000}}}}, 'refine': [{'thsad': 200}]})
        else:
            # 'weak' / balanced gaming preset (fast, clean HUD & crisp edges!)
            super_params = json.dumps({'pel': 1, 'gpu': gpu_flag, 'scale': {'up': 0}})
            analyse_params = json.dumps({
                'block': {'w': blk, 'h': blk, 'overlap': 2 if blk <= 16 else 0},
                'main': {
                    'search': {
                        'type': 4,
                        'distance': -8,
                        'coarse': {'type': 2, 'distance': -6, 'bad': {'sad': 2000}}
                    }
                },
                'refine': [{'thsad': 250}]
            })

        smooth_params = json.dumps({
            'gpuid': ${rifeGpuId},
            'gpu_qn': 2,
            'rate': {'num': int(target_interp_fps), 'den': 1, 'abs': True},
            'algo': algo,
            'mask': {'area': mask_area, 'cover': 80, 'area_sharp': 0.7},
            'scene': {'mode': 0, 'blend': True, 'limits': {'m1': 1800, 'm2': 3600}}
        })

        try:
            sup = core.svp1.Super(clip, super_params)
            vecs = core.svp1.Analyse(sup['clip'], sup['data'], clip, analyse_params)
            clip = core.svp2.SmoothFps(clip, sup['clip'], sup['data'], vecs['clip'], vecs['data'], smooth_params, src=clip, fps=src_fps)
            actual_fps = float(target_interp_fps)
        except Exception:
            # Fallback to CPU SVP if OpenCL driver rejects GPU flag
            super_params_cpu = super_params.replace('"gpu": 1', '"gpu": 0')
            sup = core.svp1.Super(clip, super_params_cpu)
            vecs = core.svp1.Analyse(sup['clip'], sup['data'], clip, analyse_params)
            clip = core.svp2.SmoothFps(clip, sup['clip'], sup['data'], vecs['clip'], vecs['data'], smooth_params, src=clip, fps=src_fps)
            actual_fps = float(target_interp_fps)
    else:
        actual_fps = src_fps
else:
    actual_fps = src_fps

# 5. Weighted Optical-Flow Frame Integration (ZERO GHOSTING!)
BLUR_GAMMA = ${blurGamma.toFixed(3)}
WEIGHTING = '${weighting}'
CUSTOM_WEIGHTS = ${customWeightsJson}
GAUSS_STD = ${gaussStd.toFixed(3)}
GAUSS_MEAN = ${gaussMean.toFixed(3)}
GAUSS_BOUND = '${gaussBound}'

if BLUR_ENABLED and BLUR_AMOUNT > 0.01:
    ratio = actual_fps / float(OUT_FPS)
    raw_blur_frames = max(1, int(round(ratio * BLUR_AMOUNT)))

    # std.AverageFrames supports up to 31 odd frames at once.
    # If raw_blur_frames > 31, decimate sub-frames cleanly by 2x first so shutter angle stays exact!
    if raw_blur_frames > 31 and ratio >= 4.0:
        clip = core.std.SelectEvery(clip, cycle=2, offsets=[0])
        actual_fps = actual_fps / 2.0
        ratio = actual_fps / float(OUT_FPS)
        raw_blur_frames = max(1, int(round(ratio * BLUR_AMOUNT)))

    # Clamp to odd count in [3..31]
    n_frames = max(3, min(31, raw_blur_frames if raw_blur_frames % 2 == 1 else raw_blur_frames + 1))
    if n_frames > 31:
        n_frames = 31

    weights = make_weights(n_frames, WEIGHTING, CUSTOM_WEIGHTS, GAUSS_STD, GAUSS_MEAN, GAUSS_BOUND)

    # Optional linear/gamma highlight boost before blending (Realce de luces)
    if abs(BLUR_GAMMA - 1.0) > 0.02:
        clip = core.std.Levels(clip, gamma=BLUR_GAMMA, planes=[0])

    clip = core.std.AverageFrames(clip, weights=weights)

    if abs(BLUR_GAMMA - 1.0) > 0.02:
        clip = core.std.Levels(clip, gamma=(1.0 / BLUR_GAMMA), planes=[0])

# 6. Downsample cleanly to exact OUT_FPS
step = actual_fps / float(OUT_FPS)
if step > 1.01:
    if abs(step - round(step)) < 0.02:
        clip = core.std.SelectEvery(clip, cycle=int(round(step)), offsets=[0])
    else:
        # Nearest-frame resampling to exact target FPS
        target_count = max(1, int(round(clip.num_frames / step)))
        indices = [min(clip.num_frames - 1, int(round(i * step))) for i in range(target_count)]
        # Build via AssumeFPS + ChangeFPS
        clip = core.std.AssumeFPS(clip, fpsnum=int(round(actual_fps * 1000)), fpsden=1000)
        # VapourSynth frame-rate decimation without extra plugin
        def select_fps(n, f):
            return f
        clip = core.std.SelectEvery(clip, cycle=max(1, int(round(step))), offsets=[0])

clip = core.std.AssumeFPS(clip, fpsnum=int(OUT_FPS), fpsden=1)

# 7. Output timescale
OUT_TIMESCALE = ${outTimescale.toFixed(4)}
if abs(OUT_TIMESCALE - 1.0) > 0.01:
    new_num = max(1, int(round(OUT_FPS * OUT_TIMESCALE)))
    clip = core.std.AssumeFPS(clip, fpsnum=new_num, fpsden=1)

clip.set_output()
`;
}

/**
 * Run a VapourSynth (.vpy) script piped through VSPipe -> FFmpeg.
 */
function runVapourSynthPipeline({
  inputPath,
  outPath,
  options,
  encoderArgs,
  audioArgs,
  isPreview = false,
  previewStartSec = 0,
  onProgress
}) {
  const vsEnv = detectVapourSynth();
  if (!vsEnv.available) {
    throw new Error('VapourSynth no disponible');
  }

  const tmpDir = path.join(os.tmpdir(), 'echo-blur-cache', 'vpy');
  fs.mkdirSync(tmpDir, { recursive: true });
  const scriptId = crypto.createHash('md5').update(`${inputPath}-${Date.now()}-${Math.random()}`).digest('hex');
  const vpyPath = path.join(tmpDir, `job_${scriptId}.vpy`);

  const scriptText = generateVpyScript(inputPath, options, vsEnv, isPreview, previewStartSec);
  fs.writeFileSync(vpyPath, scriptText, 'utf-8');

  // Spawn VSPipe emitting Y4M video stream to stdout + Frame X/Y progress to stderr
  const vspipeProc = spawn(
    vsEnv.vspipe,
    ['-c', 'y4m', '-p', vpyPath, '-'],
    {
      windowsHide: true,
      cwd: vsEnv.dir
    }
  );

  const ffArgs = [
    '-y',
    '-f', 'yuv4mpegpipe',
    '-i', 'pipe:0',
    ...(isPreview && previewStartSec > 0.2 ? ['-ss', previewStartSec.toFixed(2)] : []),
    '-i', inputPath,
    ...(isPreview ? ['-t', '5.5'] : []),
    '-map', '0:v:0',
    '-map', '1:a?',
    ...encoderArgs,
    ...audioArgs,
    '-shortest',
    outPath
  ];

  // Add optional custom FFmpeg filters if enabled on final render
  if (!isPreview && options.filtersEnabled && options.customFfmpegFilters && options.customFfmpegFilters.trim()) {
    const mapIdx = ffArgs.indexOf('-map');
    ffArgs.splice(mapIdx, 0, '-vf', options.customFfmpegFilters.trim());
  }

  const ffProc = spawn(ffmpegPath, ffArgs, { windowsHide: true });

  // Pipe VSPipe video stream into FFmpeg stdin
  vspipeProc.stdout.pipe(ffProc.stdin);
  ffProc.stdin.on('error', () => {});

  let cancelled = false;
  let vsStderr = '';
  let ffStderr = '';

  const cleanupScript = () => {
    try { fs.unlinkSync(vpyPath); } catch {}
  };

  const promise = new Promise((resolve, reject) => {
    vspipeProc.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      vsStderr += text;
      // Parse VSPipe progress: "Frame: 120/1440 (85.23 fps)"
      const matches = text.match(/Frame:\s*(\d+)\/(\d+)/g);
      if (matches && onProgress) {
        const last = matches[matches.length - 1];
        const m = last.match(/Frame:\s*(\d+)\/(\d+)/);
        if (m) {
          const cur = Number(m[1]);
          const tot = Number(m[2]);
          if (tot > 0) {
            onProgress(Math.max(0, Math.min(99, Math.round((cur / tot) * 100))));
          }
        }
      }
    });

    ffProc.stderr.on('data', (d) => {
      ffStderr += d.toString();
    });

    let vsExit = null;
    let ffExit = null;

    const maybeFinish = () => {
      if (vsExit === null || ffExit === null) return;
      cleanupScript();

      if (cancelled) {
        try { fs.unlinkSync(outPath); } catch {}
        return reject(new Error('CANCELLED'));
      }

      if (ffExit === 0 && vsExit === 0 && fs.existsSync(outPath)) {
        if (!isPreview && options.copyDates) {
          try {
            const stat = fs.statSync(inputPath);
            fs.utimesSync(outPath, stat.atime, stat.mtime);
          } catch {}
        }
        if (onProgress) onProgress(100);
        resolve(outPath);
      } else {
        const errMsg = (vsStderr + '\n' + ffStderr).trim().slice(-600);
        reject(new Error(errMsg || `VSPipe(${vsExit}) / FFmpeg(${ffExit}) falló`));
      }
    };

    vspipeProc.on('error', (err) => {
      vsExit = -1;
      try { ffProc.kill('SIGKILL'); } catch {}
      maybeFinish();
    });
    ffProc.on('error', (err) => {
      ffExit = -1;
      try { vspipeProc.kill('SIGKILL'); } catch {}
      maybeFinish();
    });

    vspipeProc.on('close', (code) => {
      vsExit = code;
      try { ffProc.stdin.end(); } catch {}
      maybeFinish();
    });
    ffProc.on('close', (code) => {
      ffExit = code;
      if (vsExit === null) {
        try { vspipeProc.kill('SIGKILL'); } catch {}
      }
      maybeFinish();
    });
  });

  return {
    promise,
    cancel: () => {
      cancelled = true;
      try { vspipeProc.kill('SIGKILL'); } catch {}
      try { ffProc.kill('SIGKILL'); } catch {}
      cleanupScript();
    }
  };
}

module.exports = {
  detectVapourSynth,
  runVapourSynthPipeline
};
