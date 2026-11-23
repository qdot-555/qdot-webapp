/**
 * A recording as a WAV file, for the ask box's microphone.
 *
 * Browsers record webm (Chrome, Edge, Firefox) or mp4 (Safari), and Gemini
 * reads neither as audio — a webm clip comes back as "nothing heard". WAV it
 * reads everywhere. Speech needs no more than 16 kHz mono, which keeps a
 * minute under 2 MB.
 */

export const SPEECH_RATE = 16_000;

/** 16-bit mono PCM samples (-1..1) as a WAV file. */
export function encodeWav(samples: Float32Array, sampleRate = SPEECH_RATE): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i));
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true); // size of the format block
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // bytes per second
  view.setUint16(32, 2, true); // bytes per sample
  view.setUint16(34, 16, true); // bits per sample
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, i) => {
    const s = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  });
  return buffer;
}

/** A recorded clip, in whatever format the browser made, as 16 kHz mono WAV. */
export async function recordingToWav(clip: Blob): Promise<Blob> {
  const context = new AudioContext();
  try {
    const decoded = await context.decodeAudioData(await clip.arrayBuffer());
    const length = Math.max(1, Math.ceil(decoded.duration * SPEECH_RATE));
    // Rendering through an offline context mixes the channels down and resamples.
    const offline = new OfflineAudioContext(1, length, SPEECH_RATE);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    const rendered = await offline.startRendering();
    return new Blob([encodeWav(rendered.getChannelData(0))], { type: "audio/wav" });
  } finally {
    void context.close();
  }
}
