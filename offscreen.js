import { saveRecording } from './db.js';

const FORMATS = {
  opus128: { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 128000 },
  opus256: { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 256000 },
  pcm: { mimeType: 'audio/webm;codecs=pcm' },
};

let recorder = null, analyser = null, busy = false;
let title = '', elapsed = 0, since = 0, running = false;

const state = () => (!recorder ? 'idle' : running ? 'recording' : 'paused');
const announce = () => chrome.runtime.sendMessage({ type: 'state', state: state() }).catch(() => {});

chrome.runtime.onMessage.addListener((msg, _sender, respond) => {
  if (msg.type === 'status') {
    let level = 0;
    if (analyser && running) {
      const d = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(d);
      for (const v of d) level = Math.max(level, Math.abs(v));
    }
    respond({ state: state(), title, level, elapsed: elapsed + (running ? Date.now() - since : 0) });
  }
  if (msg.type === 'start' && !busy) start(msg);
  if (msg.type === 'pause' && recorder) {
    if (running) { recorder.pause(); elapsed += Date.now() - since; running = false; }
    else { recorder.resume(); since = Date.now(); running = true; }
    announce();
  }
  if (msg.type === 'stop' && recorder) recorder.stop();
});

async function start(msg) {
  busy = true;
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: msg.streamId } },
  });

  // Capturing mutes the tab; route it back to the speakers. The analyser feeds the popup's level meter.
  const ctx = new AudioContext();
  const src = ctx.createMediaStreamSource(stream);
  src.connect(ctx.destination);
  analyser = ctx.createAnalyser();
  src.connect(analyser);

  const opts = FORMATS[msg.format] ?? FORMATS.opus128;
  const chunks = [];
  recorder = new MediaRecorder(stream, MediaRecorder.isTypeSupported(opts.mimeType) ? opts : FORMATS.opus128);
  recorder.ondataavailable = (e) => chunks.push(e.data);
  // Also fires when the captured tab closes, so nothing is lost.
  recorder.onstop = async () => {
    if (running) elapsed += Date.now() - since;
    stream.getTracks().forEach((t) => t.stop());
    ctx.close();
    const id = await saveRecording({
      title,
      created: Date.now(),
      duration: elapsed / 1000,
      blob: new Blob(chunks, { type: recorder.mimeType }),
    });
    recorder = analyser = null;
    running = busy = false;
    announce();
    chrome.runtime.sendMessage({ type: 'saved', id }).catch(() => {});
  };

  title = msg.title || 'Recording';
  elapsed = 0;
  since = Date.now();
  running = true;
  recorder.start(1000);
  announce();
}
