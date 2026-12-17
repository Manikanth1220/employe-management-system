const assert = require("node:assert/strict");
const { test } = require("node:test");

if (!global.crypto) global.crypto = require("node:crypto");

const routes = {};
const { app } = require("@azure/functions");
app.http = (name, options) => { routes[name] = options.handler; };

function makeCollection() {
  const records = new Map();
  return {
    records,
    items: {
      async create(doc) {
        if (records.has(doc.id)) throw new Error("Duplicate record.");
        records.set(doc.id, JSON.parse(JSON.stringify(doc)));
        return { resource: doc };
      },
      query(spec) {
        return {
          fetchAll: async () => {
            const query = typeof spec === "string" ? spec : spec.query;
            const parameters = typeof spec === "string" ? [] : spec.parameters || [];
            const match = query.match(/\bWHERE\s+c\.([A-Za-z0-9_]+)\s*=\s*(@[A-Za-z0-9_]+)/i);
            let docs = [...records.values()];
            if (match) {
              const parameter = parameters.find(p => p.name.toLowerCase() === match[2].toLowerCase());
              docs = docs.filter(doc => doc[match[1]] === parameter.value);
            }
            if (/SELECT\s+VALUE\s+c\.id/i.test(query)) return { resources: docs.map(doc => doc.id) };
            return { resources: docs };
          }
        };
      }
    },
    item(id) {
      return {
        async read() {
          const doc = records.get(id);
          if (!doc) throw Object.assign(new Error("Record not found."), { status: 404 });
          return { resource: doc };
        },
        async replace(doc) {
          if (!records.has(id)) throw Object.assign(new Error("Record not found."), { status: 404 });
          records.set(id, JSON.parse(JSON.stringify(doc)));
          return { resource: doc };
        },
        async delete() { records.delete(id); }
      };
    }
  };
}

const users = makeCollection();
const employees = makeCollection();
const auditEntries = [];
const corePath = require.resolve("../src/shared/core");
require.cache[corePath] = {
  id: corePath,
  filename: corePath,
  loaded: true,
  exports: {
    containers: () => ({ users, employees }),
    tokenFor: () => "employee-token",
    response: (status, jsonBody) => ({ status, jsonBody }),
    safeUser: user => {
      const { passwordHash, ...safe } = user;
      return safe;
    },
    seedAdmin: async () => {},
    bcrypt: {
      hash: async password => `hash:${password}`,
      compare: async (password, hash) => hash === `hash:${password}`
    },
    audit: async (_actor, action, target, details) => auditEntries.push({ action, target, details }),
    auth: (req, roles = []) => {
      const token = req.headers.get("authorization");
      if (!["Bearer admin-token", "Bearer manager-token"].includes(token)) {
        throw Object.assign(new Error("Login required."), { status: 401 });
      }
      const role = token === "Bearer admin-token" ? "admin" : "manager";
      const actor = { sub: `${role}-1`, email: `${role}@example.com`, role };
      if (roles.length && !roles.includes(actor.role)) {
        throw Object.assign(new Error("Forbidden."), { status: 403 });
      }
      return actor;
    }
  }
};

require("../src/functions/auth");
require("../src/functions/users");

function request(method, body, options = {}) {
  return {
    method,
    params: options.params || {},
    headers: new Headers(options.headers || {}),
    json: async () => body
  };
}

test("employee registration remains pending until an admin approves or rejects it", async () => {
  const registration = await routes.register(request("POST", {
    name: "New Employee",
    email: "new.employee@example.com",
    department: "Operations",
    password: "secure-password-123"
  }));
  assert.equal(registration.status, 202);
  assert.equal(registration.jsonBody.token, undefined);
  assert.match(registration.jsonBody.message, /administrator approves/i);

  const pending = [...users.records.values()][0];
  assert.equal(pending.active, false);
  assert.equal(pending.requestStatus, "pending");
  assert.equal(pending.department, "Operations");
  assert.equal(employees.records.size, 0);

  const pendingLogin = await routes.login(request("POST", {
    email: pending.email,
    password: "secure-password-123"
  }));
  assert.equal(pendingLogin.status, 403);

  const adminHeaders = { authorization: "Bearer admin-token" };
  const queue = await routes.users(request("GET", undefined, { headers: adminHeaders }));
  assert.equal(queue.jsonBody.requests.length, 1);
  assert.equal(queue.jsonBody.requests[0].passwordHash, undefined);

  const unauthorizedApproval = await routes.userAdmin(request("PATCH", {
    requestStatus: "approved"
  }, { params: { id: pending.id } }));
  assert.equal(unauthorizedApproval.status, 401);
  assert.equal(users.records.get(pending.id).requestStatus, "pending");

  const managerApproval = await routes.userAdmin(request("PATCH", {
    requestStatus: "approved"
  }, { params: { id: pending.id }, headers: { authorization: "Bearer manager-token" } }));
  assert.equal(managerApproval.status, 403);
  assert.equal(users.records.get(pending.id).requestStatus, "pending");

  const enableWithoutApproval = await routes.userAdmin(request("PATCH", {
    active: true
  }, { params: { id: pending.id }, headers: adminHeaders }));
  assert.equal(enableWithoutApproval.status, 409);
  assert.equal(users.records.get(pending.id).active, false);

  const approval = await routes.userAdmin(request("PATCH", {
    requestStatus: "approved"
  }, { params: { id: pending.id }, headers: adminHeaders }));
  assert.equal(approval.status, 200);
  assert.equal(approval.jsonBody.user.active, true);
  assert.equal(approval.jsonBody.user.requestStatus, "approved");
  assert.match(approval.jsonBody.employee.employeeId, /^EMP\d{3,}$/);
  assert.equal(employees.records.size, 1);

  const activeLogin = await routes.login(request("POST", {
    email: pending.email,
    password: "secure-password-123"
  }));
  assert.equal(activeLogin.status, 200);
  assert.equal(activeLogin.jsonBody.user.role, "employee");

  const rejectedRegistration = await routes.register(request("POST", {
    name: "Rejected Employee",
    email: "rejected.employee@example.com",
    password: "secure-password-456"
  }));
  assert.equal(rejectedRegistration.status, 202);
  const rejected = [...users.records.values()].find(user => user.email === "rejected.employee@example.com");
  const rejection = await routes.userAdmin(request("PATCH", {
    requestStatus: "rejected"
  }, { params: { id: rejected.id }, headers: adminHeaders }));
  assert.equal(rejection.status, 200);
  assert.equal(users.records.has(rejected.id), false);
  assert.equal(employees.records.size, 1);
  assert.ok(auditEntries.some(entry => entry.action === "APPROVE_EMPLOYEE_REQUEST"));
  assert.ok(auditEntries.some(entry => entry.action === "REJECT_EMPLOYEE_REQUEST"));
});
