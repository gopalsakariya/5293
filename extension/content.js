/**
 * Content Script Bridge — Connects The Gopal Intel Suite (localhost or GitHub Pages)
 * to the Companion Extension's Zero-CORS background worker.
 */

window.addEventListener('message', (event) => {
  if (event.source !== window || !event.data || typeof event.data !== 'object') return;
  const msg = event.data;

  if (msg.type === 'GOPAL_EXT_PING') {
    window.postMessage({ type: 'GOPAL_EXT_PONG', version: '1.0.0' }, '*');
    return;
  }

  if (msg.type === 'GOPAL_EXT_REQUEST' && msg.reqId) {
    chrome.runtime.sendMessage(
      { action: msg.action, payload: msg.payload },
      (response) => {
        if (chrome.runtime.lastError) {
          window.postMessage(
            { type: 'GOPAL_EXT_RESPONSE', reqId: msg.reqId, error: chrome.runtime.lastError.message },
            '*'
          );
          return;
        }
        window.postMessage(
          {
            type: 'GOPAL_EXT_RESPONSE',
            reqId: msg.reqId,
            payload: response?.payload,
            error: response?.error
          },
          '*'
        );
      }
    );
  }
});

// Announce readiness immediately on page load
window.postMessage({ type: 'GOPAL_EXT_PONG', version: '1.0.0' }, '*');