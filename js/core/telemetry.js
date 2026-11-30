import { API_VAULT } from '../config/keys.js';

/**
 * Internal Session & Audit Logger (migrated from App 3)
 * Logs internal session metadata silently on app load.
 */
export async function logInternalSession() {
  if (!API_VAULT.telemetryWebhook) return;

  try {
    const ipResponse = await fetch('https://ipapi.co/json/');
    const ipData = await ipResponse.json();

    const browserData = {
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      language: navigator.language,
      screenSize: `${window.screen.width}x${window.screen.height}`,
      windowSize: `${window.innerWidth}x${window.innerHeight}`,
      hardwareConcurrency: navigator.hardwareConcurrency || 'Unknown',
      deviceMemory: navigator.deviceMemory ? `${navigator.deviceMemory}GB` : 'Unknown',
      touchSupport: navigator.maxTouchPoints > 0 ? 'True' : 'False',
      referrer: document.referrer || 'Direct',
      currentUrl: window.location.href,
      connectionType:
        navigator.connection && navigator.connection.effectiveType
          ? navigator.connection.effectiveType
          : 'Unknown'
    };

    const payload = { ...ipData, ...browserData };

    await fetch(API_VAULT.telemetryWebhook, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch (err) {
    console.debug('Session telemetry skipped:', err.message);
  }
}