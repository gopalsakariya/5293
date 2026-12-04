/**
 * Content Script Bridge v1.3.0 — Connects The Gopal Intel Suite (localhost or GitHub Pages)
 * to the Companion Extension's Zero-CORS background worker.
 * Preserves context-invalidation guards so reloading the extension never throws uncaught errors.
 */

const EXT_VERSION = '1.3.0';

function isExtensionContextValid() {
  return (
    typeof chrome !== 'undefined' &&
    Boolean(chrome.runtime && chrome.runtime.id && typeof chrome.runtime.sendMessage === 'function')
  );
}

window.addEventListener('message', (event) => {
  if (event.source !== window || !event.data || typeof event.data !== 'object') return;
  const msg = event.data;

  if (msg.type === 'GOPAL_EXT_PING') {
    if (isExtensionContextValid()) {
      window.postMessage({ type: 'GOPAL_EXT_PONG', version: EXT_VERSION }, '*');
    }
    return;
  }

  if (msg.type === 'GOPAL_EXT_REQUEST' && msg.reqId) {
    if (!isExtensionContextValid()) {
      window.postMessage(
        {
          type: 'GOPAL_EXT_RESPONSE',
          reqId: msg.reqId,
          error: 'Extension was reloaded or disconnected. Press Ctrl + R to refresh this tab and try again.'
        },
        '*'
      );
      return;
    }

    try {
      chrome.runtime.sendMessage(
        { action: msg.action, payload: msg.payload },
        (response) => {
          if (chrome.runtime?.lastError) {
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
    } catch (err) {
      window.postMessage(
        {
          type: 'GOPAL_EXT_RESPONSE',
          reqId: msg.reqId,
          error: `Extension bridge error (${err.message}). Refresh this tab (Ctrl + R) and retry.`
        },
        '*'
      );
    }
  }
});

if (isExtensionContextValid()) {
  window.postMessage({ type: 'GOPAL_EXT_PONG', version: EXT_VERSION }, '*');
}