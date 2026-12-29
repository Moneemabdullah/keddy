// Tracks which tabs have live processed-microphone sessions.
const sessionsByTab = new Map(); // tabId -> Set<sessionId>

export function addSession(tabId, sessionId) {
  if (!sessionsByTab.has(tabId)) sessionsByTab.set(tabId, new Set());
  sessionsByTab.get(tabId).add(sessionId);
}

export function removeSession(tabId, sessionId) {
  const sessions = sessionsByTab.get(tabId);
  if (!sessions) return;
  sessions.delete(sessionId);
  if (sessions.size === 0) sessionsByTab.delete(tabId);
}

export function removeTab(tabId) {
  sessionsByTab.delete(tabId);
}

export function getActiveTabs() {
  return Array.from(sessionsByTab.keys());
}
