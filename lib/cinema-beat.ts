import beatTimes from "./hls/beat-times.json";

const packagedBeats: Readonly<Record<string, readonly number[] | undefined>> = beatTimes;

export function readPackagedBeat(trackId: string, seconds: number) {
  const beats = packagedBeats[trackId];
  if (!beats?.length || !Number.isFinite(seconds)) return 0;

  const time = seconds * 1000;
  let low = 0;
  let high = beats.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (beats[middle] <= time) low = middle + 1;
    else high = middle;
  }

  const elapsed = time - (beats[low - 1] ?? -Infinity);
  if (elapsed >= 260) return 0;
  const phase = elapsed < 70 ? elapsed / 70 : (260 - elapsed) / 190;
  return phase * phase * (3 - 2 * phase);
}

type CapturableAudio = HTMLAudioElement & {
  captureStream?: () => MediaStream;
  mozCaptureStream?: () => MediaStream;
};

export function createCinemaBeat(element: HTMLAudioElement) {
  if (typeof window !== "undefined") {
    const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
    const hasNativeBridge = Boolean((window as unknown as { BrnsicNative?: unknown }).BrnsicNative);
    if (/Android|iPhone|iPad|iPod|Mobile|BrnsicNative/i.test(ua) || hasNativeBridge) {
      return null;
    }
  }
  const audio = element as CapturableAudio;
  const capture = audio.captureStream ?? audio.mozCaptureStream;
  if (!capture || typeof AudioContext === "undefined") return null;

  let context: AudioContext | undefined;
  let analyser: AnalyserNode | undefined;
  let source: MediaStreamAudioSourceNode | undefined;
  let stream: MediaStream | undefined;
  let spectrum: Uint8Array<ArrayBuffer> | undefined;
  let bassStart = 0;
  let bassEnd = 0;
  let baseline: number | undefined;
  let previousLevel = 0;
  let lastBeat = -Infinity;
  let pulse = 0;
  let target = 0;

  function disconnect() {
    source?.disconnect();
    stream?.getTracks().forEach((track) => track.stop());
    source = undefined;
    stream = undefined;
    baseline = undefined;
    lastBeat = -Infinity;
    target = 0;
  }

  return {
    connect() {
      if (audio.paused || audio.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !audio.currentSrc) return;
      const url = new URL(audio.currentSrc, location.href);
      if (url.origin !== location.origin || url.pathname === "/audio/silence.wav") return;
      try {
        if (source && !stream?.getAudioTracks().some((track) => track.readyState === "live")) disconnect();
        if (!source) {
          stream = capture.call(audio);
          if (!stream.getAudioTracks().length) {
            disconnect();
            return;
          }
          if (!context) {
            context = new AudioContext();
            analyser = context.createAnalyser();
            analyser.fftSize = 2048;
            analyser.smoothingTimeConstant = 0.32;
            spectrum = new Uint8Array(analyser.frequencyBinCount);
            bassStart = Math.ceil(40 * analyser.fftSize / context.sampleRate);
            bassEnd = Math.floor(185 * analyser.fftSize / context.sampleRate);
          }
          source = context.createMediaStreamSource(stream);
          source.connect(analyser!);
        }
        if (context?.state === "suspended") void context.resume().catch(() => {});
      } catch {
        disconnect();
      }
    },
    disconnect,
    read(time: number) {
      if (source && context?.state === "running" && analyser && spectrum &&
          !audio.paused && !audio.muted && audio.volume > 0) {
        analyser.getByteFrequencyData(spectrum);
        let bass = 0;
        for (let index = bassStart; index <= bassEnd; index++) bass += spectrum[index];
        const level = bass / ((bassEnd - bassStart + 1) * 255);
        baseline ??= level;
        const accent = level - baseline;
        if (accent > 0.085 && level - previousLevel > 0.035 && time - lastBeat >= 260) {
          target = Math.min(1, accent * 5);
          lastBeat = time;
        }
        previousLevel = level;
        baseline += accent * 0.13;
      }
      pulse += (target - pulse) * 0.52;
      target *= 0.76;
      return pulse;
    },
    dispose() {
      disconnect();
      void context?.close().catch(() => {});
    },
  };
}
