// Trang tĩnh của máy chủ: /admin (công cụ của chủ), /privacy, /terms. Không phải giao diện app (app là Godot).
// Nội dung quyền riêng tư / điều khoản là BẢN NHÁP — chủ cần đọc và sửa trước khi mở bán.
import { fail, type App, type Ctx } from './http.ts';
import enLang from '../lang/en.json';
import viLang from '../lang/vi.json';

const STYLE = `body{font:15px/1.55 system-ui,sans-serif;max-width:860px;margin:24px auto;padding:0 16px;background:#2b1f24;color:#f6ead8}
h1,h2{color:#f4c35a}a{color:#9ad1ff}button,input,select{font:inherit;padding:8px 12px;border-radius:6px;border:1px solid #8a5a4a;background:#fff8ea;color:#3b2026;min-height:44px}
button{background:#dc9a78;cursor:pointer}#support textarea{width:100%;min-width:220px;font:inherit;padding:6px;box-sizing:border-box}#support button{white-space:nowrap}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #5a4048;padding:6px;text-align:left;vertical-align:top}
.card{background:#3b2a30;border-radius:10px;padding:14px 18px;margin:14px 0}.muted{opacity:.7}.err{color:#ff9a9a}.ok{color:#9ae6a0}.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
code{background:#1f171a;padding:1px 5px;border-radius:4px}`;

export const ADMIN_HTML = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>KamiAIO — quản trị</title><style>${STYLE}</style></head><body>
<h1>KamiAIO — quản trị máy chủ</h1>
<div class="card" id="login"><p>Nhập <code>admin_key</code> trong config.txt của máy chủ. Khoá chỉ giữ trong tab này (sessionStorage).</p>
<div class="row"><input id="key" type="password" autocomplete="off" placeholder="admin_key" size="40"><button id="go">Vào</button></div><p class="err" id="loginErr"></p></div>
<div id="main" hidden>
<div class="card"><h2>Tổng quan</h2><div id="stats"></div><div class="row"><button id="refresh">Làm mới</button><button id="logout">Thoát</button></div></div>
<div class="card"><h2>Thông báo cho mọi app</h2><div class="row"><input id="ann" size="60" maxlength="300"><button id="annSave">Lưu</button></div><p class="muted">Ghi thẳng vào dòng <code>announcement</code> của config.txt.</p></div>
<div class="card"><h2>Người dùng</h2><div class="row"><input id="q" placeholder="tên hoặc email"><button id="search">Tìm</button></div>
<div class="row"><input id="gUser" placeholder="tên người dùng"><input id="gMod" placeholder="id module (vd. karaoke)"><button id="grant">Cấp</button><button id="revoke">Thu hồi</button></div>
<div class="row"><input id="pUser" placeholder="tên người dùng"><input id="pDays" type="number" placeholder="số ngày (âm = trừ)" size="14"><button id="planGive">Cấp / gia hạn gói</button><button id="trialReset">Cho dùng thử lại</button></div>
<table id="users"></table></div>
<div class="card"><h2>Chống lạm dụng</h2><p class="muted" id="abInfo"></p>
<div class="row"><input id="ipVal" placeholder="địa chỉ IP"><input id="ipReason" placeholder="lý do"><button id="ipBlock">Chặn IP</button><button id="ipUnblock">Bỏ chặn</button></div>
<div class="row"><input id="bUser" placeholder="tên người dùng"><input id="bDays" type="number" placeholder="số ngày" size="8"><button id="ban">Khoá tài khoản</button><button id="unban">Gỡ khoá</button></div>
<h3>Tài khoản đang bị khoá</h3><table id="bans"></table><h3>IP bị chặn</h3><table id="blacklist"></table><h3>Đáng ngờ</h3><table id="flags"></table></div>
<div class="card"><h2>Hỗ trợ</h2><p class="muted">Tin gửi từ trang /support. Người đã đăng nhập thấy câu trả lời ở /support; người chưa đăng nhập: trả lời qua email của họ.</p>
<div class="row"><button id="supAll">Xem cả tin đã xong</button></div><table id="support"></table></div>
<div class="card"><h2>Đơn hàng gần đây</h2><table id="orders"></table></div>
<div class="card"><h2>Sao lưu</h2><p class="muted" id="bkInfo"></p><div class="row"><button id="backup">Sao lưu ngay</button></div><table id="backups"></table></div>
</div><p class="err" id="err"></p>
<script src="/admin.js"></script></body></html>`;

export const ADMIN_JS = `'use strict';
const $ = (id) => document.getElementById(id);
let key = sessionStorage.getItem('kamiAdminKey') || '';
function el(tag, text) { const e = document.createElement(tag); if (text != null) e.textContent = String(text); return e; }
function when(t) { return t ? new Date(t).toLocaleString('vi-VN') : ''; }
function money(n) { return Number(n || 0).toLocaleString('vi-VN') + ' đ'; }
function size(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB'; }
async function api(method, path, body) {
  const r = await fetch(path, { method, headers: { 'x-admin-key': key, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
  return d;
}
function table(t, head, rows) {
  t.replaceChildren();
  const tr = el('tr'); head.forEach((h) => tr.append(el('th', h))); t.append(tr);
  rows.forEach((cells) => { const r = el('tr'); cells.forEach((c) => r.append(c instanceof Node ? (() => { const td = el('td'); td.append(c); return td; })() : el('td', c))); t.append(r); });
}
function show(msg, good) { $('err').textContent = msg || ''; $('err').className = good ? 'ok' : 'err'; }
function ok(msg) { show(msg, true); }
async function load() {
  const s = await api('GET', '/api/admin/stats');
  const st = $('stats'); st.replaceChildren();
  [['Phiên bản', s.version + ' (' + s.runtime + ', ' + s.sqlite + ')'], ['Địa chỉ công khai', s.publicUrl], ['Người dùng', s.users + ' (hoạt động 24h: ' + s.activeDay + ')'],
   ['Đơn đã trả', s.ordersPaid + ' · ' + money(s.revenue)], ['Đơn đang chờ', s.ordersPending], ['Sao lưu', s.backups + (s.lastBackup ? ' · mới nhất ' + when(s.lastBackup.time) : '')],
   ['Bản app mới nhất', s.release ? s.release.version + ' · ' + size(s.release.size) : 'chưa có'], ['Module', s.modules.map((m) => m.id + ' ' + m.version + (m.price ? ' (' + money(m.price) + ')' : '')).join(', ')],
   ['Chạy được', Math.round(s.uptimeSec / 60) + ' phút']].forEach(([k, v]) => { const p = el('p'); p.append(el('b', k + ': '), document.createTextNode(String(v))); st.append(p); });
  $('ann').value = s.announcement || '';
  await users(); await orders(); await backups(); await abuse(); await support();
}
let supAll = false;
const TOPIC = { payment: 'Thanh toán', account: 'Tài khoản / bị khoá', bug: 'Lỗi app', other: 'Khác' };
async function support() {
  const d = await api('GET', '/api/admin/support' + (supAll ? '?all=1' : ''));
  table($('support'), ['Lúc', 'Người gửi', 'Chủ đề', 'Nội dung', 'Trả lời', ''], d.messages.map((m) => {
    const who = (m.username ? m.username + ' · ' : '') + m.email + (m.order_code ? ' · đơn ' + m.order_code : '');
    const box = el('textarea'); box.rows = 2; box.cols = 30; box.maxLength = 2000; box.value = m.reply || '';
    const btn = el('button', m.status === 'done' ? 'Lưu' : 'Trả lời & xong');
    btn.onclick = async () => { try { await api('POST', '/api/admin/support/reply', { id: m.id, reply: box.value, done: true }); ok('Đã lưu trả lời #' + m.id); await support(); } catch (e) { show(e.message); } };
    return [when(m.at), who, TOPIC[m.topic] || m.topic, m.body, box, btn];
  }));
}
async function abuse() {
  const d = await api('GET', '/api/admin/abuse');
  const st = d.settings;
  $('abInfo').textContent = 'Khi một IP có hơn ' + st.maxLoginsPerIp + ' tài khoản đăng nhập: ' + (st.action === 'ban' ? 'chặn IP + khoá ' + st.banDays + ' ngày' : 'chỉ đánh dấu') + '. Tối đa ' + st.maxAccountsPerIp + ' tài khoản mới / IP. Danh sách trắng: ' + (st.whitelist.join(', ') || 'trống') + '. Lưu ý: mạng di động / CGNAT dùng chung IP.';
  table($('bans'), ['Tên', 'Email', 'Đến', 'Lý do', ''], d.bans.map((b) => {
    const btn = el('button', 'Gỡ khoá');
    btn.onclick = async () => { try { await api('POST', '/api/admin/user/unban', { username: b.username }); ok('Đã gỡ khoá ' + b.username); await abuse(); await users(); } catch (e) { show(e.message); } };
    return [b.username, b.email, when(b.until), b.reason, btn];
  }));
  table($('blacklist'), ['IP', 'Lý do', 'Lúc', ''], d.blacklist.map((b) => {
    const btn = el('button', 'Bỏ chặn');
    btn.onclick = async () => { try { await api('POST', '/api/admin/ip/unblock', { ip: b.ip }); ok('Đã bỏ chặn ' + b.ip); await abuse(); } catch (e) { show(e.message); } };
    return [b.ip, b.reason, when(b.at), btn];
  }));
  table($('flags'), ['IP', 'Loại', 'Chi tiết', 'Lúc'], d.flags.map((f) => [f.ip, f.kind, f.detail, when(f.at)]));
}
function plansText(u) {
  return (u.plans || []).map((p) => p.id + ' → ' + when(p.expiresAt) + (p.source === 'trial' ? ' (thử)' : '')).join(', ');
}
async function users() {
  const d = await api('GET', '/api/admin/users?q=' + encodeURIComponent($('q').value));
  table($('users'), ['#', 'Tên', 'Email', 'Tạo lúc', 'Gói', 'Module', 'Khoá'], d.users.map((u) => [u.id, u.username, u.email, when(u.created_at), plansText(u), u.owned.join(', '), u.ban ? 'đến ' + when(u.ban.until) + ' (' + u.ban.reason + ')' : '']));
}
async function orders() {
  const d = await api('GET', '/api/admin/orders');
  table($('orders'), ['Mã', 'Người mua', 'Module', 'Số tiền', 'Trạng thái', 'Tạo lúc', 'Trả lúc'], d.orders.map((o) => [o.code, o.username, o.module_id, money(o.amount), o.status, when(o.created_at), when(o.paid_at)]));
}
async function backups() {
  const d = await api('GET', '/api/admin/backups');
  $('bkInfo').textContent = 'Tự sao lưu mỗi ' + d.everyHours + ' giờ, giữ ' + d.keep + ' bản (thư mục data/backups).';
  table($('backups'), ['File', 'Lúc', 'Cỡ', ''], d.backups.map((b) => {
    const btn = el('button', 'Khôi phục');
    btn.onclick = async () => {
      if (!confirm('Khôi phục ' + b.name + '? Dữ liệu hiện tại được sao lưu trước, nhưng mọi thay đổi sau bản này sẽ mất khỏi máy chủ đang chạy.')) return;
      try { const r = await api('POST', '/api/admin/restore', { name: b.name }); ok('Đã khôi phục. Bản trước khi khôi phục: ' + r.before); await load(); } catch (e) { show(e.message); }
    };
    return [b.name, when(b.time), size(b.size), btn];
  }));
}
async function grant(kind) {
  try { await api('POST', '/api/admin/user/' + kind, { username: $('gUser').value.trim(), moduleId: $('gMod').value.trim() }); ok(kind === 'grant' ? 'Đã cấp.' : 'Đã thu hồi.'); await users(); } catch (e) { show(e.message); }
}
async function enter() {
  try { await load(); $('login').hidden = true; $('main').hidden = false; $('loginErr').textContent = ''; }
  catch (e) { $('login').hidden = false; $('main').hidden = true; $('loginErr').textContent = e.message === 'unauthorized' ? 'Sai khoá.' : e.message; }
}
$('go').onclick = () => { key = $('key').value.trim(); sessionStorage.setItem('kamiAdminKey', key); enter(); };
$('key').onkeydown = (e) => { if (e.key === 'Enter') $('go').onclick(); };
$('logout').onclick = () => { sessionStorage.removeItem('kamiAdminKey'); key = ''; location.reload(); };
$('refresh').onclick = () => load().catch((e) => show(e.message));
$('search').onclick = () => users().catch((e) => show(e.message));
$('grant').onclick = () => grant('grant');
$('revoke').onclick = () => grant('revoke');
async function post(path, body, msg) { try { await api('POST', path, body); ok(msg); await users(); await abuse(); } catch (e) { show(e.message); } }
$('planGive').onclick = () => post('/api/admin/user/plan', { username: $('pUser').value.trim(), days: Number($('pDays').value) }, 'Đã cập nhật gói.');
$('trialReset').onclick = () => post('/api/admin/trial/reset', { username: $('pUser').value.trim() }, 'Tài khoản (và máy của nó) được dùng thử lại.');
$('supAll').onclick = async () => { supAll = !supAll; $('supAll').textContent = supAll ? 'Chỉ tin chưa xong' : 'Xem cả tin đã xong'; try { await support(); } catch (e) { show(e.message); } };
$('ipBlock').onclick = () => post('/api/admin/ip/block', { ip: $('ipVal').value.trim(), reason: $('ipReason').value.trim() }, 'Đã chặn IP.');
$('ipUnblock').onclick = () => post('/api/admin/ip/unblock', { ip: $('ipVal').value.trim() }, 'Đã bỏ chặn IP.');
$('ban').onclick = () => post('/api/admin/user/ban', { username: $('bUser').value.trim(), days: Number($('bDays').value) || undefined }, 'Đã khoá tài khoản.');
$('unban').onclick = () => post('/api/admin/user/unban', { username: $('bUser').value.trim() }, 'Đã gỡ khoá.');
$('backup').onclick = async () => { try { const r = await api('POST', '/api/admin/backup'); ok('Đã sao lưu ' + r.backup.name); await load(); } catch (e) { show(e.message); } };
$('annSave').onclick = async () => { try { await api('POST', '/api/admin/announcement', { text: $('ann').value }); ok('Đã lưu thông báo.'); } catch (e) { show(e.message); } };
if (key) enter();
`;

// ---- Quyền riêng tư / điều khoản (bản nháp, en + vi) ----
interface Doc {
  title: string;
  body: string[];
}
type Lang = 'en' | 'vi';

// Một nguồn duy nhất: khoá legal.* trong lang/*.json (app hiện cùng nội dung). Bản nháp — chủ duyệt trước khi bán.
type LegalLang = { legal: { privacy: Doc; terms: Doc; draft: string } };
const LEGAL: Record<Lang, LegalLang['legal']> = { en: (enLang as unknown as LegalLang).legal, vi: (viLang as unknown as LegalLang).legal };

export const PRIVACY: Record<Lang, Doc> = { en: LEGAL.en.privacy, vi: LEGAL.vi.privacy };
export const TERMS: Record<Lang, Doc> = { en: LEGAL.en.terms, vi: LEGAL.vi.terms };

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function renderDoc(doc: Doc, brand: string, other: { href: string; label: string }): string {
  let html = '';
  let list = false;
  for (const line of doc.body) {
    if (line.startsWith('- ')) {
      if (!list) html += '<ul>';
      list = true;
      html += `<li>${esc(line.slice(2))}</li>`;
      continue;
    }
    if (list) html += '</ul>';
    list = false;
    html += line.startsWith('# ') ? `<h2>${esc(line.slice(2))}</h2>` : `<p>${esc(line)}</p>`;
  }
  if (list) html += '</ul>';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(brand)} — ${esc(doc.title)}</title><style>${STYLE}</style></head>
<body><h1>${esc(brand)} — ${esc(doc.title)}</h1>${html}<p class="muted"><a href="${esc(other.href)}">${esc(other.label)}</a></p></body></html>`;
}

export function pickLang(c: Ctx): Lang {
  const q = c.url.searchParams.get('lang');
  if (q === 'vi' || q === 'en') return q;
  return /^vi\b/i.test(c.req.headers.get('accept-language') ?? '') ? 'vi' : 'en';
}

export function handle(c: Ctx, app: App): Response | null {
  if (c.method !== 'GET' || (c.path !== '/privacy' && c.path !== '/terms')) return null;
  const lang = pickLang(c);
  const docs = c.path === '/privacy' ? PRIVACY : TERMS;
  const other: Lang = lang === 'vi' ? 'en' : 'vi';
  const html = renderDoc({ ...docs[lang], body: [...docs[lang].body, LEGAL[lang].draft] }, app.cfg.brandName, { href: `${c.path}?lang=${other}`, label: other === 'vi' ? 'Tiếng Việt' : 'English' });
  if (!html) return fail(404, 'not_found');
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'cache-control': 'public, max-age=600' } });
}
