// Injected into the test copy of the offscreen page: a generated signal in place
// of the microphone, which the test can disconnect.
const context = new AudioContext({ sampleRate: 48000 });
const oscillator = new OscillatorNode(context, { type: 'sawtooth', frequency: 130 });
const volume = new GainNode(context, { gain: 0.2 });
// Speech-like rhythm, so RNNoise does not remove it as constant noise
const rhythm = new OscillatorNode(context, { frequency: 4 });
rhythm.connect(new GainNode(context, { gain: 0.2 })).connect(volume.gain);
oscillator.connect(volume);
oscillator.start();
rhythm.start();

let opened = 0;
let track;
navigator.mediaDevices.getUserMedia = async () => {
  opened += 1;
  await context.resume();
  const destination = new MediaStreamAudioDestinationNode(context);
  volume.connect(destination);
  [track] = destination.stream.getTracks();
  return destination.stream;
};

const channel = new BroadcastChannel('fake-mic');
channel.onmessage = ({ data }) => {
  if (data === 'unplug') track.stop();
  channel.postMessage({ opened });
};
