// The timer's bells: a short tone from the Web Audio API, no sound files. They are scheduled ahead on the audio clock, so
// they ring on time when the browser slows a tab in the background. Without the API, or muted, there are no bells.
import { kept } from '../core.js';

const Sound = globalThis.AudioContext || globalThis.webkitAudioContext;
export const canRing = !!Sound;
const MUTE = 'timer-mute'; // kept in this browser
export const isMuted = () => kept.get(MUTE) === '1';
export const mute = on => kept.set(MUTE, on ? '1' : null);

let audio = null,
  planned = []; // the tones that are still to come
// The browser lets a page play sound only after a click or a key, so this runs on Start
export async function wake() {
  if (!Sound || isMuted()) return;
  try {
    audio ||= new Sound();
    if (audio.state === 'suspended') await audio.resume();
  } catch {
    audio = null;
  }
}
// Forgets the bells planned before, and plans these: { in (seconds from now), count }
export function planBells(bells) {
  for (const tone of planned)
    try {
      tone.stop();
    } catch {}
  planned = [];
  if (!audio || audio.state !== 'running' || isMuted()) return;
  const now = audio.currentTime;
  for (const bell of bells) for (let i = 0; i < bell.count; i++) strike(now + bell.in + i * 0.45);
}
// One stroke of the bell: a high tone and an overtone that fade out
function strike(time) {
  const loudness = audio.createGain();
  loudness.gain.setValueAtTime(0.0001, time);
  loudness.gain.exponentialRampToValueAtTime(0.3, time + 0.01);
  loudness.gain.exponentialRampToValueAtTime(0.0001, time + 1.1);
  loudness.connect(audio.destination);
  for (const frequency of [1320, 3290]) {
    const tone = audio.createOscillator();
    tone.frequency.value = frequency;
    tone.connect(loudness);
    tone.start(time);
    tone.stop(time + 1.2);
    tone.onended = () => {
      tone.disconnect();
      planned = planned.filter(t => t !== tone);
    };
    planned.push(tone);
  }
}
