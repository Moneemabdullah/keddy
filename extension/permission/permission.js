// Chrome cannot show the microphone prompt from the offscreen document, and the
// popup closes as soon as the prompt takes focus. So access is requested from
// this tab. With ?start=1 it then starts Keddy, completing the user's Start click.
import { MessageType } from '../shared/messages.js';
import { loadTheme } from '../shared/theme.js';

const title = document.querySelector('#title');
const detail = document.querySelector('#detail');
const retryBtn = document.querySelector('#retryBtn');
const shouldStart = new URLSearchParams(window.location.search).has('start');

function show(heading, text, canRetry = false) {
  title.textContent = heading;
  detail.textContent = text;
  retryBtn.hidden = !canRetry;
}

async function requestAccess() {
  show('Allow microphone access', 'Choose “Allow” in the Chrome prompt. You only need to do this once.');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
  } catch (error) {
    if (error.name === 'NotFoundError') {
      show('No microphone found', 'Connect a microphone, then try again.', true);
    } else {
      show(
        'Microphone access is blocked',
        'Click the icon at the left of the address bar, set Microphone to “Allow”, then try again.',
        true
      );
    }
    return;
  }

  if (!shouldStart) {
    show('Microphone access granted', 'You can close this tab. All your microphones are now listed in Keddy.');
    return;
  }

  const response = await chrome.runtime.sendMessage({ type: MessageType.START });
  if (response?.status === 'started') {
    show('Keddy is on', 'You can close this tab. Open Keddy to pick a microphone or stop it.');
  } else {
    show('Keddy could not start', response?.error || 'Please try again.', true);
  }
}

loadTheme();
retryBtn.addEventListener('click', requestAccess);
requestAccess();
