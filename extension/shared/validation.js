import { MESSAGE_VALIDATION } from './constants.js';
import { VALID_MESSAGE_TYPES } from './messages.js';

// Keep in sync with the match patterns in manifest.json.
export function isSupportedOrigin(origin) {
  let url;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.origin !== origin) return false;
  return (
    url.hostname === 'meet.google.com' ||
    url.hostname === 'zoom.us' ||
    url.hostname.endsWith('.zoom.us')
  );
}

// Validate a window.postMessage payload. `source` names the world the message
// must come from, so each side ignores its own messages.
export function isValidBridgeMessage(data, source) {
  if (!data || typeof data !== 'object') return false;
  if (data.source !== source) return false;
  if (!VALID_MESSAGE_TYPES.includes(data.type)) return false;
  if (typeof data.sessionId !== 'string' || data.sessionId.length === 0) return false;
  if (data.sessionId.length > MESSAGE_VALIDATION.MAX_SESSION_ID_LENGTH) return false;
  return isSupportedOrigin(data.origin);
}
