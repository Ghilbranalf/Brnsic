import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Run with `node scripts/generate-cinema-beats.mjs [ffmpeg-path]` after updating the HLS catalog.
const ffmpeg = process.argv[2] || "ffmpeg";
const catalog = JSON.parse(readFileSync(new URL("../lib/hls/catalog.json", import.meta.url), "utf8"));
const sampleRate = 2000;
const frameMs = 10;
const hop = sampleRate * frameMs / 1000;
const windowSize = 4 * hop;

function findBeats(track) {
  const file = fileURLToPath(new URL(`../public${track.url}`, import.meta.url));
  const result = spawnSync(ffmpeg, [
    "-v", "error", "-i", file, "-vn", "-af", "highpass=f=38,lowpass=f=155",
    "-ac", "1", "-ar", String(sampleRate), "-f", "f32le", "pipe:1",
  ], { maxBuffer: Math.ceil(track.duration + 5) * sampleRate * 4 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.toString());

  const levels = [];
  const peaks = [];
  let baseline = 0;
  for (let offset = 0; offset + windowSize * 4 <= result.stdout.length; offset += hop * 4) {
    let energy = 0;
    for (let index = 0; index < windowSize; index++) {
      const sample = result.stdout.readFloatLE(offset + index * 4);
      energy += sample * sample;
    }
    const level = Math.sqrt(energy / windowSize);
    const previous = levels.at(-3) ?? 0;
    const rise = level - previous;
    peaks.push(level > 0.012 && rise > 0.13 * baseline ? rise / (baseline + 0.025) : 0);
    levels.push(level);
    baseline += (level - baseline) * 0.025;
  }

  const beats = [];
  for (let index = 0; index < peaks.length; index++) {
    const time = index * frameMs;
    if (time - (beats.at(-1) ?? -Infinity) < 260 || peaks[index] < 0.19) continue;
    if (peaks[index] !== Math.max(...peaks.slice(Math.max(0, index - 6), index + 7))) continue;
    beats.push(time);
  }
  return beats;
}

const trackLines = catalog.map((track) => `  ${JSON.stringify(track.id)}: ${JSON.stringify(findBeats(track))}`);
writeFileSync(new URL("../lib/hls/beat-times.json", import.meta.url), `{\n${trackLines.join(",\n")}\n}\n`);
