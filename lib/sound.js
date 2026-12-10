const CUES = {
  enable: { frequency: 660, duration: 0.08, type: "sine" },
  start: { frequency: 520, duration: 0.14, type: "sine" },
  star: { frequency: 880, duration: 0.10, type: "sine" },
  tick: { frequency: 440, duration: 0.045, type: "sine" },
  out: { frequency: 180, duration: 0.18, type: "triangle" },
  finish: { frequency: 740, duration: 0.18, type: "sine" },
};

// AudioContext is created and enabled only after the player chooses to turn sound on.
export function playCue(context, name) {
  const cue = CUES[name];
  if (!cue || !context || context.state !== "running") return;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const start = context.currentTime;
  oscillator.type = cue.type;
  oscillator.frequency.value = cue.frequency;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.04, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + cue.duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  oscillator.start(start);
  oscillator.stop(start + cue.duration + 0.01);
}
