import { storage } from './storage.js';

/**
 * Unified Hybrid Transport Layer v5.0
 * Auto-detects:
 *   1. Unpacked Chrome/Edge Companion Extension (via window.postMessage) — works on BOTH localhost & GitHub Pages
 *   2. Local Python Companion Bridge (default http://localhost:8787) — unlocks Playwright, SMTP verify & CLI OSINT tools
 */

const DEFAULT_BRIDGE_URL = 'http://localhost:8787';

class LocalBridge {
  constructor() {
    this.extensionDetected = false;
    this.extensionVersion = null;
    this.bridgeOnline = false;
    this.bridgeCapabilities = [];
    this._pendingExt = new Map();
    this._initExtensionListener();
  }

  getBridgeUrl() {
    const custom = storage.getCustomVault()?.optional?.localBridgeUrl || '';
    return (custom.trim() || DEFAULT_BRIDGE_URL).replace(/\/+$/, '');
  }

  _initExtensionListener() {
    window.addEventListener('message', (event) => {
      if (event.source !== window || !event.data || typeof event.data !== 'object') return;
      const msg = event.data;

      if (msg.type === 'GOPAL_EXT_PONG') {
        this.extensionDetected = true;
        this.extensionVersion = msg.version || '1.0.0';
        window.dispatchEvent(new CustomEvent('gopal-bridge-status'));
        return;
      }

      if (msg.type === 'GOPAL_EXT_RESPONSE' && msg.reqId && this._pendingExt.has(msg.reqId)) {
        const { resolve, reject, timer } = this._pendingExt.get(msg.reqId);
        clearTimeout(timer);
        this._pendingExt.delete(msg.reqId);
        if (msg.error) reject(new Error(msg.error));
        else resolve(msg.payload);
      }
    });

    // Ping extension on load
    this.pingExtension();
  }

  pingExtension() {
    window.postMessage({ type: 'GOPAL_EXT_PING' }, '*');
  }

  sendToExtension(action, payload = {}, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      if (!this.extensionDetected) {
        return reject(new Error('Companion Chrome/Edge Extension is not installed or not detected on this origin.'));
      }
      const reqId = 'ext_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
      const timer = setTimeout(() => {
        this._pendingExt.delete(reqId);
        reject(new Error('Extension request timed out.'));
      }, timeoutMs);

      this._pendingExt.set(reqId, { resolve, reject, timer });
      window.postMessage({ type: 'GOPAL_EXT_REQUEST', reqId, action, payload }, '*');
    });
  }

  /**
   * CORS-free fetch routed through the Chrome/Edge Companion Extension
   */
  async extFetch(url, options = {}) {
    return this.sendToExtension('FETCH', {
      url,
      method: options.method || 'GET',
      headers: options.headers || {}
    });
  }

  /**
   * Live DOM extraction from any open LinkedIn People/Search tab via Extension
   */
  async extScrapeOpenLinkedInTab() {
    return this.sendToExtension('SCRAPE_LINKEDIN_TAB', {}, 12000);
  }

  /**
   * Probe Local Python Companion Bridge health & installed CLI OSINT tools
   */
  async checkPythonBridge() {
    const base = this.getBridgeUrl();
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), 2200);
    try {
      const res = await fetch(`${base}/health`, { signal: controller.signal });
      if (!res.ok) throw new Error('Unhealthy');
      const data = await res.json();
      this.bridgeOnline = true;
      this.bridgeCapabilities = data.tools || [];
      window.dispatchEvent(new CustomEvent('gopal-bridge-status'));
      return { online: true, ...data };
    } catch {
      this.bridgeOnline = false;
      this.bridgeCapabilities = [];
      return { online: false, tools: [] };
    } finally {
      clearTimeout(id);
    }
  }

  /**
   * Crawl a URL via Local Python Bridge (supports optional Playwright JS rendering)
   */
  async bridgeCrawl(url, usePlaywright = false) {
    const base = this.getBridgeUrl();
    const res = await fetch(
      `${base}/crawl?url=${encodeURIComponent(url)}&render=${usePlaywright ? '1' : '0'}`
    );
    if (!res.ok) throw new Error(`Local Bridge crawl failed (HTTP ${res.status})`);
    return res.json();
  }

  /**
   * Execute an installed local CLI OSINT tool via Python Bridge
   */
  async bridgeRunTool(tool, target, extra = '') {
    const base = this.getBridgeUrl();
    const res = await fetch(`${base}/run-tool`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tool, target, extra })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Tool execution failed (HTTP ${res.status})`);
    return data;
  }

  /**
   * Perform direct MX + SMTP RCPT TO verification via Local Python Bridge
   */
  async bridgeSmtpVerify(email) {
    const base = this.getBridgeUrl();
    const res = await fetch(`${base}/smtp-check?email=${encodeURIComponent(email)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'SMTP check failed');
    return data;
  }

  /**
   * Live Username Status Probe (uses Extension first, then Python Bridge)
   */
  async probeProfileUrl(url) {
    if (this.extensionDetected) {
      const res = await this.extFetch(url);
      return { ok: res.ok, status: res.status, textLength: (res.text || '').length, via: 'Extension' };
    }
    if (this.bridgeOnline) {
      const res = await this.bridgeCrawl(url, false);
      return { ok: res.status >= 200 && res.status < 400, status: res.status, textLength: (res.content || '').length, via: 'Local Bridge' };
    }
    throw new Error('Live HTTP probing requires the Chrome/Edge Companion Extension or Local Python Bridge.');
  }
}

export const localBridge = new LocalBridge();