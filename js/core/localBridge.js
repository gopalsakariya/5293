import { storage } from './storage.js';

/**
 * Unified Hybrid Transport Layer v8.0
 * Auto-detects:
 *   1. Unpacked Chrome/Edge Companion Extension (v1.3.0) — Works on BOTH GitHub Pages & localhost:
 *      Zero-CORS fetch, LinkedIn People pull, MCA21/ZaubaCorp pull, Job/Recruiter Post scraper,
 *      and Business Directory tab extractor (Google Maps, Justdial, IndiaMART, Tofler, LinkedIn Companies)
 *   2. Optional Local Python Companion Bridge (localhost:8787) — Playwright, Direct SMTP, Custom-Header Proxy,
 *      CLI OSINT tools, and Multi-Board JobSpy Scraper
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
        this.extensionVersion = msg.version || '1.3.0';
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

  async extFetch(url, options = {}) {
    return this.sendToExtension('FETCH', {
      url,
      method: options.method || 'GET',
      headers: options.headers || {}
    });
  }

  async extScrapeOpenLinkedInTab() {
    return this.sendToExtension('SCRAPE_LINKEDIN_TAB', {}, 12000);
  }

  async extScrapeMcaTab() {
    return this.sendToExtension('SCRAPE_MCA_TAB', {}, 12000);
  }

  async extScrapeJobTab() {
    return this.sendToExtension('SCRAPE_JOB_TAB', {}, 14000);
  }

  async extScrapeDirectoryTab() {
    return this.sendToExtension('SCRAPE_DIRECTORY_TAB', {}, 15000);
  }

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

  async bridgeCrawl(url, usePlaywright = false) {
    const base = this.getBridgeUrl();
    const res = await fetch(
      `${base}/crawl?url=${encodeURIComponent(url)}&render=${usePlaywright ? '1' : '0'}`
    );
    if (!res.ok) throw new Error(`Local Bridge crawl failed (HTTP ${res.status})`);
    return res.json();
  }

  async bridgeProxyJson(url, headers = {}, method = 'GET', body = null) {
    const base = this.getBridgeUrl();
    const res = await fetch(`${base}/proxy-json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, headers, method, body })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Proxy JSON failed (HTTP ${res.status})`);
    return data.data;
  }

  async bridgeScrapeJobs(params = {}) {
    const base = this.getBridgeUrl();
    const res = await fetch(`${base}/scrape-jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `JobSpy scrape failed (HTTP ${res.status})`);
    return data;
  }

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

  async bridgeSmtpVerify(email) {
    const base = this.getBridgeUrl();
    const res = await fetch(`${base}/smtp-check?email=${encodeURIComponent(email)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'SMTP check failed');
    return data;
  }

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