// Trang web công khai của máy chủ (0.8.1 "Home"): /, /download, /changelog, /register, /login, /account.
// Chỉ là trang giới thiệu + tài khoản; giao diện dùng công cụ vẫn là app Godot (không webview).
// HTML dựng ở máy chủ, KHÔNG có script, không style inline (CSP `default-src 'self'`), tắt JS vẫn dùng được hết.
// Phiên web: cookie HttpOnly + Secure + SameSite=Lax, DB chỉ lưu sha256 của token, sessions.kind = 'web' (API của app không
// nhận phiên này). Mọi POST: mã CSRF (cookie SameSite=Strict + ô ẩn phải trùng) + kiểm Origin / Referer.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import type { UserRow, SessionRow } from './db.ts';
import { fail, safeEqual, sha256Hex, type App, type Ctx } from './http.ts';
import { changePassword, checkLogin, createAccount } from './modules/auth.ts';
import { createSession } from './modules/session.ts';
import { listPublished, localText } from './modules/catalog.ts';
import { myPlans, plansInfo } from './modules/plan.ts';
import { latestRelease, listReleases } from './release.ts';
import { addSupport, mySupport, SUPPORT_MAX_BODY, SUPPORT_TOPICS } from './support.ts';
import siteEn from './site/lang/en.json';
import siteVi from './site/lang/vi.json';
import appEn from '../lang/en.json';
import appVi from '../lang/vi.json';

export type SiteLang = 'en' | 'vi';
type Dict = Record<string, unknown>;
const SITE: Record<SiteLang, Dict> = { en: siteEn as Dict, vi: siteVi as Dict };
const APP: Record<SiteLang, Dict> = { en: appEn as Dict, vi: appVi as Dict };

/** Thư mục site/ (css, font, ảnh): cạnh file này khi dev (server/site), cạnh kamiaio-core.mjs khi deploy. */
function siteDir(): string {
  if (process.env.KAMI_SITE_DIR) return process.env.KAMI_SITE_DIR;
  const here = dirname(fileURLToPath(import.meta.url));
  return join(here, 'site');
}

function changelogFile(): string | null {
  if (process.env.KAMI_CHANGELOG_FILE) return process.env.KAMI_CHANGELOG_FILE;
  const here = dirname(fileURLToPath(import.meta.url));
  for (const p of [join(here, 'CAP-NHAT.txt'), join(here, '..', 'CAP-NHAT.txt')]) if (existsSync(p)) return p;
  return null;
}

// ---------- chữ ----------
function pick(d: unknown, key: string): unknown {
  let cur = d;
  for (const k of key.split('.')) {
    if (!cur || typeof cur !== 'object') return undefined;
    cur = (cur as Dict)[k];
  }
  return cur;
}

function fill(s: string, params: Record<string, string | number>): string {
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/** Chữ của trang web (server/site/lang), thiếu thì tiếng Anh, rồi khoá của app (lang/*.json, vd. auth.err.*). */
export function st(lang: SiteLang, key: string, params: Record<string, string | number> = {}): string {
  for (const d of [SITE[lang], SITE.en, APP[lang], APP.en]) {
    const v = pick(d, key);
    if (typeof v === 'string') return fill(v, params);
  }
  return key;
}

function stLines(lang: SiteLang, key: string, params: Record<string, string | number> = {}): string[] {
  const v = pick(SITE[lang], key) ?? pick(SITE.en, key);
  return Array.isArray(v) ? v.map((x) => fill(String(x), params)) : [];
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Mảng dòng → HTML: "# " tiêu đề, "- " gạch đầu dòng, còn lại đoạn văn. */
function linesHtml(lines: string[], h = 'h3'): string {
  let html = '';
  let list = false;
  for (const line of lines) {
    if (line.startsWith('- ')) {
      if (!list) html += '<ul>';
      list = true;
      html += `<li>${esc(line.slice(2))}</li>`;
      continue;
    }
    if (list) html += '</ul>';
    list = false;
    html += line.startsWith('# ') ? `<${h}>${esc(line.slice(2))}</${h}>` : `<p>${esc(line)}</p>`;
  }
  return list ? html + '</ul>' : html;
}

function money(n: number): string {
  return `${Math.round(n).toLocaleString('vi-VN')}đ`;
}

function date(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

function size(n: number): string {
  return n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`;
}

// ---------- cookie / CSRF ----------
const SESSION_COOKIE = 'kami_web';
const CSRF_COOKIE = 'kami_csrf';
const LANG_COOKIE = 'kami_lang';
const WEB_SESSION_DAYS = 30;

export function parseCookies(h: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (h ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    const k = part.slice(0, i).trim();
    if (k && !(k in out)) out[k] = part.slice(i + 1).trim();
  }
  return out;
}

function cookie(name: string, value: string, opts: { maxAge?: number; httpOnly?: boolean; sameSite?: 'Lax' | 'Strict' } = {}): string {
  let c = `${name}=${value}; Path=/; Secure; SameSite=${opts.sameSite ?? 'Lax'}`;
  if (opts.httpOnly !== false) c += '; HttpOnly';
  if (opts.maxAge !== undefined) c += `; Max-Age=${opts.maxAge}`;
  return c;
}

interface Req {
  c: Ctx;
  app: App;
  lang: SiteLang;
  cookies: Record<string, string>;
  /** Set-Cookie sẽ gửi kèm phản hồi */
  set: string[];
  web: { user: UserRow; session: SessionRow } | null;
  csrf: string;
}

/** Mã CSRF của trình duyệt này (tạo mới nếu chưa có / sai dạng). */
function csrfOf(r: Pick<Req, 'cookies' | 'set'>): string {
  const cur = r.cookies[CSRF_COOKIE];
  if (cur && /^[a-f0-9]{32}$/.test(cur)) return cur;
  const t = randomBytes(16).toString('hex');
  r.set.push(cookie(CSRF_COOKIE, t, { sameSite: 'Strict' }));
  r.cookies[CSRF_COOKIE] = t;
  return t;
}

/** Origin / Referer (nếu trình duyệt gửi) phải cùng gốc với public_url hoặc chính địa chỉ được gọi. */
export function sameOrigin(c: Ctx, publicUrl: string): boolean {
  const allowed = new Set<string>([c.url.origin]);
  try {
    allowed.add(new URL(publicUrl).origin);
  } catch {
    /* public_url hỏng: chỉ còn gốc của yêu cầu */
  }
  const origin = c.req.headers.get('origin');
  if (origin && origin !== 'null') return allowed.has(origin);
  if (origin === 'null') return false;
  const ref = c.req.headers.get('referer');
  if (ref) {
    try {
      return allowed.has(new URL(ref).origin);
    } catch {
      return false;
    }
  }
  return true;
}

async function readForm(req: Request, max = 8 * 1024): Promise<Record<string, string> | null> {
  const type = req.headers.get('content-type') ?? '';
  if (!type.startsWith('application/x-www-form-urlencoded')) return null;
  if (Number(req.headers.get('content-length') ?? '0') > max) return null;
  const text = await req.text();
  if (text.length > max) return null;
  const out: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(text)) if (!(k in out)) out[k] = v;
  return out;
}

function webSession(app: App, cookies: Record<string, string>): Req['web'] {
  const tok = cookies[SESSION_COOKIE];
  if (!tok || !/^[a-f0-9]{64}$/.test(tok)) return null;
  const hash = sha256Hex(tok);
  const session = app.db.get<SessionRow>(`SELECT * FROM sessions WHERE token_hash=? AND kind='web'`, [hash]);
  const now = app.now();
  if (!session) return null;
  if (session.expires_at < now) {
    app.db.run(`DELETE FROM sessions WHERE token_hash=?`, [hash]);
    return null;
  }
  const user = app.db.get<UserRow>(`SELECT * FROM users WHERE id=?`, [session.user_id]);
  if (!user) return null;
  if (now - session.last_seen > 60_000) app.db.run(`UPDATE sessions SET last_seen=? WHERE token_hash=?`, [now, hash]);
  return { user, session };
}

// ---------- phản hồi ----------
const SECURITY_HEADERS: Record<string, string> = {
  'content-security-policy':
    "default-src 'self'; img-src 'self'; style-src 'self'; font-src 'self'; script-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
  'x-content-type-options': 'nosniff',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
};

function html(r: Req, body: string, status = 200, noStore = false): Response {
  const h = new Headers({ 'content-type': 'text/html; charset=utf-8', ...SECURITY_HEADERS, 'cache-control': noStore ? 'no-store' : 'no-cache', vary: 'Cookie, Accept-Language' });
  for (const s of r.set) h.append('set-cookie', s);
  return new Response(body, { status, headers: h });
}

function redirect(r: Req, to: string): Response {
  const h = new Headers({ location: to, ...SECURITY_HEADERS, 'cache-control': 'no-store' });
  for (const s of r.set) h.append('set-cookie', s);
  return new Response(null, { status: 303, headers: h });
}

type Page = 'home' | 'download' | 'changelog' | 'login' | 'register' | 'account' | 'support' | 'none';

function layout(r: Req, page: Page, title: string, main: string): string {
  const { lang } = r;
  const other: SiteLang = lang === 'vi' ? 'en' : 'vi';
  const brand = esc(r.app.cfg.brandName);
  const link = (href: string, key: string, p: Page) => `<a href="${href}"${p === page ? ' class="on" aria-current="page"' : ''}>${esc(st(lang, key))}</a>`;
  const auth = r.web
    ? `${link('/account', 'nav.account', 'account')}<form method="post" action="/logout"><input type="hidden" name="csrf" value="${esc(r.csrf)}"><button type="submit">${esc(st(lang, 'nav.logout'))}</button></form>`
    : `${link('/login', 'nav.login', 'login')}${link('/register', 'nav.register', 'register')}`;
  // kênh hỗ trợ: trang /support của máy chủ (support_url ngoài — https / mailto — hiện thêm nếu chủ đặt)
  const ext = r.app.cfg.supportUrl && /^(https:\/\/|mailto:)/.test(r.app.cfg.supportUrl) && !r.app.cfg.supportUrl.endsWith('/support') ? r.app.cfg.supportUrl : '';
  const support = `<a href="/support">${esc(st(lang, 'foot.support'))}</a>${ext ? `<a href="${esc(ext)}" rel="noopener">${esc(ext.replace(/^mailto:/, ''))}</a>` : ''}`;
  const path = r.c.path;
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} — ${brand}</title><meta name="description" content="${esc(r.app.cfg.siteTagline || st(lang, 'home.tagline'))}">
<link rel="stylesheet" href="/site/site.css?v=${esc(r.app.version)}"><link rel="icon" href="/site/img/k-48.png"></head>
<body><a class="skip" href="#main">${esc(title)}</a>
<header class="top"><div class="top-in"><a class="brand" href="/"><img class="px" src="/site/img/logo-wide.png" alt="${brand}" width="232" height="54"></a>
<nav class="nav" aria-label="${esc(st(lang, 'nav.menu'))}">${link('/download', 'nav.download', 'download')}${link('/changelog', 'nav.changelog', 'changelog')}${auth}<a href="${esc(path)}?lang=${other}" lang="${other}" hreflang="${other}">${esc(st(lang, 'nav.other'))}</a></nav></div></header>
<main id="main" class="wrap">${main}</main>
<footer class="foot"><nav><a href="/privacy?lang=${lang}">${esc(st(lang, 'foot.privacy'))}</a><a href="/terms?lang=${lang}">${esc(st(lang, 'foot.terms'))}</a>${support}</nav>
<p>${esc(st(lang, 'home.notAffiliated'))}</p><p>${esc(st(lang, 'foot.credits'))} © ${new Date(r.app.now()).getUTCFullYear()} ${brand}</p></footer>
</body></html>`;
}

function card(title: string, body: string, icon = 'star', cls = ''): string {
  return `<section class="card${cls ? ' ' + cls : ''}"><h3 class="card-h"><img class="px" src="/site/img/i-${icon}.png" alt="" width="24" height="22">${esc(title)}</h3>${body}</section>`;
}

const ICONS = new Set(['download', 'star', 'mic', 'wave', 'lyrics', 'metronome', 'crate', 'memo', 'ab', 'user', 'lock', 'globe', 'tick', 'book', 'home', 'coin']);

function msg(kind: 'err' | 'ok' | 'info', text: string): string {
  return text ? `<p class="msg ${kind}" role="${kind === 'err' ? 'alert' : 'status'}">${esc(text)}</p>` : '';
}

// ---------- trang ----------
async function downloadBox(r: Req): Promise<string> {
  const rel = await latestRelease(r.app);
  const { lang } = r;
  if (!rel) return card(st(lang, 'home.sideTitle'), `<p>${esc(st(lang, 'download.none'))}</p><span class="btn red block" aria-disabled="true">${esc(st(lang, 'home.ctaSoon'))}</span>`, 'download');
  return card(
    st(lang, 'home.sideTitle'),
    `<p class="price">${esc(st(lang, 'home.sideVersion', { version: rel.version }))}</p><p class="muted">${esc(st(lang, 'home.sideSize', { size: size(rel.size) }))}</p>` +
      `<a class="btn red block" href="/download">${esc(st(lang, 'home.cta'))}</a>`,
    'download',
  );
}

async function homePage(r: Req): Promise<string> {
  const { lang, app } = r;
  const tagline = app.cfg.siteTagline || st(lang, 'home.tagline');
  const shots = (
    [
      [lang === 'vi' ? 'shot-home-vi' : 'shot-home', 'home.shotHome'],
      ['shot-karaoke', 'home.shotKaraoke'],
      ['shot-audio', 'home.shotAudio'],
      [lang === 'vi' ? 'shot-plan-vi' : 'shot-plan', 'home.shotPlan'],
    ] as const
  )
    .map(([f, k]) => `<figure><img src="/site/img/${f}.webp" alt="${esc(st(lang, k))}" width="960" height="562" loading="lazy"><figcaption>${esc(st(lang, k))}</figcaption></figure>`)
    .join('');
  const pubs = listPublished(app).filter((p) => p.manifest.kind !== 'kamiapp');
  const tools = pubs.length
    ? `<div class="grid">${pubs
        .map((p) => {
          const t = localText(p, lang);
          const price = app.cfg.modulePrice(p.manifest.id);
          const inPlan = p.manifest.plan === app.cfg.planScope;
          const badges = [
            inPlan ? `<span class="badge ok">${esc(st(lang, 'home.inPlan'))}</span>` : '',
            price > 0 ? `<span class="badge gold">${esc(st(lang, 'home.oneTime', { price: money(price) }))}</span>` : '',
            !inPlan && price <= 0 ? `<span class="badge ok">${esc(st(lang, 'home.free'))}</span>` : '',
          ].join('');
          const icon = ICONS.has(String(p.manifest.icon)) ? String(p.manifest.icon) : 'star';
          return card(t.name, `<p>${esc(t.description)}</p><p>${badges}</p>`, icon);
        })
        .join('')}</div>`
    : `<p class="lead">${esc(st(lang, 'home.toolsNone'))}</p>`;
  const pi = plansInfo(app);
  const opts = pi.options
    .map((o) =>
      card(
        st(lang, 'plan.months', { n: o.months }),
        `<p class="price">${esc(st(lang, 'home.perMonth', { price: money(o.perMonth) }))}</p><p class="muted">${esc(st(lang, 'home.paidOnce', { price: money(o.price) }))}</p>` +
          (o.saving > 0 ? `<p><span class="badge gold">${esc(st(lang, 'home.save', { n: o.saving }))}</span></p>` : ''),
        'star',
      ),
    )
    .join('');
  const tiers = pi.tiers
    .map((t) =>
      card(t.id === 'pro' ? 'Pro' : 'Ultra', `<p>${esc(st(lang, t.id === 'pro' ? 'home.proDesc' : 'home.ultraDesc'))}</p><p><span class="badge gold">${esc(t.available ? money(t.price) : st(lang, 'home.soon'))}</span></p>`, t.id === 'pro' ? 'globe' : 'star'),
    )
    .join('');
  const main = `<div class="cols"><div>
<h1>${esc(st(lang, 'home.title'))}</h1><p class="lead">${esc(tagline)}</p><p class="lead">${esc(st(lang, 'home.intro'))}</p>
<p class="only-narrow"><a class="btn red block" href="/download">${esc(st(lang, 'nav.download'))}</a></p>
<h2>${esc(st(lang, 'home.shotsTitle'))}</h2><div class="shots">${shots}</div>
<h2 id="tools">${esc(st(lang, 'home.toolsTitle'))}</h2>${tools}
<h2 id="plans">${esc(st(lang, 'home.plansTitle'))}</h2><p class="lead">${esc(st(lang, 'home.trial', { days: pi.trialDays }))}</p>
<div class="grid">${opts}${tiers}</div><p class="lead">${esc(st(lang, 'home.prepaid'))}</p>
<h2 id="req">${esc(st(lang, 'home.reqTitle'))}</h2><div class="panel">${linesHtml(stLines(lang, 'home.req'))}</div>
<h2 id="faq">${esc(st(lang, 'home.faqTitle'))}</h2><div class="panel faq">${linesHtml(stLines(lang, 'home.faq', { days: pi.trialDays }))}</div>
</div><aside class="side">${await downloadBox(r)}</aside></div>`;
  return layout(r, 'home', st(lang, 'home.title'), main);
}

async function downloadPage(r: Req): Promise<string> {
  const { lang } = r;
  const list = await listReleases(r.app);
  let body = `<h1>${esc(st(lang, 'download.title'))}</h1>`;
  if (!list.length) {
    body += `<div class="panel"><p>${esc(st(lang, 'download.none'))}</p></div>`;
  } else {
    const [top, ...older] = list;
    const row = (k: string, v: string, mono = false) => `<tr><th scope="row">${esc(st(lang, k))}</th><td${mono ? ' class="mono"' : ''}>${esc(v)}</td></tr>`;
    body += card(
      st(lang, 'download.latest', { version: top!.version }),
      `<table class="kv">${row('download.size', size(top!.size))}${row('download.date', date(top!.mtime))}${row('download.sha', top!.sha256, true)}</table>` +
        `<p><a class="btn red block" href="/download/${esc(top!.file)}" download>${esc(st(lang, 'download.button', { file: top!.file }))}</a></p>`,
      'download',
    );
    body += card(
      st(lang, 'download.checkTitle'),
      `<p>${esc(st(lang, 'download.check'))}</p><p><code>Get-FileHash .\\${esc(top!.file)} -Algorithm SHA256</code></p>`,
      'tick',
    );
    if (older.length)
      body += card(
        st(lang, 'download.older'),
        `<table class="kv">${older.map((o) => `<tr><th scope="row"><a href="/download/${esc(o.file)}">${esc(o.version)}</a></th><td class="mono">${esc(o.sha256)}</td></tr>`).join('')}</table>`,
        'book',
      );
  }
  body += card(st(lang, 'download.smartTitle'), linesHtml(stLines(lang, 'download.smart')), 'lock');
  return layout(r, 'download', st(lang, 'download.title'), `<div class="narrow">${body}</div>`);
}

let logCache: { key: string; html: string } | null = null;

/** CAP-NHAT.txt → HTML: "## x.y.z — Tên (ngày)" thành tiêu đề, "- " thành gạch đầu dòng; dòng đầu (tiêu đề file) bỏ qua. */
export function changelogHtml(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let html = '';
  let list = false;
  for (const raw of lines.slice(1)) {
    const line = raw.trimEnd();
    if (!line) continue;
    if (line.startsWith('- ')) {
      if (!list) html += '<ul>';
      list = true;
      html += `<li>${esc(line.slice(2))}</li>`;
      continue;
    }
    if (list) html += '</ul>';
    list = false;
    html += line.startsWith('## ') ? `<h2>${esc(line.slice(3))}</h2>` : `<p>${esc(line)}</p>`;
  }
  return list ? html + '</ul>' : html;
}

function changelogPage(r: Req): string {
  const { lang } = r;
  const file = changelogFile();
  let inner = '';
  if (file) {
    const s = statSync(file);
    const key = `${file}:${s.size}:${s.mtimeMs}`;
    if (logCache?.key !== key) logCache = { key, html: changelogHtml(readFileSync(file, 'utf8').slice(0, 400_000)) };
    inner = logCache.html;
  }
  return layout(r, 'changelog', st(lang, 'changelog.title'), `<div class="narrow"><h1>${esc(st(lang, 'changelog.title'))}</h1><div class="panel log">${inner || `<p>${esc(st(lang, 'changelog.none'))}</p>`}</div></div>`);
}

function field(r: Req, name: string, key: string, type: string, value = '', extra = ''): string {
  return `<label for="${name}">${esc(st(r.lang, key))}</label><input id="${name}" name="${name}" type="${type}" value="${esc(value)}" ${extra}>`;
}

function loginPage(r: Req, err = '', note = '', login = ''): string {
  const { lang } = r;
  const body =
    msg('err', err) +
    msg('ok', note) +
    `<form class="f" method="post" action="/login"><input type="hidden" name="csrf" value="${esc(r.csrf)}">` +
    field(r, 'login', 'auth.login', 'text', login, 'autocomplete="username" required maxlength="120"') +
    field(r, 'password', 'auth.password', 'password', '', 'autocomplete="current-password" required maxlength="200"') +
    `<button class="btn red block" type="submit">${esc(st(lang, 'auth.loginBtn'))}</button></form>` +
    `<p class="alt"><a href="/register">${esc(st(lang, 'auth.toRegister'))}</a></p>` +
    `<p class="alt"><a href="/support">${esc(st(lang, 'support.link'))}</a></p>`;
  return layout(r, 'login', st(lang, 'auth.loginTitle'), `<div class="narrow">${card(st(lang, 'auth.loginTitle'), body, 'user')}</div>`);
}

function registerPage(r: Req, err = '', v: Record<string, string> = {}): string {
  const { lang } = r;
  const body =
    msg('err', err) +
    msg('info', st(lang, 'auth.noTrial')) +
    `<form class="f" method="post" action="/register"><input type="hidden" name="csrf" value="${esc(r.csrf)}">` +
    field(r, 'email', 'auth.email', 'email', v.email ?? '', 'autocomplete="email" required maxlength="120"') +
    field(r, 'username', 'auth.username', 'text', v.username ?? '', 'autocomplete="username" required maxlength="40"') +
    `<div class="row2"><div>${field(r, 'password', 'auth.password', 'password', '', 'autocomplete="new-password" required minlength="8" maxlength="200"')}</div>` +
    `<div>${field(r, 'password2', 'auth.password2', 'password', '', 'autocomplete="new-password" required minlength="8" maxlength="200"')}</div></div>` +
    field(r, 'pin', 'auth.pin', 'password', '', 'inputmode="numeric" pattern="[0-9]{6}" autocomplete="off" required maxlength="6"') +
    `<p class="muted">${esc(st(lang, 'auth.pinHint'))}</p>` +
    `<button class="btn red block" type="submit">${esc(st(lang, 'auth.registerBtn'))}</button></form>` +
    `<p class="alt"><a href="/login">${esc(st(lang, 'auth.toLogin'))}</a></p>`;
  return layout(r, 'register', st(lang, 'auth.registerTitle'), `<div class="narrow">${card(st(lang, 'auth.registerTitle'), body, 'user')}</div>`);
}

function accountPage(r: Req, err = '', note = ''): string {
  const { lang, app } = r;
  const u = r.web!.user;
  const now = app.now();
  const plan = myPlans(app, u.id).find((p) => p.id === app.cfg.planScope);
  let planText = st(lang, 'account.planNone');
  let planCls = '';
  if (plan) {
    if (!plan.expiresAt) planText = st(lang, 'account.lifetime');
    else if (plan.expiresAt > now) planText = st(lang, 'account.planActive', { days: Math.max(1, Math.ceil((plan.expiresAt - now) / 86400_000)), date: date(plan.expiresAt) });
    else {
      planText = st(lang, 'account.planEnded', { date: date(plan.expiresAt) });
      planCls = 'red';
    }
  }
  const names = new Map(listPublished(app).map((p) => [p.manifest.id, localText(p, lang).name]));
  const bought = app.db
    .all<{ module_id: string }>(`SELECT module_id FROM licenses WHERE user_id=? AND module_id NOT LIKE 'plan:%' AND source<>'default' ORDER BY module_id`, [u.id])
    .map((x) => names.get(x.module_id) ?? x.module_id);
  const info =
    `<table class="kv"><tr><th scope="row">${esc(st(lang, 'account.email'))}</th><td>${esc(u.email)}</td></tr>` +
    `<tr><th scope="row">${esc(st(lang, 'account.since'))}</th><td>${esc(date(u.created_at))}</td></tr></table>`;
  const planBody = `<p class="price">${esc(planText)}</p><p class="muted">${esc(st(lang, 'account.planHow'))}</p>`;
  const mods = bought.length ? `<p>${bought.map((n) => `<span class="badge">${esc(n)}</span>`).join('')}</p>` : `<p class="muted">${esc(st(lang, 'account.modulesNone'))}</p>`;
  const pw =
    msg('err', err) +
    `<form class="f" method="post" action="/account/password"><input type="hidden" name="csrf" value="${esc(r.csrf)}">` +
    field(r, 'old', 'account.pwOld', 'password', '', 'autocomplete="current-password" required maxlength="200"') +
    `<div class="row2"><div>${field(r, 'new', 'account.pwNew', 'password', '', 'autocomplete="new-password" required minlength="8" maxlength="200"')}</div>` +
    `<div>${field(r, 'new2', 'account.pwNew2', 'password', '', 'autocomplete="new-password" required minlength="8" maxlength="200"')}</div></div>` +
    `<p class="muted">${esc(st(lang, 'account.pwNote'))}</p><button class="btn block" type="submit">${esc(st(lang, 'account.pwBtn'))}</button></form>`;
  const main =
    `<div class="narrow"><h1>${esc(st(lang, 'account.hello', { name: u.username }))}</h1>${msg('ok', note)}` +
    card(st(lang, 'account.title'), info, 'user') +
    card(st(lang, 'account.plan'), planBody, 'star', planCls) +
    card(st(lang, 'account.modules'), mods, 'crate') +
    card(st(lang, 'account.pwTitle'), pw, 'lock') +
    `</div>`;
  return layout(r, 'account', st(lang, 'account.title'), main);
}

function supportPage(r: Req, err = '', note = '', v: Record<string, string> = {}): string {
  const { lang, app } = r;
  const topics = SUPPORT_TOPICS.map((t) => `<option value="${t}"${(v.topic ?? '') === t ? ' selected' : ''}>${esc(st(lang, `support.topic.${t}`))}</option>`).join('');
  const emailField = r.web
    ? `<p class="muted">${esc(st(lang, 'support.asUser', { name: r.web.user.username, email: r.web.user.email }))}</p>`
    : field(r, 'email', 'auth.email', 'email', v.email ?? '', 'autocomplete="email" required maxlength="120"') + `<p class="muted">${esc(st(lang, 'support.emailHint'))}</p>`;
  const form =
    msg('err', err) +
    msg('ok', note) +
    `<form class="f" method="post" action="/support"><input type="hidden" name="csrf" value="${esc(r.csrf)}">` +
    emailField +
    `<label for="topic">${esc(st(lang, 'support.topicLabel'))}</label><select id="topic" name="topic" required>${topics}</select>` +
    field(r, 'order', 'support.order', 'text', v.order ?? '', 'maxlength="24" autocomplete="off"') +
    `<label for="body">${esc(st(lang, 'support.body'))}</label><textarea id="body" name="body" rows="6" required minlength="5" maxlength="${SUPPORT_MAX_BODY}">${esc(v.body ?? '')}</textarea>` +
    `<p class="muted">${esc(st(lang, 'support.noSecrets'))}</p>` +
    `<button class="btn red block" type="submit">${esc(st(lang, 'support.send'))}</button></form>`;
  let mine = '';
  if (r.web) {
    const rows = mySupport(app, r.web.user.id);
    mine = card(
      st(lang, 'support.mine'),
      rows.length
        ? rows
            .map(
              (m) =>
                `<div class="ticket"><p class="muted">#${m.id} · ${esc(date(m.at))} · ${esc(st(lang, `support.topic.${m.topic}`))} · ${esc(st(lang, m.status === 'done' ? 'support.done' : 'support.open'))}</p><p class="pre">${esc(m.body)}</p>` +
                (m.order_code ? `<p class="muted">${esc(st(lang, 'support.orderShort'))}: ${esc(m.order_code)}</p>` : '') +
                (m.reply ? `<p class="reply"><b>${esc(st(lang, 'support.reply'))}</b> ${esc(m.reply)}</p>` : '') +
                `</div>`,
            )
            .join('')
        : `<p class="muted">${esc(st(lang, 'support.none'))}</p>`,
      'book',
    );
  }
  const intro = `<p class="lead">${esc(st(lang, 'support.intro'))}</p>`;
  return layout(r, 'support', st(lang, 'support.title'), `<div class="narrow"><h1>${esc(st(lang, 'support.title'))}</h1>${intro}${card(st(lang, 'support.formTitle'), form, 'memo')}${mine}</div>`);
}

function notFoundPage(r: Req): string {
  return layout(r, 'none', st(r.lang, 'err.notFound'), `<div class="narrow"><div class="panel"><h1>${esc(st(r.lang, 'err.notFound'))}</h1><p><a href="/">${esc(st(r.lang, 'err.back'))}</a></p></div></div>`);
}

// ---------- file tĩnh ----------
const STATIC_TYPES: Record<string, string> = { css: 'text/css; charset=utf-8', png: 'image/png', webp: 'image/webp', ttf: 'font/ttf', txt: 'text/plain; charset=utf-8' };

const staticCache = new Map<string, ArrayBuffer | null>();

function serveStatic(rel: string): Response | null {
  // chỉ tên an toàn: site.css, boldpixels.ttf, img/<tên>.png|webp
  if (!/^(img\/)?[a-z0-9][a-z0-9-]*\.(css|png|webp|ttf|txt)$/i.test(rel)) return null;
  // giữ trong bộ nhớ (cả thư mục < 1 MB): không đọc đĩa mỗi lần, tên lạ cũng chỉ nhớ "không có"
  let data = staticCache.get(rel);
  if (data === undefined) {
    const file = join(siteDir(), rel);
    if (existsSync(file)) {
      const b = readFileSync(file);
      data = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    } else data = null;
    if (data || staticCache.size < 500) staticCache.set(rel, data);
  }
  if (!data) return null;
  const ext = rel.slice(rel.lastIndexOf('.') + 1).toLowerCase();
  return new Response(data, {
    headers: { 'content-type': STATIC_TYPES[ext]!, 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' },
  });
}

// ---------- định tuyến ----------
export function pickSiteLang(c: Ctx, cookies: Record<string, string>): SiteLang {
  const q = c.url.searchParams.get('lang');
  if (q === 'vi' || q === 'en') return q;
  const ck = cookies[LANG_COOKIE];
  if (ck === 'vi' || ck === 'en') return ck;
  return /^vi\b/i.test(c.req.headers.get('accept-language') ?? '') ? 'vi' : 'en';
}

const PAGES = new Set(['/', '/download', '/changelog', '/login', '/register', '/account', '/support']);
const POSTS = new Set(['/login', '/register', '/logout', '/account/password', '/support']);

function authLimited(r: Req): boolean {
  return !r.app.limiter.allow(`auth:${r.c.ip}`, r.app.cfg.authLimitPerMin, 60_000);
}

export async function handle(c: Ctx, app: App): Promise<Response | null> {
  if (!app.cfg.siteEnabled) return null;
  if ((c.method === 'GET' || c.method === 'HEAD') && c.path.startsWith('/site/')) return serveStatic(c.path.slice(6));
  if (c.method === 'GET' && c.path === '/favicon.ico') return serveStatic('img/k-48.png');
  const isGet = c.method === 'GET' || c.method === 'HEAD';
  const known = (isGet && PAGES.has(c.path)) || (c.method === 'POST' && POSTS.has(c.path));
  // trang lạ mà trình duyệt mở (Accept: text/html) → trang 404 đẹp; còn lại (API, tải file) để handler khác / 404 JSON
  const browser404 = isGet && !known && !c.path.startsWith('/api/') && !c.path.startsWith('/download/') && (c.req.headers.get('accept') ?? '').includes('text/html');
  if (!known && !browser404) return null;

  const cookies = parseCookies(c.req.headers.get('cookie'));
  const r: Req = { c, app, lang: 'en', cookies, set: [], web: null, csrf: '' };
  r.lang = pickSiteLang(c, cookies);
  const q = c.url.searchParams.get('lang');
  if ((q === 'vi' || q === 'en') && cookies[LANG_COOKIE] !== q) r.set.push(cookie(LANG_COOKIE, q, { maxAge: 365 * 86400, httpOnly: false }));
  r.web = webSession(app, cookies);
  r.csrf = csrfOf(r);
  if (browser404) return html(r, notFoundPage(r), 404);

  if (isGet) {
    switch (c.path) {
      case '/':
        return html(r, await homePage(r));
      case '/download':
        return html(r, await downloadPage(r));
      case '/changelog':
        return html(r, changelogPage(r));
      case '/login': {
        if (r.web) return redirect(r, '/account');
        const m = c.url.searchParams.get('m');
        return html(r, loginPage(r, '', m === 'out' ? st(r.lang, 'auth.loggedOut') : m === 'pw' ? st(r.lang, 'auth.pwChanged') : ''), 200, true);
      }
      case '/register':
        if (r.web) return redirect(r, '/account');
        return html(r, registerPage(r, app.cfg.allowRegister ? '' : st(r.lang, 'auth.closed')), 200, true);
      case '/account':
        if (!r.web) return redirect(r, '/login');
        return html(r, accountPage(r), 200, true);
      case '/support':
        return html(r, supportPage(r, '', c.url.searchParams.get('m') === 'sent' ? st(r.lang, 'support.sent') : ''), 200, true);
    }
    return null;
  }

  // ---- POST: biểu mẫu ----
  const form = await readForm(c.req);
  const sent = form?.csrf ?? '';
  const csrfOk = !!form && !!r.cookies[CSRF_COOKIE] && sent.length === 32 && safeEqual(sent, r.cookies[CSRF_COOKIE]!) && sameOrigin(c, app.cfg.publicUrl);
  const f = form ?? {};
  if (!csrfOk) {
    // mã cũ / thiếu / gửi từ trang khác: không làm gì, cấp mã mới và hiện lại biểu mẫu
    r.set.push(cookie(CSRF_COOKIE, '', { maxAge: 0, sameSite: 'Strict' }));
    delete r.cookies[CSRF_COOKIE];
    r.csrf = csrfOf(r);
    const err = st(r.lang, 'auth.csrf');
    if (c.path === '/register') return html(r, registerPage(r, err, { email: f.email ?? '', username: f.username ?? '' }), 403, true);
    if (c.path === '/account/password' && r.web) return html(r, accountPage(r, err), 403, true);
    if (c.path === '/support') return html(r, supportPage(r, err, '', f), 403, true);
    return html(r, loginPage(r, err), 403, true);
  }

  switch (c.path) {
    case '/login': {
      if (authLimited(r)) return html(r, loginPage(r, st(r.lang, 'auth.slow'), '', f.login ?? ''), 429, true);
      const res = await checkLogin(app, c.ip, String(f.login ?? ''), String(f.password ?? ''));
      if (!res.ok) {
            const err =
          res.error === 'limit' ? st(r.lang, 'auth.limit') : res.error === 'suspended' ? st(r.lang, 'auth.suspended', { date: date(res.until ?? app.now()) }) : st(r.lang, 'auth.badLogin');
        return html(r, loginPage(r, err, '', f.login ?? ''), res.error === 'bad_login' ? 401 : 403, true);
      }
      return startWeb(r, res.user);
    }
    case '/register': {
      if (authLimited(r)) return html(r, registerPage(r, st(r.lang, 'auth.slow'), f), 429, true);
      if ((f.password ?? '') !== (f.password2 ?? '')) return html(r, registerPage(r, st(r.lang, 'auth.mismatch'), f), 400, true);
      const made = await createAccount(app, c.ip, null, { email: f.email, username: f.username, password: f.password, pin: f.pin });
      if (!made.ok) {
        // "taken": không nói là email hay tên đã có người dùng (không lộ tài khoản có tồn tại)
        const err =
          made.error === 'closed' ? st(r.lang, 'auth.closed') : made.error === 'limit' ? st(r.lang, 'auth.limit') : made.error === 'taken' ? st(r.lang, 'auth.cantRegister') : st(r.lang, made.key);
        return html(r, registerPage(r, err, f), made.error === 'invalid' ? 400 : 403, true);
      }
      console.log(`[site] web sign-up user #${made.user.id}`);
      return startWeb(r, made.user);
    }
    case '/support': {
      // không chặn IP bị chặn / tài khoản bị khoá: họ cần kênh này để khiếu nại
      if (!app.limiter.allow(`support:${c.ip}`, 3, 10 * 60_000)) return html(r, supportPage(r, st(r.lang, 'support.err.slow'), '', f), 429, true);
      const res = addSupport(app, {
        userId: r.web?.user.id ?? null,
        email: r.web ? r.web.user.email : String(f.email ?? ''),
        topic: String(f.topic ?? ''),
        body: String(f.body ?? ''),
        orderCode: String(f.order ?? ''),
        ip: c.ip,
      });
      if (!res.ok) return html(r, supportPage(r, st(r.lang, `support.err.${res.error}`), '', f), res.error === 'limit' ? 429 : 400, true);
      console.log(`[site] support message #${res.id}`);
      return redirect(r, '/support?m=sent');
    }
    case '/logout': {
      if (r.web) app.db.run(`DELETE FROM sessions WHERE token_hash=?`, [r.web.session.token_hash]);
      r.set.push(cookie(SESSION_COOKIE, '', { maxAge: 0 }));
      return redirect(r, '/login?m=out');
    }
    case '/account/password': {
      if (!r.web) return redirect(r, '/login');
      if (authLimited(r)) return html(r, accountPage(r, st(r.lang, 'auth.slow')), 429, true);
      if ((f.new ?? '') !== (f.new2 ?? '')) return html(r, accountPage(r, st(r.lang, 'auth.mismatch')), 400, true);
      // đổi mật khẩu trên web: đăng xuất ở MỌI nơi (mọi trình duyệt + app), kể cả phiên này
      const res = await changePassword(app, r.web.user, String(f.old ?? ''), String(f.new ?? ''), null);
      if (res === 'bad_old') return html(r, accountPage(r, st(r.lang, 'account.badOld')), 401, true);
      if (res !== 'ok') return html(r, accountPage(r, st(r.lang, res)), 400, true);
      console.log(`[site] password changed on the web for user #${r.web.user.id}; all sessions ended`);
      r.set.push(cookie(SESSION_COOKIE, '', { maxAge: 0 }));
      return redirect(r, '/login?m=pw');
    }
  }
  return fail(404, 'not_found');
}

function startWeb(r: Req, user: UserRow): Response {
  const token = createSession(r.app, user.id, null, 'web', Math.min(WEB_SESSION_DAYS, r.app.cfg.sessionDays));
  r.set.push(cookie(SESSION_COOKIE, token, { maxAge: Math.min(WEB_SESSION_DAYS, r.app.cfg.sessionDays) * 86400 }));
  // đổi mã CSRF sau khi đăng nhập
  r.set.push(cookie(CSRF_COOKIE, '', { maxAge: 0, sameSite: 'Strict' }));
  return redirect(r, '/account');
}
