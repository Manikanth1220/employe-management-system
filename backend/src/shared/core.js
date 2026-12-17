const sql = require("mssql");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

let poolPromise;
function getPool() {
  if (!process.env.SQL_CONNECTION_STRING) throw new Error("SQL_CONNECTION_STRING is not configured.");
  if (!poolPromise) poolPromise = new sql.ConnectionPool(process.env.SQL_CONNECTION_STRING).connect();
  return poolPromise;
}
const tableNames = { users: "Users", employees: "Employees", leaves: "Leaves", audit: "AuditLogs" };
function containers() {
  const make = (key) => {
    const table = tableNames[key];
    return {
      items: {
        async create(doc) {
          const pool = await getPool();
          await pool.request()
            .input("id", sql.NVarChar(200), String(doc.id))
            .input("email", sql.NVarChar(320), doc.email || null)
            .input("userId", sql.NVarChar(200), doc.userId || null)
            .input("employeeId", sql.NVarChar(100), doc.employeeId || null)
            .input("createdAt", sql.DateTime2, doc.createdAt ? new Date(doc.createdAt) : new Date())
            .input("payload", sql.NVarChar(sql.MAX), JSON.stringify(doc))
            .query(`INSERT INTO dbo.${table} (id,email,userId,employeeId,createdAt,payload) VALUES (@id,@email,@userId,@employeeId,@createdAt,@payload)`);
          return { resource: doc };
        },
        query(spec) {
          return {
            fetchAll: async () => {
              const query = typeof spec === "string" ? spec : spec.query;
              const parameters = typeof spec === "string" ? [] : (spec.parameters || []);
              const pool = await getPool();
              const req = pool.request();
              let sqlText = `SELECT payload FROM dbo.${table}`;
              const whereMatch = query.match(/\bWHERE\b([\s\S]*?)(?:\bORDER\s+BY\b|$)/i);
              if (whereMatch) {
                const clauses = whereMatch[1].split(/\s+AND\s+/i);
                const sqlClauses = [];
                clauses.forEach((clause, i) => {
                  const m = clause.match(/c\.([A-Za-z0-9_]+)\s*=\s*(@[A-Za-z0-9_]+)/i);
                  if (m) {
                    const p = parameters.find(x => x.name.toLowerCase() === m[2].toLowerCase());
                    if (!p) throw new Error(`Missing query parameter ${m[2]}`);
                    const pname = `p${i}`;
                    req.input(pname, sql.NVarChar(sql.MAX), String(p.value));
                    sqlClauses.push(`JSON_VALUE(payload, '$.${m[1]}') = @${pname}`);
                  }
                });
                if (sqlClauses.length) sqlText += " WHERE " + sqlClauses.join(" AND ");
              }
              const order = query.match(/\bORDER\s+BY\s+c\.([A-Za-z0-9_]+)\s*(ASC|DESC)?/i);
              if (order) sqlText += ` ORDER BY JSON_VALUE(payload, '$.${order[1]}') ${order[2] || "ASC"}`;
              const top = query.match(/\bTOP\s+(\d+)/i);
              if (top) sqlText = sqlText.replace("SELECT payload", `SELECT TOP (${Number(top[1])}) payload`);
              if (/COUNT\s*\(1\)/i.test(query)) {
                const countResult = await req.query(sqlText.replace(/SELECT(?:\s+TOP\s+\(\d+\))?\s+payload/i, "SELECT COUNT(1) AS total"));
                return { resources: [countResult.recordset[0].total] };
              }
              const result = await req.query(sqlText);
              const docs = result.recordset.map(r => JSON.parse(r.payload));
              if (/SELECT\s+VALUE\s+c\.id/i.test(query)) return { resources: docs.map(d => d.id) };
              return { resources: docs };
            }
          };
        }
      },
      item(id) {
        return {
          async read() {
            const pool = await getPool();
            const r = await pool.request().input("id", sql.NVarChar(200), String(id))
              .query(`SELECT payload FROM dbo.${table} WHERE id=@id`);
            if (!r.recordset.length) throw Object.assign(new Error("Record not found."), { status: 404 });
            return { resource: JSON.parse(r.recordset[0].payload) };
          },
          async replace(doc) {
            const pool = await getPool();
            await pool.request()
              .input("id", sql.NVarChar(200), String(id))
              .input("email", sql.NVarChar(320), doc.email || null)
              .input("userId", sql.NVarChar(200), doc.userId || null)
              .input("employeeId", sql.NVarChar(100), doc.employeeId || null)
              .input("createdAt", sql.DateTime2, doc.createdAt ? new Date(doc.createdAt) : new Date())
              .input("payload", sql.NVarChar(sql.MAX), JSON.stringify(doc))
              .query(`UPDATE dbo.${table} SET email=@email,userId=@userId,employeeId=@employeeId,createdAt=@createdAt,payload=@payload WHERE id=@id; IF @@ROWCOUNT=0 THROW 50001, 'Record not found', 1;`);
            return { resource: doc };
          },
          async delete() {
            const pool = await getPool();
            await pool.request().input("id", sql.NVarChar(200), String(id))
              .query(`DELETE FROM dbo.${table} WHERE id=@id`);
          }
        };
      }
    };
  };
  return { users: make("users"), employees: make("employees"), leaves: make("leaves"), audit: make("audit") };
}
function tokenFor(user) {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error("JWT_SECRET must be at least 32 characters.");
  return jwt.sign({ sub: user.id, role: user.role, email: user.email }, process.env.JWT_SECRET, { expiresIn: "8h", issuer: "employee-management" });
}
function auth(req, roles = []) {
  const h = req.headers.get("authorization") || "";
  if (!h.startsWith("Bearer ")) throw Object.assign(new Error("Login required."), { status: 401 });
  let p;
  try { p = jwt.verify(h.slice(7), process.env.JWT_SECRET, { issuer: "employee-management" }); }
  catch { throw Object.assign(new Error("Session expired. Please login again."), { status: 401 }); }
  if (roles.length && !roles.includes(p.role)) throw Object.assign(new Error("You do not have permission for this action."), { status: 403 });
  return p;
}
async function audit(actor, action, target, details = {}) {
  const { audit: c } = containers();
  await c.items.create({ id: crypto.randomUUID(), actorId: actor.sub, actorEmail: actor.email, action, target, details, createdAt: new Date().toISOString() });
}
function response(status, body) { return { status, jsonBody: body, headers: { "Content-Type": "application/json" } }; }
function safeUser(u) { const { passwordHash, ...x } = u; return x; }
async function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "";
  if (!email || password.length < 12) return;
  const { users } = containers();
  const q = await users.items.query({ query: "SELECT * FROM c WHERE c.email = @email", parameters: [{ name: "@email", value: email }] }).fetchAll();
  if (!q.resources.length) {
    const id = "user-" + crypto.randomUUID();
    const passwordHash = await bcrypt.hash(password, 12);
    await users.items.create({ id, email, passwordHash, role: "admin", name: "System Administrator", active: true, createdAt: new Date().toISOString() });
  }
}
module.exports = { containers, tokenFor, auth, audit, response, safeUser, seedAdmin, bcrypt };
