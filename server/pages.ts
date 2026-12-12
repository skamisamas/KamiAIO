// Trang tĩnh của máy chủ: /admin (công cụ của chủ), /privacy, /terms. Không phải giao diện app (app là Godot).
// Nội dung quyền riêng tư / điều khoản là BẢN NHÁP — chủ cần đọc và sửa trước khi mở bán.
import { fail, type App, type Ctx } from './http.ts';

const STYLE = `body{font:15px/1.55 system-ui,sans-serif;max-width:860px;margin:24px auto;padding:0 16px;background:#2b1f24;color:#f6ead8}
h1,h2{color:#f4c35a}a{color:#9ad1ff}button,input,select{font:inherit;padding:8px 12px;border-radius:6px;border:1px solid #8a5a4a;background:#fff8ea;color:#3b2026;min-height:44px}
button{background:#dc9a78;cursor:pointer}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #5a4048;padding:6px;text-align:left;vertical-align:top}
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
<table id="users"></table></div>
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
  await users(); await orders(); await backups();
}
async function users() {
  const d = await api('GET', '/api/admin/users?q=' + encodeURIComponent($('q').value));
  table($('users'), ['#', 'Tên', 'Email', 'Tạo lúc', 'Module'], d.users.map((u) => [u.id, u.username, u.email, when(u.created_at), u.owned.join(', ')]));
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

export const PRIVACY: Record<Lang, Doc> = {
  en: {
    title: 'Privacy',
    body: [
      '# What the KamiAIO server stores',
      '- Your account: email, username, the time it was created. Your password and PIN are stored only as salted hashes; nobody can read them back.',
      '- Sign-in sessions: a hashed token, when it was used last, and the app version.',
      '- Modules you own and your orders (module, amount, status, time). Bank payments are confirmed by SePay; KamiAIO never sees your bank login or card.',
      '# What stays on your computer',
      '- Your songs, lyrics, audio, video, samples and notes stay in your data folder. They are not uploaded to the KamiAIO server.',
      '- BandLab runs in your own browser with a separate profile. KamiAIO talks to that window only on your computer (127.0.0.1) and does not send your BandLab account or projects to the KamiAIO server.',
      '- Log files stay on your computer. Passwords, PINs, tokens and keys are removed before anything is written.',
      '# How long we keep it',
      '- Account data is kept while your account exists. Server backups are kept for a limited time and then deleted automatically.',
      '# Your choices',
      '- Ask the owner (support contact in the app) to see, correct or delete your account data.',
    ],
  },
  vi: {
    title: 'Quyền riêng tư',
    body: [
      '# Máy chủ KamiAIO lưu gì',
      '- Tài khoản: email, tên người dùng, thời điểm tạo. Mật khẩu và mã PIN chỉ lưu dạng băm có muối; không ai đọc ngược lại được.',
      '- Phiên đăng nhập: mã phiên đã băm, lần dùng gần nhất và phiên bản app.',
      '- Module bạn sở hữu và đơn hàng (module, số tiền, trạng thái, thời gian). Thanh toán ngân hàng do SePay xác nhận; KamiAIO không bao giờ thấy thông tin đăng nhập ngân hàng hay thẻ của bạn.',
      '# Những gì nằm trên máy bạn',
      '- Bài hát, lời, âm thanh, video, sample và ghi chú nằm trong thư mục dữ liệu của bạn, không tải lên máy chủ KamiAIO.',
      '- BandLab chạy trong trình duyệt của bạn với hồ sơ riêng. KamiAIO chỉ nói chuyện với cửa sổ đó ngay trên máy bạn (127.0.0.1) và không gửi tài khoản hay project BandLab của bạn lên máy chủ KamiAIO.',
      '- File log nằm trên máy bạn. Mật khẩu, PIN, mã phiên và khoá bị xoá trước khi ghi.',
      '# Lưu bao lâu',
      '- Dữ liệu tài khoản được giữ khi tài khoản còn tồn tại. Bản sao lưu máy chủ chỉ giữ một thời gian rồi tự xoá.',
      '# Quyền của bạn',
      '- Liên hệ chủ (mục hỗ trợ trong app) để xem, sửa hoặc xoá dữ liệu tài khoản.',
    ],
  },
};

export const TERMS: Record<Lang, Doc> = {
  en: {
    title: 'Terms of use',
    body: [
      '# Using KamiAIO',
      '- KamiAIO is a set of tools that works next to BandLab. It is not made by, endorsed by or connected to BandLab Technologies.',
      '- You are responsible for following BandLab\'s own terms when you use BandLab, and for having the rights to any song, video or lyrics you import.',
      '- Keep your password and PIN private. Accounts are personal.',
      '# Paid modules',
      '- A paid module is a one-time purchase for your account. The price shown before you pay is the price you pay.',
      '- If a payment went through but the module did not unlock, contact support with the payment code.',
      '# No warranty',
      '- KamiAIO is provided as is. Keep your own copies of important files. We may change or stop features, and will try to give notice in the app.',
    ],
  },
  vi: {
    title: 'Điều khoản sử dụng',
    body: [
      '# Dùng KamiAIO',
      '- KamiAIO là bộ công cụ chạy cạnh BandLab. KamiAIO không do BandLab Technologies làm ra, bảo trợ hay liên kết.',
      '- Bạn tự chịu trách nhiệm tuân theo điều khoản của BandLab khi dùng BandLab, và phải có quyền với mọi bài hát, video hay lời bạn nhập vào.',
      '- Giữ kín mật khẩu và mã PIN. Tài khoản là của riêng từng người.',
      '# Module trả phí',
      '- Module trả phí mua một lần cho tài khoản của bạn. Giá hiện trước khi thanh toán là giá bạn trả.',
      '- Nếu đã chuyển tiền mà module chưa mở, liên hệ hỗ trợ kèm mã thanh toán.',
      '# Không bảo hành',
      '- KamiAIO được cung cấp nguyên trạng. Hãy tự giữ bản sao các file quan trọng. Tính năng có thể thay đổi hoặc ngừng; chúng tôi sẽ cố báo trước trong app.',
    ],
  },
};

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
  const html = renderDoc(docs[lang], app.cfg.brandName, { href: `${c.path}?lang=${other}`, label: other === 'vi' ? 'Tiếng Việt' : 'English' });
  if (!html) return fail(404, 'not_found');
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'cache-control': 'public, max-age=600' } });
}
