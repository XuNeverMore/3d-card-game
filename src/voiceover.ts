import type { CompiledTimeline } from './core/timeline';

let context: AudioContext | undefined;
let output: MediaStreamAudioDestinationNode | undefined;
const clips = new Map<string, { ready: Promise<void>; buffer?: AudioBuffer }>();
let active: {
  source: AudioBufferSourceNode;
  url: string;
  offset: number;
  started: number;
  speed: number;
} | undefined;

function load(url: string) {
  const cached = clips.get(url);
  if (cached) return cached;
  const audio = context ??= new AudioContext();
  const clip: { ready: Promise<void>; buffer?: AudioBuffer } = {
    ready: fetch(url).then(async (response) => {
      if (!response.ok) throw new Error(`Voiceover HTTP ${response.status}: ${url}`);
      clip.buffer = await audio.decodeAudioData(await response.arrayBuffer());
    }),
  };
  clips.set(url, clip);
  void clip.ready.catch(() => clips.delete(url));
  return clip;
}

export async function prepareVoiceover(timeline: CompiledTimeline | null, resume = false) {
  const urls = new Set(timeline?.beats.flatMap(({ beat }) => beat.voiceover ? [beat.voiceover] : []));
  if (!urls.size) return;
  const loads = Array.from(urls, (url) => load(url).ready);
  if (resume && context?.state !== 'running') loads.push(context!.resume());
  await Promise.all(loads);
}

export async function recordVoiceover(timeline: CompiledTimeline) {
  await prepareVoiceover(timeline, true);
  if (!context || !timeline.beats.some(({ beat }) => beat.voiceover)) return;
  output ??= context.createMediaStreamDestination();
  return output.stream.getAudioTracks()[0].clone();
}

export function stopVoiceover() {
  if (!active) return;
  active.source.stop();
  active.source.disconnect();
  active = undefined;
}

export function syncVoiceover(timeline: CompiledTimeline | null, time: number, speed: number) {
  const cue = timeline?.beats.find(({ start, end }) => time >= start && time < end);
  const url = cue?.beat.voiceover;
  const buffer = url ? clips.get(url)?.buffer : undefined;
  if (!cue || !url || !buffer || context?.state !== 'running') {
    stopVoiceover();
    return;
  }
  const offset = time - cue.start;
  const remaining = Math.min(buffer.duration - offset, cue.end - time);
  if (remaining <= 0) {
    stopVoiceover();
    return;
  }
  const now = context.currentTime;
  if (active?.url === url && active.speed === speed &&
      Math.abs(active.offset + (now - active.started) * speed - offset) < 0.09) return;
  stopVoiceover();
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = speed;
  source.connect(context.destination);
  if (output) source.connect(output);
  source.start(now, offset, remaining);
  active = { source, url, offset, started: now, speed };
}
