import { hashPassword } from "@/lib/server/password";
import { nowIso, randomId, requireDb, type D1Database } from "@/lib/server/db";
import { appendLedgerEntry } from "@/lib/server/wallet";
import { markNewUserOnboardingPending } from "@/lib/server/onboarding";
import { requireAdmin } from "@/lib/server/admin";
import { assertSameOrigin, errorResponse, json } from "@/lib/server/http";
import {
  DEFAULT_USER_PAGE_SIZE,
  computePagination,
  matchesUserSearch,
  parsePositiveInt,
  parseUserPageSize,
} from "@/lib/admin/pagination";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type UserRow = {
  id: string;
  email: string;
  name: string;
  role: "user" | "admin";
  status: "active" | "locked";
  emailVerifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
  balance: number;
  loginDays: number;
  lastCheckin: string | null;
  paidOrders: number;
  totalPaidVnd: number;
  googleLinked: number;
};

type UserOptionRow = {
  id: string;
  email: string;
  name: string;
  status: "active" | "locked";
};

const USER_ROW_SELECT = `SELECT u.id,u.email,u.name,u.role,u.status,
  u.email_verified_at AS emailVerifiedAt,u.created_at AS createdAt,u.updated_at AS updatedAt,
  COALESCE(w.balance,0) AS balance,
  (SELECT COUNT(DISTINCT dc.day) FROM daily_checkins dc WHERE dc.user_id=u.id) AS loginDays,
  (SELECT MAX(dc.claimed_at) FROM daily_checkins dc WHERE dc.user_id=u.id) AS lastCheckin,
  (SELECT COUNT(*) FROM payment_orders po WHERE po.user_id=u.id AND po.status='paid') AS paidOrders,
  (SELECT COALESCE(SUM(po.amount_minor),0) FROM payment_orders po WHERE po.user_id=u.id AND po.status='paid' AND po.currency='VND') AS totalPaidVnd,
  (SELECT COUNT(*) FROM oauth_accounts oa WHERE oa.user_id=u.id AND oa.provider='google') AS googleLinked
  FROM users u LEFT JOIN wallets w ON w.user_id=u.id`;

const D1_IN_CHUNK_SIZE = 50;

function filterWhereClause(filter: string): string {
  if (filter === "active") return "WHERE u.status='active'";
  if (filter === "locked") return "WHERE u.status='locked'";
  if (filter === "admin") return "WHERE u.role='admin'";
  return "";
}

async function fetchUsersByIds(db: D1Database, ids: string[]): Promise<UserRow[]> {
  if (ids.length === 0) return [];
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += D1_IN_CHUNK_SIZE) {
    chunks.push(ids.slice(i, i + D1_IN_CHUNK_SIZE));
  }
  const results = await Promise.all(
    chunks.map((chunk) => {
      const placeholders = chunk.map(() => "?").join(",");
      return db
        .prepare(`${USER_ROW_SELECT} WHERE u.id IN (${placeholders})`)
        .bind(...chunk)
        .all<UserRow>();
    }),
  );
  const byId = new Map<string, UserRow>();
  for (const res of results) {
    for (const row of res.results ?? []) {
      byId.set(row.id, row);
    }
  }
  return ids.map((id) => byId.get(id)).filter((row): row is UserRow => Boolean(row));
}

export async function GET(request: Request) {
  try {
    const { env } = await requireAdmin();
    const db = requireDb(env);
    const url = new URL(request.url);
    const mode = url.searchParams.get("mode");

    if (mode === "options") {
      const rows = await db
        .prepare("SELECT id,email,name,status FROM users ORDER BY created_at DESC, id DESC LIMIT 1000")
        .all<UserOptionRow>();
      return json({ users: rows.results ?? [] });
    }

    const hasPaginationParams =
      url.searchParams.has("page")
      || url.searchParams.has("pageSize")
      || url.searchParams.has("q")
      || url.searchParams.has("filter");

    if (!hasPaginationParams) {
      const rows = await db
        .prepare(`${USER_ROW_SELECT} ORDER BY u.created_at DESC, u.id DESC LIMIT 500`)
        .all<UserRow>();
      return json({ users: rows.results ?? [] });
    }

    const requestedPage = parsePositiveInt(url.searchParams.get("page"), 1, 1, 100_000);
    const pageSize = parseUserPageSize(url.searchParams.get("pageSize"), DEFAULT_USER_PAGE_SIZE);
    const filter = url.searchParams.get("filter") ?? "all";
    const query = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
    const whereSql = filterWhereClause(filter);

    const summaryPromises = Promise.all([
      db
        .prepare(
          `SELECT COUNT(*) AS totalUsers,
            COALESCE(SUM(CASE WHEN status='active' THEN 1 ELSE 0 END), 0) AS activeCount,
            COALESCE(SUM(CASE WHEN role='admin' THEN 1 ELSE 0 END), 0) AS adminCount
          FROM users`,
        )
        .first<{ totalUsers: number; activeCount: number; adminCount: number }>(),
      db.prepare("SELECT COALESCE(SUM(balance), 0) AS totalCoins FROM wallets").first<{ totalCoins: number }>(),
      db
        .prepare("SELECT COALESCE(SUM(amount_minor), 0) AS totalVnd FROM payment_orders WHERE status='paid' AND currency='VND'")
        .first<{ totalVnd: number }>(),
    ]);

    let users: UserRow[] = [];
    let pagination = computePagination(0, requestedPage, pageSize);

    if (!query) {
      const [[userAgg, walletAgg, paidAgg], countRow] = await Promise.all([
        summaryPromises,
        db.prepare(`SELECT COUNT(*) AS total FROM users u ${whereSql}`).first<{ total: number }>(),
      ]);

      pagination = computePagination(Number(countRow?.total ?? 0), requestedPage, pageSize);
      if (pagination.total > 0) {
        const pageRows = await db
          .prepare(`${USER_ROW_SELECT} ${whereSql} ORDER BY u.created_at DESC, u.id DESC LIMIT ? OFFSET ?`)
          .bind(pagination.pageSize, pagination.offset)
          .all<UserRow>();
        users = pageRows.results ?? [];
      }

      return json({
        users,
        pagination: {
          page: pagination.page,
          pageSize: pagination.pageSize,
          total: pagination.total,
          totalPages: pagination.totalPages,
        },
        summary: {
          totalUsers: Number(userAgg?.totalUsers ?? 0),
          activeCount: Number(userAgg?.activeCount ?? 0),
          adminCount: Number(userAgg?.adminCount ?? 0),
          totalCoins: Number(walletAgg?.totalCoins ?? 0),
          totalVnd: Number(paidAgg?.totalVnd ?? 0),
        },
      });
    }

    const [[userAgg, walletAgg, paidAgg], candidates] = await Promise.all([
      summaryPromises,
      db
        .prepare(`SELECT u.id,u.name,u.email FROM users u ${whereSql} ORDER BY u.created_at DESC, u.id DESC LIMIT 10000`)
        .all<{ id: string; name: string; email: string }>(),
    ]);

    const matchedIds = (candidates.results ?? [])
      .filter((candidate) => matchesUserSearch(candidate, query))
      .map((candidate) => candidate.id);

    pagination = computePagination(matchedIds.length, requestedPage, pageSize);
    const pageIds = matchedIds.slice(pagination.offset, pagination.offset + pagination.pageSize);
    users = await fetchUsersByIds(db, pageIds);

    return json({
      users,
      pagination: {
        page: pagination.page,
        pageSize: pagination.pageSize,
        total: pagination.total,
        totalPages: pagination.totalPages,
      },
      summary: {
        totalUsers: Number(userAgg?.totalUsers ?? 0),
        activeCount: Number(userAgg?.activeCount ?? 0),
        adminCount: Number(userAgg?.adminCount ?? 0),
        totalCoins: Number(walletAgg?.totalCoins ?? 0),
        totalVnd: Number(paidAgg?.totalVnd ?? 0),
      },
    });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request) {
  try {
    await assertSameOrigin();
    const { env, user: actor } = await requireAdmin();
    const body = await request.json().catch(() => ({})) as {
      action?: string; userId?: string; amount?: number; reason?: string;
      name?: string; email?: string; password?: string; status?: string; role?: string; idempotencyKey?: string;
    };
    const db = requireDb(env), action = body.action ?? "";
    if (action === "status") {
      if (!body.userId || !["active", "locked"].includes(String(body.status))) throw new Error("INVALID_INPUT");
      if (body.userId === actor.id && body.status === "locked") throw new Error("CANNOT_LOCK_SELF");
      await db.prepare("UPDATE users SET status=?,updated_at=? WHERE id=?").bind(body.status, nowIso(), body.userId).run();
      await db.prepare("INSERT INTO audit_events (id,actor_user_id,action,target_type,target_id,metadata_json,created_at) VALUES (?,?,?,?,?,?,?)").bind(randomId("audit"), actor.id, "admin_user_status", "user", body.userId, JSON.stringify({ status: body.status }), nowIso()).run();
      return json({ ok: true });
    }
    if (action === "role") {
      if (!body.userId || !["user", "admin"].includes(String(body.role))) throw new Error("INVALID_INPUT");
      if (body.userId === actor.id && body.role !== "admin") throw new Error("CANNOT_DEMOTE_SELF");
      await db.prepare("UPDATE users SET role=?,updated_at=? WHERE id=?").bind(body.role, nowIso(), body.userId).run();
      await db.prepare("INSERT INTO audit_events (id,actor_user_id,action,target_type,target_id,metadata_json,created_at) VALUES (?,?,?,?,?,?,?)").bind(randomId("audit"), actor.id, "admin_user_role", "user", body.userId, JSON.stringify({ role: body.role }), nowIso()).run();
      return json({ ok: true });
    }
    if (action === "coin_adjustment") {
      const amount = Number(body.amount), reason = body.reason?.trim() ?? "";
      const key = body.idempotencyKey?.trim() ?? "";
      if (!body.userId || !Number.isSafeInteger(amount) || amount === 0 || Math.abs(amount) > 1_000_000 || reason.length < 3 || reason.length > 300 || !/^admincoin_[A-Za-z0-9_-]{16,120}$/.test(key)) throw new Error("INVALID_INPUT");
      const entry = await appendLedgerEntry(env, { userId: body.userId, amount, kind: "admin_adjustment", reference: reason.slice(0, 240), idempotencyKey: key, metadata: { actorId: actor.id, reason } });
      await db.prepare("INSERT INTO audit_events (id,actor_user_id,action,target_type,target_id,metadata_json,created_at) VALUES (?,?,?,?,?,?,?)").bind(randomId("audit"), actor.id, "admin_coin_adjustment", "user", body.userId, JSON.stringify({ amount, reason, ledgerId: entry.id }), nowIso()).run();
      return json({ ok: true, entry });
    }
    if (action === "create") {
      const email = body.email?.trim().toLowerCase() ?? "", name = body.name?.trim() ?? "", password = body.password ?? "";
      const role = body.role === "user" ? "user" : "admin";
      if (!/^\S+@\S+\.\S+$/.test(email) || !name || name.length > 120 || password.length < 12 || password.length > 128) throw new Error("INVALID_INPUT");
      const id = randomId("usr"), now = nowIso();
      await db.batch([
        db.prepare("INSERT INTO users (id,email,name,password_hash,role,status,email_verified_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)").bind(id, email, name, await hashPassword(password), role, "active", now, now, now),
        db.prepare("INSERT INTO wallets (user_id,balance,updated_at) VALUES (?,0,?) ON CONFLICT(user_id) DO NOTHING").bind(id, now),
        db.prepare("INSERT INTO audit_events (id,actor_user_id,action,target_type,target_id,metadata_json,created_at) VALUES (?,?,?,?,?,?,?)").bind(randomId("audit"), actor.id, "admin_user_create", "user", id, JSON.stringify({ email, role }), now),
      ]);
      if (role === "user") {
        await markNewUserOnboardingPending(env, id);
      }
      return json({ ok: true, id }, { status: 201 });
    }
    throw new Error("INVALID_INPUT");
  } catch (error) { return errorResponse(error); }
}
