export interface SharedAudioGraph {
  ctx: AudioContext;
  masterGain: GainNode;
  masterLimiter: DynamicsCompressorNode;
  clickPanBus: StereoPannerNode;
  voiceGainBus: GainNode;
  voicePanBus: StereoPannerNode;
  chordBus: GainNode;
}

let singletonCtx: AudioContext | null = null;
let singletonGraph: SharedAudioGraph | null = null;

/**
 * Returns the single global AudioContext reused across the entire app
 * (playback, metronome, voice cues, previews, and duration measurement).
 */
export function getGlobalAudioContext(): AudioContext {
  if (!singletonCtx || singletonCtx.state === 'closed') {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    singletonCtx = new AudioCtx();
    singletonGraph = null;
  }
  return singletonCtx;
}

/**
 * Returns the shared Master Gain + Peak Limiter + per-bus nodes
 * so audio events reuse existing nodes instead of allocating new Gain/Panner nodes every beat.
 */
export function getSharedAudioGraph(): SharedAudioGraph {
  const ctx = getGlobalAudioContext();
  if (singletonGraph && singletonGraph.ctx === ctx) {
    return singletonGraph;
  }

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(1.0, ctx.currentTime);

  const masterLimiter = ctx.createDynamicsCompressor();
  masterLimiter.threshold.setValueAtTime(-1.5, ctx.currentTime);
  masterLimiter.knee.setValueAtTime(0, ctx.currentTime);
  masterLimiter.ratio.setValueAtTime(20, ctx.currentTime);
  masterLimiter.attack.setValueAtTime(0.002, ctx.currentTime);
  masterLimiter.release.setValueAtTime(0.08, ctx.currentTime);

  masterGain.connect(masterLimiter);
  masterLimiter.connect(ctx.destination);

  const clickPanBus = ctx.createStereoPanner();
  clickPanBus.pan.setValueAtTime(0, ctx.currentTime);
  clickPanBus.connect(masterGain);

  const voiceGainBus = ctx.createGain();
  voiceGainBus.gain.setValueAtTime(1.0, ctx.currentTime);
  const voicePanBus = ctx.createStereoPanner();
  voicePanBus.pan.setValueAtTime(0, ctx.currentTime);
  voiceGainBus.connect(voicePanBus);
  voicePanBus.connect(masterGain);

  const chordBus = ctx.createGain();
  chordBus.gain.setValueAtTime(1.0, ctx.currentTime);
  chordBus.connect(masterGain);

  singletonGraph = {
    ctx,
    masterGain,
    masterLimiter,
    clickPanBus,
    voiceGainBus,
    voicePanBus,
    chordBus,
  };
  return singletonGraph;
}
