// Thanh toán qua SePay: tạo đơn (VietQR), nhận webhook SePay, cấp quyền module.
// Máy chủ quyết định giá (config.txt), không tin số tiền từ client.
import { isValidModuleId } from '../../src/shared/version.ts';
import { createHmac } from 'node:crypto';
import { fail, json, readJson as readBody, safeEqual, type App, type Ctx } from '../http.ts';
import { grantModule, requireAuth } from './session.ts';
import { listPublished } from './catalog.ts';
import { extendPlan, MONTH_DAYS } from './plan.ts';

/** Mã đơn = tiền tố + N chữ số (khớp kiểu "Số nguyên" của SePay). */
function newOrderCode(prefix: string, digits: number): string {
  const b = new Uint8Array(digits);
  crypto.getRandomValues(b);
  const body = Array.from(b, (x) => String(x % 10)).join('');
  return prefix + (body[0] === '0' ? '1' + body.slice(1) : body);
}

/** Xác thực webhook SePay: HMAC-SHA256 (khuyên dùng) hoặc API key. */
export function verifySepay(app: App, headers: Headers, rawBody: string): boolean {
  const secret = app.cfg.sepayWebhookSecret;
  if (secret) {
    const sig = headers.get('x-sepay-signature') ?? '';
    const ts = headers.get('x-sepay-timestamp') ?? '';
    const tsNum = parseInt(ts, 10);
    if (!sig || !Number.isFinite(tsNum)) return false;
    if (Math.abs(app.now() / 1000 - tsNum) > 300) return false; // chống phát lại
    const expected = 'sha256=' + createHmac('sha256', secret).update(`${ts}.${rawBody}`).digest('hex');
    return safeEqual(sig, expected);
  }
  const key = app.cfg.sepayWebhookKey;
  if (!key) return false;
  return safeEqual(headers.get('authorization') ?? '', `Apikey ${key}`);
}

export interface OrderRow {
  code: string;
  user_id: number;
  /** id module, hoặc "plan:<phạm vi>" với đơn gói */
  module_id: string;
  amount: number;
  status: 'pending' | 'paid' | 'expired';
  created_at: number;
  expires_at: number;
  paid_at: number | null;
  kind: 'module' | 'plan';
  plan_id: string | null;
  months: number;
}

/** Tạo đơn (hoặc dùng lại đơn đang chờ cùng món, cùng giá). Giá do máy chủ tính trước khi gọi. */
export function createOrder(
  app: App,
  userId: number,
  o: { moduleId: string; kind: 'module' | 'plan'; planId?: string; months?: number; amount: number },
): { order: OrderRow; created: boolean } | Response {
  if (!app.cfg.sepayAccountNumber) return fail(503, 'pay_disabled', 'pay.err.disabled');
  const now = app.now();
  // dùng lại đơn đang chờ nếu còn hạn (tránh tạo đơn rác)
  const open = app.db.get<OrderRow>(
    `SELECT * FROM orders WHERE user_id=? AND module_id=? AND COALESCE(plan_id,'')=? AND status='pending' AND expires_at>? ORDER BY created_at DESC LIMIT 1`,
    [userId, o.moduleId, o.planId ?? '', now],
  );
  if (open && open.amount === o.amount) return { order: open, created: false };
  const pendingCount = app.db.get<{ n: number }>(`SELECT COUNT(*) n FROM orders WHERE user_id=? AND status='pending' AND expires_at>?`, [userId, now])!.n;
  if (pendingCount >= 5) return fail(429, 'too_many_orders', 'pay.err.tooMany');
  const code = newOrderCode(app.cfg.orderPrefix, app.cfg.orderDigits);
  app.db.run(`INSERT INTO orders(code,user_id,module_id,amount,status,created_at,expires_at,kind,plan_id,months) VALUES(?,?,?,?,'pending',?,?,?,?,?)`, [
    code, userId, o.moduleId, o.amount, now, now + app.cfg.orderExpireMinutes * 60_000, o.kind, o.planId ?? null, o.months ?? 0,
  ]);
  return { order: app.db.get<OrderRow>(`SELECT * FROM orders WHERE code=?`, [code])!, created: true };
}

function qrUrl(app: App, amount: number, code: string): string {
  const c = app.cfg;
  if (!c.sepayBank || !c.sepayAccountNumber) return '';
  const des = (c.sepayDesPrefix ? c.sepayDesPrefix + ' ' : '') + code;
  const q = new URLSearchParams({ acc: c.sepayAccountNumber, bank: c.sepayBank, amount: String(amount), des });
  return `https://qr.sepay.vn/img?${q}`;
}

export function orderView(app: App, o: OrderRow) {
  return {
    code: o.code,
    moduleId: o.module_id,
    kind: o.kind,
    planId: o.plan_id,
    months: o.months,
    amount: o.amount,
    status: o.status === 'pending' && o.expires_at < app.now() ? 'expired' : o.status,
    expiresAt: o.expires_at,
    qrUrl: qrUrl(app, o.amount, o.code),
    bank: app.cfg.sepayBank,
    accountNumber: app.cfg.sepayAccountNumber,
    accountName: app.cfg.sepayAccountName,
    content: (app.cfg.sepayDesPrefix ? app.cfg.sepayDesPrefix + ' ' : '') + o.code,
  };
}

/** Dữ liệu webhook SePay (các trường dùng tới). */
interface SepayWebhook {
  id?: number | string;
  transferType?: string;
  transferAmount?: number;
  content?: string;
  code?: string | null;
  description?: string;
}

export function processSepay(app: App, body: SepayWebhook): { result: string; orderCode?: string } {
  const txId = String(body.id ?? '');
  if (!txId) return { result: 'no_id' };
  const seen = app.db.get<{ result: string }>(`SELECT result FROM payment_tx WHERE tx_id=?`, [txId]);
  if (seen) return { result: 'duplicate' };
  const amount = Math.floor(Number(body.transferAmount ?? 0));
  const text = `${body.code ?? ''} ${body.content ?? ''} ${body.description ?? ''}`.toUpperCase();
  const re = new RegExp(`${app.cfg.orderPrefix}\\d{${app.cfg.orderDigits}}(?!\\d)`);
  const code = (body.code ? String(body.code).toUpperCase().match(re)?.[0] : undefined) ?? text.match(re)?.[0];
  let result = 'ignored';
  app.db.tx(() => {
    if (body.transferType !== 'in') result = 'not_incoming';
    else if (!code) result = 'no_code';
    else {
      const o = app.db.get<OrderRow>(`SELECT * FROM orders WHERE code=?`, [code]);
      if (!o) result = 'unknown_order';
      else if (o.status === 'paid') result = 'already_paid';
      else if (amount < o.amount) result = 'underpaid';
      else {
        // trả tiền sau khi đơn hết hạn vẫn ghi nhận (tiền đã vào)
        app.db.run(`UPDATE orders SET status='paid', paid_at=?, tx_id=? WHERE code=?`, [app.now(), txId, code]);
        // đơn gói: cộng thêm tháng (tính từ hạn cũ nếu còn hạn); đơn module: mua trọn đời
        if (o.kind === 'plan') extendPlan(app, o.user_id, o.module_id.slice(5), o.months * MONTH_DAYS, `order:${code}`);
        else grantModule(app, o.user_id, o.module_id, `order:${code}`);
        result = 'paid';
      }
    }
    app.db.run(`INSERT INTO payment_tx(tx_id,amount,content,order_code,result,created_at) VALUES(?,?,?,?,?,?)`, [
      txId, amount, text.slice(0, 500), code ?? null, result, app.now(),
    ]);
  });
  return { result, orderCode: code };
}

export async function handle(c: Ctx, app: App): Promise<Response | null> {
  if (!c.path.startsWith('/api/pay/') && !c.path.startsWith('/api/admin/')) return null;

  if (c.method === 'POST' && c.path === '/api/pay/sepay-webhook') {
    const raw = await c.req.text();
    if (raw.length > 64 * 1024) return fail(413, 'too_large');
    if (!verifySepay(app, c.req.headers, raw)) return fail(401, 'unauthorized');
    let body: SepayWebhook;
    try {
      body = JSON.parse(raw) as SepayWebhook;
    } catch {
      return fail(400, 'bad_request');
    }
    const r = processSepay(app, body);
    if (r.result !== 'duplicate') console.log(`[pay] sepay tx ${body.id}: ${r.result} ${r.orderCode ?? ''}`);
    // SePay cần đúng {"success": true}, nếu không sẽ gửi lại
    return json({ success: true });
  }

  if (c.method === 'POST' && c.path === '/api/pay/order') {
    const a = requireAuth(c, app, true);
    if (a instanceof Response) return a;
    const b = await readBody<{ moduleId?: unknown }>(c.req);
    if (!b || !isValidModuleId(b.moduleId)) return fail(400, 'bad_request');
    const id = b.moduleId;
    if (!listPublished(app).some((p) => p.manifest.id === id)) return fail(404, 'not_found', 'err.moduleNotFound');
    const price = app.cfg.modulePrice(id);
    if (price <= 0) return fail(400, 'free', 'pay.err.free');
    // đã mua lẻ (trọn đời) thì không bán lại; đang dùng nhờ gói thì vẫn mua đứt được
    if (app.db.get(`SELECT 1 FROM licenses WHERE user_id=? AND module_id=? AND expires_at IS NULL`, [a.user.id, id])) return fail(409, 'owned', 'pay.err.owned');
    const r = createOrder(app, a.user.id, { moduleId: id, kind: 'module', amount: price });
    if (r instanceof Response) return r;
    return json(orderView(app, r.order), r.created ? 201 : 200);
  }

  const om = c.path.match(/^\/api\/pay\/order\/([A-Z0-9]{4,40})$/);
  if (c.method === 'GET' && om) {
    const a = requireAuth(c, app);
    if (a instanceof Response) return a;
    const o = app.db.get<OrderRow>(`SELECT * FROM orders WHERE code=? AND user_id=?`, [om[1]!, a.user.id]);
    if (!o) return fail(404, 'not_found');
    return json(orderView(app, o));
  }

  if (c.method === 'POST' && c.path === '/api/admin/grant') {
    const a = requireAuth(c, app, true);
    if (a instanceof Response) return a;
    if (!app.cfg.adminUsers.includes(a.user.username.toLowerCase())) return fail(403, 'forbidden');
    const b = await readBody<{ username?: unknown; moduleId?: unknown }>(c.req);
    if (!b || typeof b.username !== 'string' || !isValidModuleId(b.moduleId)) return fail(400, 'bad_request');
    const u = app.db.get<{ id: number }>(`SELECT id FROM users WHERE username=? COLLATE NOCASE`, [b.username]);
    if (!u) return fail(404, 'not_found');
    grantModule(app, u.id, b.moduleId, `admin:${a.user.username}`);
    return json({ ok: true });
  }
  return fail(404, 'not_found');
}
