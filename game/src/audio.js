// All sound is synthesised with WebAudio: an engine hum that follows speed,
// a skid hiss, boost sweeps, countdown beeps and a finish fanfare. No audio
// files, no network. Created lazily on the first user gesture.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let skidSrc = null;
  let skidGain = null;
  let muted = false;
  let lastBeep = 0;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 60;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      skidSrc = ctx.createBufferSource();
      skidSrc.buffer = buffer;
      skidSrc.loop = true;
      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 1400;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSrc.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(ctx.destination);
      skidSrc.start();
      return true;
    } catch {
      return false;
    }
  }

  function unlock() {
    if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function beep(freq, seconds, when = 0, type = 'sine', volume = 0.16) {
    if (!ensure() || muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + seconds + 0.05);
  }

  function engine(speed, drifting, boosting) {
    if (!ctx || muted) {
      if (engineGain) engineGain.gain.value = 0;
      if (skidGain) skidGain.gain.value = 0;
      return;
    }
    const rpm = 55 + Math.abs(speed) * 0.16 + (boosting ? 40 : 0);
    engineOsc.frequency.setTargetAtTime(rpm, ctx.currentTime, 0.08);
    engineGain.gain.setTargetAtTime(Math.abs(speed) > 20 ? 0.045 : 0.015, ctx.currentTime, 0.1);
    skidGain.gain.setTargetAtTime(drifting ? 0.05 : 0, ctx.currentTime, 0.06);
  }

  function countdownTick(number) {
    const now = performance.now();
    if (now - lastBeep < 400) return;
    lastBeep = now;
    beep(number === 0 ? 880 : 440, number === 0 ? 0.5 : 0.18, 0, 'square', 0.12);
  }

  function boost() {
    if (!ensure() || muted) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(880, t + 0.35);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.45);
  }

  function lap() {
    beep(660, 0.12, 0, 'triangle', 0.14);
    beep(990, 0.2, 0.12, 'triangle', 0.14);
  }

  function finish() {
    [523, 659, 784, 1047].forEach((freq, i) => beep(freq, 0.35, i * 0.14, 'triangle', 0.16));
  }

  function toggleMute() {
    muted = !muted;
    if (muted) engine(0, false, false);
    return muted;
  }

  return { unlock, engine, countdownTick, boost, lap, finish, toggleMute, isMuted: () => muted };
}
