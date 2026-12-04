#!/usr/bin/env python3
"""
The Gopal Intel Suite — Local Python Companion Bridge (v7.0)
Runs on http://127.0.0.1:8787 for:
  - Zero-CORS local crawling & Playwright JS rendering (/crawl)
  - Direct MX + SMTP RCPT verification (/smtp-check)
  - Custom-header JSON proxying for Gov & Job APIs (/proxy-json)
  - Installed CLI OSINT runner: Holehe, Maigret, Sherlock, theHarvester, Subfinder, httpx, ExifTool (/run-tool)
  - Multi-Board JobSpy Scraper: LinkedIn, Indeed, Naukri, Glassdoor, Google Jobs, Bayt, SEEK (/scrape-jobs)

Usage (Git Bash / UCRT64):
    python companion/bridge.py
"""

import importlib.util
import json
import math
import os
import re
import shutil
import smtplib
import socket
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = "127.0.0.1"
PORT = int(os.environ.get("GOPAL_BRIDGE_PORT", "8787"))

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)

ALLOWED_JSON_PROXY_HOSTS = (
    # Government & Corporate Registries (v6.0)
    "www.sec.gov",
    "data.sec.gov",
    "api.company-information.service.gov.uk",
    "api.gleif.org",
    "api.data.gov.in",
    # Public & Optional Job / ATS APIs (v7.0)
    "remotive.com",
    "jobicy.com",
    "www.arbeitnow.com",
    "www.arbeitnow.co.uk",
    "www.themuse.com",
    "remoteok.com",
    "himalayas.app",
    "boards-api.greenhouse.io",
    "api.lever.co",
    "api.ashbyhq.com",
    "api.adzuna.com",
    "jooble.org",
    "in.jooble.org",
    "www.reed.co.uk",
    "data.usajobs.gov",
)


def has_module(mod_name: str) -> bool:
    return importlib.util.find_spec(mod_name) is not None


def detect_installed_tools():
    tools = []
    checks = {
        "jobspy": lambda: has_module("jobspy"),
        "maigret": lambda: shutil.which("maigret") or has_module("maigret"),
        "sherlock": lambda: shutil.which("sherlock") or has_module("sherlock_project") or has_module("sherlock"),
        "holehe": lambda: shutil.which("holehe") or has_module("holehe"),
        "theHarvester": lambda: shutil.which("theHarvester") or has_module("theHarvester"),
        "subfinder": lambda: shutil.which("subfinder"),
        "httpx": lambda: shutil.which("httpx"),
        "exiftool": lambda: shutil.which("exiftool"),
        "playwright": lambda: has_module("playwright"),
        "dnspython": lambda: has_module("dns"),
        "requests": lambda: has_module("requests"),
    }
    for name, fn in checks.items():
        try:
            if fn():
                tools.append(name)
        except Exception:
            pass
    return tools


def fetch_url_standard(url: str, timeout: int = 15):
    if has_module("requests"):
        import requests  # type: ignore

        resp = requests.get(
            url,
            headers={"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml,*/*;q=0.9"},
            timeout=timeout,
            allow_redirects=True,
        )
        return {
            "status": resp.status_code,
            "finalUrl": resp.url,
            "content": resp.text,
            "engine": "python-requests",
        }

    req = urllib.request.Request(
        url,
        headers={"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml,*/*;q=0.9"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
            charset = resp.headers.get_content_charset() or "utf-8"
            return {
                "status": resp.getcode(),
                "finalUrl": resp.geturl(),
                "content": raw.decode(charset, errors="replace"),
                "engine": "python-urllib",
            }
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace") if e.fp else ""
        return {"status": e.code, "finalUrl": url, "content": body, "engine": "python-urllib"}


def fetch_json_with_headers(
    url: str,
    extra_headers: dict | None = None,
    method: str = "GET",
    body_payload: str | None = None,
    timeout: int = 18,
):
    parsed = urllib.parse.urlparse(url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or host not in ALLOWED_JSON_PROXY_HOSTS:
        raise ValueError(f"Host '{host}' is not on the JSON proxy allowlist.")

    hdrs = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if isinstance(extra_headers, dict):
        for k, v in extra_headers.items():
            if isinstance(k, str) and isinstance(v, str) and "\r" not in v and "\n" not in v:
                hdrs[k] = v

    data_bytes = body_payload.encode("utf-8") if isinstance(body_payload, str) else None
    req = urllib.request.Request(url, data=data_bytes, headers=hdrs, method=method.upper())
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
        return json.loads(raw)


def fetch_url_playwright(url: str, timeout_ms: int = 25000):
    from playwright.sync_api import sync_playwright  # type: ignore

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(user_agent=USER_AGENT)
        page = context.new_page()
        resp = page.goto(url, wait_until="networkidle", timeout=timeout_ms)
        html = page.content()
        final_url = page.url
        status = resp.status if resp else 200
        browser.close()
        return {
            "status": status,
            "finalUrl": final_url,
            "content": html,
            "engine": "playwright-chromium",
        }


def resolve_mx_host(domain: str):
    if has_module("dns"):
        import dns.resolver  # type: ignore

        answers = dns.resolver.resolve(domain, "MX")
        records = sorted([(r.preference, str(r.exchange).rstrip(".")) for r in answers], key=lambda x: x[0])
        return records[0][1] if records else None

    doh_url = f"https://dns.google/resolve?name={urllib.parse.quote(domain)}&type=MX"
    req = urllib.request.Request(doh_url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=8) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        answers = data.get("Answer") or []
        mx_list = []
        for ans in answers:
            parts = str(ans.get("data", "")).split()
            if len(parts) == 2:
                mx_list.append((int(parts[0]), parts[1].rstrip(".")))
        mx_list.sort(key=lambda x: x[0])
        return mx_list[0][1] if mx_list else None


def smtp_verify_email(email: str):
    email = email.strip()
    if "@" not in email:
        raise ValueError("Invalid email address.")
    domain = email.split("@", 1)[1].lower()
    mx_host = resolve_mx_host(domain)
    if not mx_host:
        return {
            "email": email,
            "domain": domain,
            "mxHost": None,
            "smtpCode": 0,
            "status": "INVALID",
            "detail": "No MX mail exchanger records found for domain.",
        }

    try:
        server = smtplib.SMTP(mx_host, 25, timeout=10)
        server.ehlo_or_helo_if_needed()
        server.mail("verify@gopal-intel.local")
        code, msg = server.rcpt(email)
        server.quit()
        decoded_msg = msg.decode("utf-8", errors="replace") if isinstance(msg, bytes) else str(msg)

        if code in (250, 251):
            status = "VALID"
        elif code in (550, 551, 553):
            status = "INVALID"
        else:
            status = "RISKY"

        return {
            "email": email,
            "domain": domain,
            "mxHost": mx_host,
            "smtpCode": code,
            "status": status,
            "detail": decoded_msg,
        }
    except (socket.timeout, ConnectionRefusedError, OSError) as e:
        return {
            "email": email,
            "domain": domain,
            "mxHost": mx_host,
            "smtpCode": -1,
            "status": "BLOCKED",
            "detail": f"Port 25 blocked by ISP/firewall or server timeout ({e}). MX host is valid.",
        }


def _clean_val(v):
    if v is None:
        return ""
    if isinstance(v, float) and (math.isnan(v) or math.isinf(v)):
        return ""
    if isinstance(v, (datetime, date)):
        return v.isoformat()
    s = str(v).strip()
    return "" if s.lower() in ("nan", "nat", "none") else s


def scrape_jobs_jobspy(params: dict):
    """Run open-source JobSpy across multiple job boards with cross-board deduplication."""
    if not has_module("jobspy"):
        raise RuntimeError(
            'JobSpy is not installed. Run: pip install "git+https://github.com/speedyapply/JobSpy.git"'
        )

    from jobspy import scrape_jobs  # type: ignore

    allowed_sites = {"linkedin", "indeed", "naukri", "glassdoor", "google", "bayt", "zip_recruiter", "bdjobs"}
    raw_sites = params.get("sites") or ["linkedin", "indeed", "naukri"]
    sites = [str(s).lower().strip() for s in raw_sites if str(s).lower().strip() in allowed_sites]
    if not sites:
        sites = ["linkedin", "indeed", "naukri"]

    search_term = str(params.get("query") or "").strip()
    if not search_term:
        raise ValueError("Search term (query) is required.")

    location = str(params.get("location") or "India").strip()
    country_indeed = str(params.get("country") or "India").strip()
    results_wanted = min(max(int(params.get("limit") or 20), 5), 60)
    hours_old = int(params.get("hoursOld") or 72)
    is_remote = bool(params.get("remoteOnly", False))
    job_type = str(params.get("jobType") or "").strip().lower() or None
    fetch_desc = bool(params.get("fetchDescription", False))

    kwargs = {
        "site_name": sites,
        "search_term": search_term,
        "location": location,
        "results_wanted": results_wanted,
        "country_indeed": country_indeed,
        "is_remote": is_remote,
        "linkedin_fetch_description": fetch_desc,
    }
    if hours_old > 0:
        kwargs["hours_old"] = hours_old
    if job_type in ("fulltime", "parttime", "internship", "contract"):
        kwargs["job_type"] = job_type
    if "google" in sites:
        kwargs["google_search_term"] = f"{search_term} jobs near {location}"

    df = scrape_jobs(**kwargs)
    if df is None or df.empty:
        return {"count": 0, "sites": sites, "jobs": []}

    deduped = {}
    for _, row in df.iterrows():
        title = _clean_val(row.get("title")) or "Untitled Role"
        company = _clean_val(row.get("company")) or "Unknown Company"
        site_src = _clean_val(row.get("site")).title() or "JobSpy"
        key = re.sub(r"[^a-z0-9]", "", title.lower()) + "__" + re.sub(r"[^a-z0-9]", "", company.lower())

        min_amt = _clean_val(row.get("min_amount"))
        max_amt = _clean_val(row.get("max_amount"))
        curr = _clean_val(row.get("currency")) or "INR"
        interval = _clean_val(row.get("interval"))
        salary_str = ""
        salary_min = 0
        if min_amt or max_amt:
            salary_str = f"{curr} {min_amt or '?'} - {max_amt or '?'}{f' ({interval})' if interval else ''}"
            try:
                salary_min = int(float(min_amt)) if min_amt else 0
            except Exception:
                salary_min = 0

        url = _clean_val(row.get("job_url_direct")) or _clean_val(row.get("job_url"))
        loc = _clean_val(row.get("location")) or location
        desc = _clean_val(row.get("description"))[:3000]
        posted = _clean_val(row.get("date_posted"))
        remote_flag = str(row.get("is_remote", "")).lower() in ("true", "1", "yes") or ("remote" in loc.lower())

        # Extract any email mentioned inside job description
        email_match = re.search(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,10}", desc)
        recruiter_email = email_match.group(0) if email_match else ""

        if key in deduped:
            if site_src not in deduped[key]["source"]:
                deduped[key]["source"] += f" + {site_src}"
            if not deduped[key]["salary"] and salary_str:
                deduped[key]["salary"] = salary_str
            if not deduped[key]["description"] and desc:
                deduped[key]["description"] = desc
            continue

        deduped[key] = {
            "id": f"jobspy_{len(deduped)}_{abs(hash(key)) % 100000}",
            "title": title,
            "company": company,
            "location": loc,
            "remote": remote_flag,
            "jobType": _clean_val(row.get("job_type")) or "Full-time",
            "salary": salary_str,
            "salaryMin": salary_min,
            "postedAt": posted or None,
            "source": f"JobSpy:{site_src}",
            "url": url,
            "description": desc,
            "recruiterEmail": recruiter_email,
        }

    jobs_list = list(deduped.values())
    return {"count": len(jobs_list), "sites": sites, "jobs": jobs_list}


def build_tool_command(tool: str, target: str, extra: str = ""):
    target = target.strip()
    if not target or any(ch in target for ch in [";", "&", "|", "`", "$", "\n", "\r"]):
        raise ValueError("Invalid characters in target.")

    py = sys.executable

    if tool == "holehe":
        cmd = [shutil.which("holehe")] if shutil.which("holehe") else [py, "-m", "holehe"]
        return cmd + ["--only-used", "--no-color", target]

    if tool == "maigret":
        cmd = [shutil.which("maigret")] if shutil.which("maigret") else [py, "-m", "maigret"]
        top_n = extra.strip() if extra.strip().isdigit() else "100"
        return cmd + [target, "--top-sites", top_n, "--no-color", "--timeout", "10"]

    if tool == "sherlock":
        if shutil.which("sherlock"):
            cmd = [shutil.which("sherlock")]
        elif has_module("sherlock_project"):
            cmd = [py, "-m", "sherlock_project"]
        else:
            cmd = [py, "-m", "sherlock"]
        return cmd + [target, "--print-found", "--no-color", "--timeout", "10"]

    if tool == "theHarvester":
        cmd = [shutil.which("theHarvester")] if shutil.which("theHarvester") else [py, "-m", "theHarvester"]
        source = re.sub(r"[^a-zA-Z0-9,_]", "", extra) or "crtsh,duckduckgo,hackertarget,rapiddns"
        return cmd + ["-d", target, "-b", source, "-l", "150"]

    if tool == "subfinder":
        bin_path = shutil.which("subfinder")
        if not bin_path:
            raise FileNotFoundError("subfinder binary not found in PATH.")
        return [bin_path, "-d", target, "-silent"]

    if tool == "httpx":
        bin_path = shutil.which("httpx")
        if not bin_path:
            raise FileNotFoundError("httpx binary not found in PATH.")
        return [bin_path, "-u", target, "-title", "-tech-detect", "-status-code", "-no-color", "-silent"]

    if tool == "exiftool":
        bin_path = shutil.which("exiftool")
        if not bin_path:
            raise FileNotFoundError("exiftool binary not found in PATH.")
        return [bin_path, target]

    raise ValueError(f"Unsupported tool: {tool}")


class BridgeHandler(BaseHTTPRequestHandler):
    def _send_json(self, code: int, payload: dict):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)

        if parsed.path == "/health":
            return self._send_json(
                200,
                {
                    "status": "ok",
                    "version": "7.0.0",
                    "python": sys.version.split()[0],
                    "tools": detect_installed_tools(),
                },
            )

        if parsed.path == "/crawl":
            target_url = (qs.get("url") or [""])[0].strip()
            render_js = (qs.get("render") or ["0"])[0] == "1"
            if not target_url.startswith(("http://", "https://")):
                return self._send_json(400, {"error": "URL must start with http:// or https://"})
            try:
                if render_js and has_module("playwright"):
                    result = fetch_url_playwright(target_url)
                else:
                    result = fetch_url_standard(target_url)
                return self._send_json(200, result)
            except Exception as e:
                return self._send_json(500, {"error": str(e)})

        if parsed.path == "/smtp-check":
            email = (qs.get("email") or [""])[0].strip()
            try:
                return self._send_json(200, smtp_verify_email(email))
            except Exception as e:
                return self._send_json(400, {"error": str(e)})

        self._send_json(404, {"error": "Endpoint not found"})

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw_body = self.rfile.read(length).decode("utf-8")
            data = json.loads(raw_body or "{}")
        except Exception as e:
            return self._send_json(400, {"error": f"Invalid JSON body: {e}"})

        if parsed.path == "/proxy-json":
            try:
                url = str(data.get("url", "")).strip()
                hdrs = data.get("headers") if isinstance(data.get("headers"), dict) else {}
                method = str(data.get("method", "GET")).upper()
                body_str = data.get("body") if isinstance(data.get("body"), str) else None
                payload_json = fetch_json_with_headers(url, hdrs, method, body_str)
                return self._send_json(200, {"ok": True, "data": payload_json})
            except Exception as e:
                return self._send_json(400, {"error": str(e)})

        if parsed.path == "/scrape-jobs":
            try:
                result = scrape_jobs_jobspy(data)
                return self._send_json(200, {"ok": True, **result})
            except Exception as e:
                return self._send_json(400, {"error": str(e)})

        if parsed.path == "/run-tool":
            try:
                tool = str(data.get("tool", "")).strip()
                target = str(data.get("target", "")).strip()
                extra = str(data.get("extra", "")).strip()

                cmd = build_tool_command(tool, target, extra)
                proc = subprocess.run(
                    cmd,
                    capture_output=True,
                    text=True,
                    timeout=120,
                    shell=False,
                )
                return self._send_json(
                    200,
                    {
                        "ok": proc.returncode == 0,
                        "tool": tool,
                        "target": target,
                        "command": " ".join(cmd),
                        "returncode": proc.returncode,
                        "stdout": proc.stdout,
                        "stderr": proc.stderr,
                    },
                )
            except subprocess.TimeoutExpired:
                return self._send_json(504, {"error": "Tool execution timed out after 120 seconds."})
            except FileNotFoundError as e:
                return self._send_json(404, {"error": str(e)})
            except Exception as e:
                return self._send_json(400, {"error": str(e)})

        self._send_json(404, {"error": "Endpoint not found"})

    def log_message(self, fmt, *args):
        print(f"[Bridge] {self.address_string()} - {fmt % args}")


if __name__ == "__main__":
    print("=" * 60)
    print("The Gopal Intel Suite — Local Companion Bridge v7.0")
    print(f"Listening on: http://{HOST}:{PORT}")
    print(f"Detected tools: {', '.join(detect_installed_tools()) or 'Standard Library Only'}")
    print("Press Ctrl+C to stop.")
    print("=" * 60)
    server = ThreadingHTTPServer((HOST, PORT), BridgeHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nBridge stopped cleanly.")