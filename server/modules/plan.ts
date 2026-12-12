// 0.8.0 "Membership": gói thuê bao (dùng thử, gia hạn), quyền dùng module, đơn mua gói.
// Gói lưu thành license "plan:<phạm vi>" có expires_at; module mua lẻ là license không hạn (trọn đời).
// Giá / thời hạn do máy chủ quyết (config.txt), không tin client.
import type { ModuleManifest, MyPlanInfo, PlanGrant, PlansInfo } from '../../src/shared/contracts.ts';
import type { UserRow } from '../db.ts';
import { fail, json, readJson, type App, type Ctx } from '../http.ts';
import { listPublished, localText } from './catalog.ts';
import { createOrder, orderView } from './pay.ts';
import { requireAuth } from './session.ts';

export const DAY = 86400_000;
/** 1 tháng của gói = 30 ngày (ghi trong điều khoản) */
export const MONTH_DAYS = 30;
const TIERS = ['pro', 'ultra'] as const;

/** Quyền của một người dùng: license thường (null = trọn đời) và gói (phạm vi → hết hạn lúc). */
export interface Access {
  licenses: Map<string, number | null>;
  plans: Map<string, number>;
}

/**
 * Người dùng có được dùng module không. Thuần, để unit test.
 * - module miễn phí (giá 0, không thuộc gói) → có
 * - có license còn hạn (mua lẻ = trọn đời) → có
 * - manifest.plan khớp gói còn hạn → có
 * - có tier Pro / Ultra còn hạn → có, trừ KamiApp (bán riêng)
 */
export function canUse(acc: Access, manifest: Pick<ModuleManifest, 'id' | 'plan' | 'kind'>, price: number, now: number): boolean {
  if (!manifest.plan && price === 0 && manifest.kind !== 'kamiapp') return true;
  const lic = acc.licenses.get(manifest.id);
  if (lic !== undefined && (lic === null || lic > now)) return true;
  if (manifest.plan && (acc.plans.get(manifest.plan) ?? 0) > now) return true;
  if (manifest.kind !== 'kamiapp' && TIERS.some((t) => (acc.plans.get(t) ?? 0) > now)) return true;
  return false;
}

export function loadAccess(app: App, userId: number): Access {
  const acc: Access = { licenses: new Map(), plans: new Map() };
  for (const r of app.db.all<{ module_id: string; expires_at: number | null }>(`SELECT module_id, expires_at FROM licenses WHERE user_id=?`, [userId])) {
    if (r.module_id.startsWith('plan:')) acc.plans.set(r.module_id.slice(5), r.expires_at ?? 0);
    else acc.licenses.set(r.module_id, r.expires_at);
  }
  return acc;
}

/** Module người dùng dùng được lúc này (trả trong `owned` cho agent / app như trước 0.8.0). */
export function usableModules(app: App, userId: number): string[] {
  const now = app.now();
  const acc = loadAccess(app, userId);
  const out = new Set<string>();
  for (const [id, exp] of acc.licenses) if (exp === null || exp > now) out.add(id);
  for (const p of listPublished(app)) if (canUse(acc, p.manifest, app.cfg.modulePrice(p.manifest.id), now)) out.add(p.manifest.id);
  return [...out].sort();
}

/** Module do gói `scope` mở (theo manifest đã đăng). */
export function planModules(app: App, scope = app.cfg.planScope): string[] {
  return listPublished(app).filter((p) => p.manifest.plan === scope).map((p) => p.manifest.id).sort();
}

export function myPlans(app: App, userId: number): PlanGrant[] {
  return app.db
    .all<{ module_id: string; expires_at: number | null; source: string }>(
      `SELECT module_id, expires_at, source FROM licenses WHERE user_id=? AND module_id LIKE 'plan:%' ORDER BY module_id`,
      [userId],
    )
    .map((r) => ({ id: r.module_id.slice(5), expiresAt: r.expires_at ?? 0, source: r.source }));
}

/** Cộng thêm `days` ngày cho gói: tính từ hạn cũ nếu còn hạn, không thì từ bây giờ. days < 0 = trừ (admin). */
export function extendPlan(app: App, userId: number, scope: string, days: number, source: string): number {
  const now = app.now();
  const row = app.db.get<{ expires_at: number | null }>(`SELECT expires_at FROM licenses WHERE user_id=? AND module_id=?`, [userId, `plan:${scope}`]);
  const cur = row?.expires_at ?? 0;
  const base = days >= 0 ? Math.max(now, cur) : cur || now;
  const exp = base + Math.round(days * DAY);
  app.db.run(
    `INSERT INTO licenses(user_id,module_id,source,created_at,expires_at) VALUES(?,?,?,?,?)
     ON CONFLICT(user_id,module_id) DO UPDATE SET expires_at=excluded.expires_at, source=excluded.source`,
    [userId, `plan:${scope}`, source, now, exp],
  );
  return exp;
}

export function plansInfo(app: App): PlansInfo {
  const opts = app.cfg.planOptions;
  const base = opts.length ? opts[0]!.price / opts[0]!.months : 0;
  return {
    scope: app.cfg.planScope,
    trialDays: app.cfg.trialDays,
    options: opts.map((o) => {
      const perMonth = Math.round(o.price / o.months);
      return { id: o.id, months: o.months, price: o.price, perMonth, saving: base > 0 ? Math.max(0, Math.round((1 - perMonth / base) * 100)) : 0 };
    }),
    tiers: app.cfg.tiers.map((t) => ({ id: t.id, available: t.enabled && t.price > 0, price: t.price })),
    kamiapp: { available: false },
  };
}

export function smtpOn(app: App): boolean {
  return !!app.cfg.smtp.host;
}

/** Mã máy do agent gửi (sha256 hex của MachineGuid + muối của app). */
export function deviceIdOf(c: Ctx): string | null {
  const v = (c.req.headers.get('x-device-id') ?? '').toLowerCase();
  return /^[a-f0-9]{64}$/.test(v) ? v : null;
}

export interface TrialState {
  eligible: boolean;
  needEmail: boolean;
  used: boolean;
}

/** Dùng thử: mỗi tài khoản và mỗi máy một lần, chỉ tài khoản chưa từng có gói, nhận từ app (có mã máy). */
export function trialState(app: App, user: UserRow, deviceId: string | null): TrialState {
  const used =
    !!app.db.get(`SELECT 1 FROM trial_claims WHERE user_id=?`, [user.id]) ||
    !!app.db.get(`SELECT 1 FROM licenses WHERE user_id=? AND module_id=?`, [user.id, `plan:${app.cfg.planScope}`]);
  const deviceUsed = deviceId ? !!app.db.get(`SELECT 1 FROM trial_claims WHERE device_id=?`, [deviceId]) : true;
  const needEmail = smtpOn(app) && !user.email_verified;
  return { eligible: app.cfg.trialDays > 0 && !used && !deviceUsed && !needEmail, needEmail: needEmail && !used, used: used || deviceUsed };
}

export function claimTrial(app: App, user: UserRow, deviceId: string | null, ip: string): { ok: true; expiresAt: number } | { ok: false; error: string } {
  const st = trialState(app, user, deviceId);
  if (!st.eligible) return { ok: false, error: st.needEmail ? 'need_email' : 'trial_used' };
  let exp = 0;
  app.db.tx(() => {
    app.db.run(`INSERT INTO trial_claims(device_id,user_id,ip,at) VALUES(?,?,?,?)`, [deviceId, user.id, ip, app.now()]);
    exp = extendPlan(app, user.id, app.cfg.planScope, app.cfg.trialDays, 'trial');
  });
  return { ok: true, expiresAt: exp };
}

/** 3 = còn ≤ 3 ngày, 1 = còn ≤ 1 ngày, 0 = không cần báo (hoặc đã hết hạn / không có gói). */
export function warnLevel(expiresAt: number, now: number): 0 | 1 | 3 {
  const left = expiresAt - now;
  if (left <= 0) return 0;
  if (left <= DAY) return 1;
  if (left <= 3 * DAY) return 3;
  return 0;
}

export function myPlanInfo(app: App, user: UserRow, deviceId: string | null, lang = 'en'): MyPlanInfo {
  const mine = myPlans(app, user.id);
  const main = mine.find((p) => p.id === app.cfg.planScope);
  return {
    ...plansInfo(app),
    mine,
    trial: trialState(app, user, deviceId),
    emailVerified: !smtpOn(app) || !!user.email_verified,
    planModules: planModules(app),
    planModuleNames: Object.fromEntries(listPublished(app).filter((p) => p.manifest.plan === app.cfg.planScope).map((p) => [p.manifest.id, localText(p, lang).name])),
    warn: main ? warnLevel(main.expiresAt, app.now()) : 0,
    now: app.now(),
  };
}

export async function handle(c: Ctx, app: App): Promise<Response | null> {
  if (c.path === '/api/plans' && c.method === 'GET') return json(plansInfo(app));
  if (!c.path.startsWith('/api/plan/')) return null;
  const route = `${c.method} ${c.path}`;
  switch (route) {
    case 'GET /api/plan/me': {
      const a = requireAuth(c, app);
      if (a instanceof Response) return a;
      return json(myPlanInfo(app, a.user, deviceIdOf(c), (c.url.searchParams.get('lang') ?? 'en').slice(0, 5)));
    }
    case 'POST /api/plan/trial': {
      const a = requireAuth(c, app);
      if (a instanceof Response) return a;
      const r = claimTrial(app, a.user, deviceIdOf(c), c.ip);
      if (!r.ok) return fail(r.error === 'need_email' ? 403 : 409, r.error, r.error === 'need_email' ? 'plan.err.needEmail' : 'plan.err.trialUsed');
      console.log(`[plan] trial for user #${a.user.id}`);
      return json({ ok: true, expiresAt: r.expiresAt, plan: myPlanInfo(app, a.user, deviceIdOf(c)) });
    }
    case 'POST /api/plan/order': {
      const a = requireAuth(c, app, true);
      if (a instanceof Response) return a;
      const b = await readJson<{ planId?: unknown; tier?: unknown }>(c.req);
      if (!b || typeof b.planId !== 'string') return fail(400, 'bad_request');
      const opt = app.cfg.planOptions.find((o) => o.id === b.planId);
      if (!opt) return fail(404, 'not_found', 'plan.err.unknown');
      let scope = app.cfg.planScope;
      let amount = opt.price;
      if (b.tier !== undefined && b.tier !== null && b.tier !== '') {
        const t = app.cfg.tiers.find((x) => x.id === b.tier);
        // tier chưa mở bán: từ chối dù client gửi gì
        if (!t || !t.enabled || t.price <= 0) return fail(403, 'tier_unavailable', 'plan.err.comingSoon');
        scope = t.id;
        amount = t.price * opt.months;
      }
      if (amount <= 0) return fail(400, 'free', 'pay.err.free');
      const r = createOrder(app, a.user.id, { moduleId: `plan:${scope}`, kind: 'plan', planId: opt.id, months: opt.months, amount });
      if (r instanceof Response) return r;
      return json(orderView(app, r.order), r.created ? 201 : 200);
    }
  }
  return null;
}
