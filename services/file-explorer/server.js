import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";
import pg from "pg";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { isUuid, verifyGoTrueToken } from "../local-mcp/oauth.js";

const MAX_FILE = 25 * 1024 * 1024;
const fields =
  "id,parent_id,name,mime_type,size,favorite,tags,created_at,updated_at,trashed_at,trash_root_id";
class Failure extends Error {
  constructor(status) {
    super("Request failed");
    this.status = status;
  }
}
const fail = (status = 400) => {
  throw new Failure(status);
};
const uuid = (value) => {
  if (!isUuid(value)) fail();
  return value.toLowerCase();
};
const nameOf = (value) => {
  if (typeof value !== "string") fail();
  const name = value.trim();
  if (
    !name ||
    name === "." ||
    name === ".." ||
    [...name].length > 255 ||
    /[\p{Cc}\\/]/u.test(name)
  )
    fail();
  return name;
};
const tagsOf = (tags) => {
  if (!Array.isArray(tags) || tags.length > 20) fail();
  return [
    ...new Set(
      tags.map((tag) => {
        const name = nameOf(tag);
        if ([...name].length > 40) fail();
        return name;
      })
    ),
  ];
};
const optionalId = (id) => (id == null ? null : uuid(id));
const itemDto = (row) => ({ ...row, size: Number(row.size) });
const keyOf = (p, id) => `${p.workspace}/hambaft-explorer-${p.uid}/${id}`;

async function body(req, limit) {
  if (Number(req.headers["content-length"] ?? 0) > limit) fail(413);
  let length = 0;
  const chunks = [];
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limit) fail(413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}
async function json(req) {
  try {
    const value = JSON.parse((await body(req, 32 * 1024)).toString());
    if (!value || Array.isArray(value) || typeof value !== "object") fail();
    return value;
  } catch (error) {
    if (error instanceof Failure) throw error;
    fail();
  }
}
function reply(res, status, data) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
  });
  res.end(
    JSON.stringify(
      status < 400
        ? { code: 0, message: "Ok", ...(data === undefined ? {} : { data }) }
        : { code: status, message: "File operation failed" }
    )
  );
}

export function makeAuthorizer({ pool, secret, cloudUrl, fetchImpl = fetch }) {
  return async (header, workspace, write) => {
    if (typeof header !== "string" || !header.startsWith("Bearer ")) fail(401);
    let claims;
    try {
      claims = verifyGoTrueToken(header.slice(7), secret);
    } catch {
      fail(401);
    }
    const session = await pool.query(
      "SELECT email FROM hambaft_agents.valid_session($1::uuid,$2::uuid)",
      [claims.session_id, claims.sub]
    );
    if (!session.rowCount) fail(401);
    let response;
    try {
      response = await fetchImpl(
        new URL("/api/workspace?include_role=true", cloudUrl),
        {
          headers: { authorization: header, accept: "application/json" },
          redirect: "error",
          signal: AbortSignal.timeout(15000),
        }
      );
    } catch {
      fail(503);
    }
    if (response.status === 401) fail(401);
    if (!response.ok) fail(response.status === 403 ? 403 : 503);
    let result;
    try {
      result = await response.json();
    } catch {
      fail(503);
    }
    if (![0, "Ok", "OK"].includes(result.code) || !Array.isArray(result.data))
      fail(503);
    const member = result.data.find(
      (w) => String(w.workspace_id ?? w.id).toLowerCase() === workspace
    );
    const role = String(member?.role ?? "").toLowerCase();
    if (!member || !["1", "2", "3", "owner", "member", "guest"].includes(role))
      fail(403);
    if (write && !["1", "2", "owner", "member"].includes(role)) fail(403);
    const owner = await pool.query(
      "SELECT hambaft_file_explorer_private.owner_uid($1::uuid) AS uid",
      [claims.sub]
    );
    if (owner.rows[0]?.uid == null) fail(403);
    return { workspace, uid: String(owner.rows[0].uid) };
  };
}

async function scope(client, p) {
  await client.query(
    "SELECT set_config('hambaft.explorer_uid',$1,true),set_config('hambaft.explorer_workspace',$2,true)",
    [p.uid, p.workspace]
  );
}
async function transaction(pool, p, lock, fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout='15s'");
    await client.query("SET LOCAL lock_timeout='10s'");
    await scope(client, p);
    if (lock)
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
        [`hambaft-file-explorer:${p.workspace}:${p.uid}`]
      );
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
async function find(client, p, id) {
  const result = await client.query(
    `SELECT ${fields} FROM public.hambaft_file_explorer_item WHERE workspace_id=$1 AND owner_uid=$2 AND id=$3`,
    [p.workspace, p.uid, id]
  );
  if (!result.rowCount) fail(404);
  return itemDto(result.rows[0]);
}
async function parentCheck(client, p, id) {
  if (!id) return;
  const parent = await find(client, p, id);
  if (parent.mime_type !== null || parent.trashed_at) fail();
}
async function enqueue(client, p, id, delay) {
  await client.query(
    `INSERT INTO hambaft_file_explorer_private.pending_objects(workspace_id,owner_uid,item_id,available_at)
    VALUES($1,$2,$3,now()+$4::interval) ON CONFLICT(workspace_id,owner_uid,item_id) DO NOTHING`,
    [p.workspace, p.uid, id, delay]
  );
}

export function createExplorerServer({ pool, storage, authorize }) {
  let activeUploads = 0;
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/health" && req.method === "GET")
        return reply(res, 200, { ok: true });
      const match = url.pathname.match(
        /^\/api\/hambaft-file-explorer\/([^/]+)\/(items|folders|files)(?:\/([^/]+)(?:\/(trash|restore|content))?)?$/
      );
      if (!match) fail(404);
      const [, workspaceRaw, route, idRaw, action] = match;
      const workspace = uuid(workspaceRaw),
        id = idRaw ? uuid(idRaw) : null;
      const read =
        req.method === "GET" &&
        route === "items" &&
        (!id || action === "content");
      const p = await authorize(req.headers.authorization, workspace, !read);
      if (route === "items" && !id && req.method === "GET") {
        const after = optionalId(url.searchParams.get("after"));
        const rows = await transaction(
          pool,
          p,
          false,
          async (db) =>
            (
              await db.query(
                `SELECT ${fields} FROM public.hambaft_file_explorer_item WHERE workspace_id=$1 AND owner_uid=$2 AND ($3::uuid IS NULL OR id>$3) ORDER BY id LIMIT 501`,
                [workspace, p.uid, after]
              )
            ).rows
        );
        const next = rows.length > 500 ? rows[499].id : null;
        return reply(res, 200, {
          items: rows.slice(0, 500).map(itemDto),
          next,
        });
      }
      if (route === "folders" && !id && req.method === "POST") {
        const input = await json(req),
          name = nameOf(input.name),
          parent = optionalId(input.parent_id),
          newId = randomUUID();
        const result = await transaction(pool, p, true, async (db) => {
          await parentCheck(db, p, parent);
          await db.query(
            "INSERT INTO public.hambaft_file_explorer_item(id,workspace_id,owner_uid,parent_id,name) VALUES($1,$2,$3,$4,$5)",
            [newId, workspace, p.uid, parent, name]
          );
          return find(db, p, newId);
        });
        return reply(res, 200, result);
      }
      if (route === "files" && !id && req.method === "POST") {
        if (activeUploads >= 4) fail(429);
        activeUploads++;
        try {
          const name = nameOf(url.searchParams.get("name")),
            parent = optionalId(url.searchParams.get("parent_id"));
          const mime = String(
            req.headers["content-type"] || "application/octet-stream"
          )
            .split(";", 1)[0]
            .trim()
            .toLowerCase();
          if (
            mime.length > 255 ||
            !/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(mime)
          )
            fail();
          const bytes = await body(req, MAX_FILE),
            newId = randomUUID();
          // A durable cleanup record covers interrupted uploads and ambiguous commits.
          await enqueue(pool, p, newId, "1 hour");
          const result = await transaction(pool, p, true, async (db) => {
            await parentCheck(db, p, parent);
            await db.query(
              "INSERT INTO public.hambaft_file_explorer_item(id,workspace_id,owner_uid,parent_id,name,mime_type,size) VALUES($1,$2,$3,$4,$5,$6,$7)",
              [newId, workspace, p.uid, parent, name, mime, bytes.length]
            );
            await storage.put(keyOf(p, newId), bytes, mime);
            await db.query(
              "DELETE FROM hambaft_file_explorer_private.pending_objects WHERE workspace_id=$1 AND owner_uid=$2 AND item_id=$3",
              [workspace, p.uid, newId]
            );
            return find(db, p, newId);
          });
          return reply(res, 200, result);
        } finally {
          activeUploads--;
        }
      }
      if (route !== "items" || !id) fail(404);
      if (action === "content" && req.method === "GET") {
        const item = await transaction(pool, p, false, (db) => find(db, p, id));
        if (!item.mime_type || item.trashed_at) fail(404);
        const stream = await storage.get(keyOf(p, id));
        res.writeHead(200, {
          "content-type": "application/octet-stream",
          "content-disposition": "attachment",
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
        });
        await pipeline(stream, res);
        return;
      }
      if (!action && req.method === "PATCH") {
        const input = await json(req);
        if (
          Object.keys(input).some(
            (k) =>
              ![
                "name",
                "parent_id",
                "move_to_root",
                "favorite",
                "tags",
              ].includes(k)
          )
        )
          fail();
        const name = input.name == null ? null : nameOf(input.name),
          parent = optionalId(input.parent_id);
        const tags = input.tags == null ? null : tagsOf(input.tags);
        if (
          (input.move_to_root != null &&
            typeof input.move_to_root !== "boolean") ||
          (input.favorite != null && typeof input.favorite !== "boolean") ||
          (input.move_to_root && parent)
        )
          fail();
        const result = await transaction(pool, p, true, async (db) => {
          if ((await find(db, p, id)).trashed_at) fail();
          await parentCheck(db, p, parent);
          if (parent) {
            const cycle = await db.query(
              `WITH RECURSIVE ancestors AS (
              SELECT id,parent_id FROM public.hambaft_file_explorer_item WHERE id=$1 AND workspace_id=$2 AND owner_uid=$3
              UNION ALL SELECT i.id,i.parent_id FROM public.hambaft_file_explorer_item i JOIN ancestors a ON i.id=a.parent_id
                WHERE i.workspace_id=$2 AND i.owner_uid=$3) SELECT 1 FROM ancestors WHERE id=$4 LIMIT 1`,
              [parent, workspace, p.uid, id]
            );
            if (cycle.rowCount) fail();
          }
          await db.query(
            `UPDATE public.hambaft_file_explorer_item SET name=COALESCE($4,name),
            parent_id=CASE WHEN $5 THEN NULL ELSE COALESCE($6,parent_id) END,favorite=COALESCE($7,favorite),
            tags=COALESCE($8,tags),updated_at=now() WHERE workspace_id=$1 AND owner_uid=$2 AND id=$3`,
            [
              workspace,
              p.uid,
              id,
              name,
              input.move_to_root ?? false,
              parent,
              input.favorite ?? null,
              tags,
            ]
          );
          return find(db, p, id);
        });
        return reply(res, 200, result);
      }
      if (action === "trash" && req.method === "POST") {
        await transaction(pool, p, true, async (db) => {
          if ((await find(db, p, id)).trashed_at) fail();
          await db.query(
            `WITH RECURSIVE subtree AS (
            SELECT id FROM public.hambaft_file_explorer_item WHERE id=$3 AND workspace_id=$1 AND owner_uid=$2
            UNION ALL SELECT i.id FROM public.hambaft_file_explorer_item i JOIN subtree s ON i.parent_id=s.id
              WHERE i.workspace_id=$1 AND i.owner_uid=$2 AND i.trashed_at IS NULL)
            UPDATE public.hambaft_file_explorer_item SET trashed_at=now(),trash_root_id=$3,updated_at=now() WHERE id IN (SELECT id FROM subtree)`,
            [workspace, p.uid, id]
          );
        });
        return reply(res, 200);
      }
      if (action === "restore" && req.method === "POST") {
        await transaction(pool, p, true, async (db) => {
          const item = await find(db, p, id);
          if (item.trash_root_id !== id) fail();
          if (
            item.parent_id &&
            (await find(db, p, item.parent_id)).trashed_at
          ) {
            await db.query(
              "UPDATE public.hambaft_file_explorer_item SET parent_id=NULL WHERE workspace_id=$1 AND owner_uid=$2 AND id=$3",
              [workspace, p.uid, id]
            );
          }
          await db.query(
            `UPDATE public.hambaft_file_explorer_item SET trashed_at=NULL,trash_root_id=NULL,updated_at=now()
            WHERE workspace_id=$1 AND owner_uid=$2 AND trash_root_id=$3`,
            [workspace, p.uid, id]
          );
        });
        return reply(res, 200);
      }
      if (!action && req.method === "DELETE") {
        await transaction(pool, p, true, async (db) => {
          if ((await find(db, p, id)).trash_root_id !== id) fail();
          const descendants = (
            await db.query(
              `WITH RECURSIVE subtree AS (
            SELECT id,mime_type FROM public.hambaft_file_explorer_item WHERE id=$3 AND workspace_id=$1 AND owner_uid=$2 AND trash_root_id=$3
            UNION ALL SELECT i.id,i.mime_type FROM public.hambaft_file_explorer_item i JOIN subtree s ON i.parent_id=s.id
              WHERE i.workspace_id=$1 AND i.owner_uid=$2 AND i.trash_root_id=$3) SELECT * FROM subtree`,
              [workspace, p.uid, id]
            )
          ).rows;
          const files = descendants.filter((entry) => entry.mime_type !== null).map((entry) => entry.id);
          if (files.length)
            await db.query(
              `INSERT INTO hambaft_file_explorer_private.pending_objects(workspace_id,owner_uid,item_id,available_at)
              SELECT $1::uuid,$2::bigint,id,now() FROM unnest($3::uuid[]) AS items(id)
              ON CONFLICT(workspace_id,owner_uid,item_id) DO NOTHING`,
              [workspace, p.uid, files]
            );
          await db.query(
            "DELETE FROM public.hambaft_file_explorer_item WHERE workspace_id=$1 AND owner_uid=$2 AND id=ANY($3::uuid[])",
            [workspace, p.uid, descendants.map((e) => e.id)]
          );
        });
        return reply(res, 200);
      }
      fail(404);
    } catch (error) {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      const status = error instanceof Failure ? error.status : 503;
      if (status >= 500) console.error("File explorer request failed");
      reply(res, status);
    }
  });
  server.requestTimeout = 120000;
  server.headersTimeout = 15000;
  return server;
}

export async function collectPending(pool, storage) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const rows = (
      await db.query(`SELECT * FROM hambaft_file_explorer_private.pending_objects WHERE available_at<=now()
      ORDER BY available_at FOR UPDATE SKIP LOCKED LIMIT 20`)
    ).rows;
    const groups = new Map();
    for (const row of rows) {
      const key = row.workspace_id + ":" + row.owner_uid;
      if (!groups.has(key))
        groups.set(key, {
          p: { workspace: row.workspace_id, uid: String(row.owner_uid) },
          ids: [],
        });
      groups.get(key).ids.push(row.item_id);
    }
    for (const { p, ids } of groups.values()) {
      await scope(db, p);
      const exists = await db.query(
        "SELECT id FROM public.hambaft_file_explorer_item WHERE workspace_id=$1 AND owner_uid=$2 AND id=ANY($3::uuid[])",
        [p.workspace, p.uid, ids]
      );
      const present = new Set(exists.rows.map((row) => row.id));
      for (const id of ids)
        if (!present.has(id)) await storage.remove(keyOf(p, id));
      await db.query(
        "DELETE FROM hambaft_file_explorer_private.pending_objects WHERE workspace_id=$1 AND owner_uid=$2 AND item_id=ANY($3::uuid[])",
        [p.workspace, p.uid, ids]
      );
    }
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    db.release();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const {
    DATABASE_URL,
    GOTRUE_JWT_SECRET,
    CLOUD_URL,
    S3_ENDPOINT,
    S3_BUCKET,
    AWS_ACCESS_KEY_ID,
    AWS_SECRET_ACCESS_KEY,
  } = process.env;
  if (
    ![
      DATABASE_URL,
      GOTRUE_JWT_SECRET,
      CLOUD_URL,
      S3_ENDPOINT,
      S3_BUCKET,
      AWS_ACCESS_KEY_ID,
      AWS_SECRET_ACCESS_KEY,
    ].every(Boolean)
  )
    throw new Error("Missing configuration");
  const pool = new pg.Pool({
    connectionString: DATABASE_URL,
    max: 8,
    connectionTimeoutMillis: 10000,
  });
  const s3 = new S3Client({
    endpoint: S3_ENDPOINT,
    region: "us-east-1",
    forcePathStyle: true,
    credentials: {
      accessKeyId: AWS_ACCESS_KEY_ID,
      secretAccessKey: AWS_SECRET_ACCESS_KEY,
    },
  });
  const storage = {
    put: (Key, Body, ContentType) =>
      s3.send(
        new PutObjectCommand({ Bucket: S3_BUCKET, Key, Body, ContentType }),
        { abortSignal: AbortSignal.timeout(60000) }
      ),
    get: async (Key) =>
      (
        await s3.send(new GetObjectCommand({ Bucket: S3_BUCKET, Key }), {
          abortSignal: AbortSignal.timeout(60000),
        })
      ).Body,
    remove: (Key) =>
      s3.send(new DeleteObjectCommand({ Bucket: S3_BUCKET, Key }), {
        abortSignal: AbortSignal.timeout(60000),
      }),
  };
  const server = createExplorerServer({
    pool,
    storage,
    authorize: makeAuthorizer({
      pool,
      secret: GOTRUE_JWT_SECRET,
      cloudUrl: CLOUD_URL,
    }),
  });
  server.listen(Number(process.env.PORT ?? 8137), "0.0.0.0");
  let collecting = false;
  const collect = async () => {
    if (collecting) return;
    collecting = true;
    try {
      await collectPending(pool, storage);
    } catch {
      console.error("File explorer cleanup deferred");
    } finally {
      collecting = false;
    }
  };
  const timer = setInterval(collect, 60000);
  timer.unref();
  void collect();
  const stop = () => {
    clearInterval(timer);
    server.close(() => {
      void pool.end();
      s3.destroy();
    });
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
