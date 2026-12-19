import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import pg from "pg";
import { signGoTrueToken, verifyGoTrueToken } from "../local-mcp/oauth.js";
import {
  collectPending,
  createExplorerServer,
  makeAuthorizer,
} from "./server.js";

const secret = "test-secret-with-at-least-thirty-two-characters";
const user = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const session = "20000000-0000-4000-8000-000000000001";
const workspace = "30000000-0000-4000-8000-000000000001";
const token = (id = user) =>
  signGoTrueToken({
    userId: id,
    sessionId: session,
    email: "test@example.com",
    secret,
  });

function authFixture(role = "Member", valid = true) {
  const pool = {
    query: async (sql) =>
      sql.includes("valid_session")
        ? { rowCount: valid ? 1 : 0 }
        : { rows: [{ uid: "1" }] },
  };
  const fetchImpl = async () =>
    Response.json({ code: 0, data: [{ workspace_id: workspace, role }] });
  return makeAuthorizer({ pool, secret, cloudUrl: "http://cloud", fetchImpl });
}

test("requires a valid active session and the current workspace role", async () => {
  const auth = authFixture();
  assert.equal((await auth("Bearer " + token(), workspace, true)).uid, "1");
  await assert.rejects(auth("Bearer bad", workspace, false), { status: 401 });
  await assert.rejects(
    authFixture("Member", false)("Bearer " + token(), workspace, false),
    { status: 401 }
  );
  await assert.rejects(
    auth("Bearer " + token(), "30000000-0000-4000-8000-000000000002", false),
    { status: 403 }
  );
  assert.equal(
    (await authFixture("Guest")("Bearer " + token(), workspace, false)).uid,
    "1"
  );
  await assert.rejects(
    authFixture("Guest")("Bearer " + token(), workspace, true),
    { status: 403 }
  );
  await assert.rejects(
    authFixture("unknown")("Bearer " + token(), workspace, false),
    { status: 403 }
  );
});

test(
  "isolated PostgreSQL file lifecycle and owner boundaries",
  { skip: !process.env.EXPLORER_TEST_DATABASE_URL },
  async () => {
    const pool = new pg.Pool({
      connectionString: process.env.EXPLORER_TEST_DATABASE_URL,
    });
    const objects = new Map();
    const storage = {
      put: async (key, bytes) => {
        objects.set(key, Buffer.from(bytes));
      },
      get: async (key) => {
        if (!objects.has(key)) throw new Error("missing");
        return Readable.from([objects.get(key)]);
      },
      remove: async (key) => {
        objects.delete(key);
      },
    };
    const fetchImpl = async (_url, options) => {
      const claims = verifyGoTrueToken(
        options.headers.authorization.slice(7),
        secret
      );
      return Response.json({
        code: 0,
        data: [
          {
            workspace_id: workspace,
            role: claims.sub === user ? "Owner" : "Member",
          },
        ],
      });
    };
    const server = createExplorerServer({
      pool,
      storage,
      authorize: makeAuthorizer({
        pool,
        secret,
        cloudUrl: "http://cloud",
        fetchImpl,
      }),
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${
      server.address().port
    }/api/hambaft-file-explorer/${workspace}`;
    const call = (
      path,
      method = "GET",
      data,
      who = user,
      type = "application/json"
    ) =>
      fetch(base + path, {
        method,
        headers: {
          authorization: "Bearer " + token(who),
          "content-type": type,
        },
        ...(data === undefined
          ? {}
          : {
              body: type === "application/json" ? JSON.stringify(data) : data,
            }),
      });
    const result = async (...args) => {
      const r = await call(...args);
      assert.equal(r.status, 200);
      return (await r.json()).data;
    };
    try {
      const folder = await result("/folders", "POST", { name: "پوشه" });
      const child = await result("/folders", "POST", {
        name: "زیرپوشه",
        parent_id: folder.id,
      });
      const file = await result(
        `/files?name=report.txt&parent_id=${child.id}`,
        "POST",
        Buffer.from("hello"),
        user,
        "text/plain"
      );
      assert.equal(file.size, 5);
      assert.deepEqual(
        (await result("/items", "GET", undefined, other)).items,
        []
      );
      assert.equal(
        (await call(`/items/${file.id}/content`, "GET", undefined, other))
          .status,
        404
      );
      assert.equal(
        await (await call(`/items/${file.id}/content`)).text(),
        "hello"
      );
      assert.equal(
        (await call(`/items/${folder.id}`, "PATCH", { parent_id: child.id }))
          .status,
        400
      );
      const changed = await result(`/items/${file.id}`, "PATCH", {
        name: "جدید.txt",
        move_to_root: true,
        favorite: true,
        tags: ["کار"],
      });
      assert.equal(changed.parent_id, null);
      assert.equal(changed.favorite, true);
      assert.deepEqual(changed.tags, ["کار"]);
      await result(`/items/${file.id}`, "PATCH", { parent_id: child.id });
      await result(`/items/${folder.id}/trash`, "POST");
      assert.equal((await call(`/items/${file.id}/content`)).status, 404);
      await result(`/items/${folder.id}/restore`, "POST");
      assert.equal(
        await (await call(`/items/${file.id}/content`)).text(),
        "hello"
      );
      await result(`/items/${folder.id}/trash`, "POST");
      await result(`/items/${folder.id}`, "DELETE");
      await collectPending(pool, storage);
      assert.equal(objects.size, 0);
      assert.deepEqual((await result("/items")).items, []);
      // The database role cannot read another owner's rows without the matching scope.
      const unscoped = await pool.query(
        "SELECT id FROM public.hambaft_file_explorer_item"
      );
      assert.equal(unscoped.rowCount, 0);
    } finally {
      await new Promise((resolve) => server.close(resolve));
      await pool.end();
    }
  }
);
