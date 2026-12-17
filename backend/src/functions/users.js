const { app } = require("@azure/functions");
const { containers, auth, response, bcrypt, audit, safeUser } = require("../shared/core");

app.http("me", {
  methods: ["GET"], authLevel: "anonymous", route: "me",
  handler: async (req) => {
    try {
      const p = auth(req);
      const { users, employees } = containers();
      const u = (await users.item(p.sub, p.sub).read()).resource;
      const q = await employees.items.query({
        query: "SELECT * FROM c WHERE c.userId = @id",
        parameters: [{ name: "@id", value: p.sub }]
      }).fetchAll();
      return response(200, { user: safeUser(u), profile: q.resources[0] || null });
    } catch (e) { return response(e.status || 500, { error: e.message }); }
  }
});

app.http("users", {
  methods: ["GET", "POST"], authLevel: "anonymous", route: "users",
  handler: async (req) => {
    try {
      const p = auth(req, ["admin"]);
      const { users, employees } = containers();

      if (req.method === "GET") {
        const r = await users.items.query("SELECT * FROM c").fetchAll();
        const requests = r.resources.filter(user => user.requestStatus === "pending");
        const accounts = r.resources.filter(user => user.requestStatus !== "pending");
        return response(200, {
          users: accounts.map(safeUser),
          requests: requests.map(safeUser)
        });
      }

      const b = await req.json();
      const email = String(b.email || "").trim().toLowerCase();
      const name = String(b.name || "").trim();
      const role = String(b.role || "employee");

      if (!name || !email.includes("@") ||
          !["employee", "manager", "admin"].includes(role) ||
          String(b.password || "").length < 10) {
        return response(400, { error: "Enter a name, valid email, role and password with at least 10 characters." });
      }

      const found = await users.items.query({
        query: "SELECT VALUE c.id FROM c WHERE c.email = @email",
        parameters: [{ name: "@email", value: email }]
      }).fetchAll();

      if (found.resources.length) {
        return response(409, { error: "This email address is already registered." });
      }

      const id = "user-" + crypto.randomUUID();
      const u = {
        id, email, name, role, active: true,
        passwordHash: await bcrypt.hash(b.password, 12),
        createdAt: new Date().toISOString()
      };

      await users.items.create(u);

      if (role === "employee") {
        const employeeId = String(b.employeeId || "").trim().toUpperCase();
        if (!/^EMP[0-9]{3,}$/.test(employeeId)) {
          await users.item(id, id).delete();
          return response(400, { error: "Employee ID must use a format such as EMP001." });
        }

        const duplicate = await employees.items.query({
          query: "SELECT VALUE c.id FROM c WHERE c.employeeId = @employeeId",
          parameters: [{ name: "@employeeId", value: employeeId }]
        }).fetchAll();

        if (duplicate.resources.length) {
          await users.item(id, id).delete();
          return response(409, { error: "This Employee ID is already in use." });
        }

        await employees.items.create({
          id: "employee-" + id, userId: id, employeeId,
          name, email, department: String(b.department || "General"),
          jobTitle: "Employee", phone: "",
          createdAt: new Date().toISOString()
        });
      }

      await audit(p, "CREATE_USER", id, { role });
      return response(201, { user: safeUser(u) });
    } catch (e) { return response(e.status || 500, { error: e.message }); }
  }
});

// Only an Admin can update or permanently delete an account.
// The role check is performed by the API, not just by hiding buttons in the UI.
app.http("userAdmin", {
  methods: ["PATCH", "DELETE"], authLevel: "anonymous", route: "users/{id}",
  handler: async (req) => {
    try {
      const admin = auth(req, ["admin"]);
      const userId = req.params.id;
      const { users, employees } = containers();

      if (userId === admin.sub) {
        return response(400, { error: "You cannot delete or disable your own admin account." });
      }

      const user = (await users.item(userId, userId).read()).resource;

      if (req.method === "DELETE") {
        // Remove the employee profile first. Cosmos DB partition key is /id.
        const related = await employees.items.query({
          query: "SELECT * FROM c WHERE c.userId = @userId",
          parameters: [{ name: "@userId", value: userId }]
        }).fetchAll();

        for (const employee of related.resources) {
          await employees.item(employee.id, employee.id).delete();
        }

        // Remove the login account only after related profile data is removed.
        await users.item(userId, userId).delete();

        await audit(admin, "DELETE_USER", userId, {
          deletedEmail: user.email,
          deletedRole: user.role
        });

        return response(200, {
          message: "Employee account and related profile deleted successfully."
        });
      }

      const b = await req.json();
      if (b.role && !["employee", "manager", "admin"].includes(b.role)) {
        return response(400, { error: "Invalid role." });
      }

      if (b.requestStatus !== undefined) {
        if (!["approved", "rejected"].includes(b.requestStatus)) {
          return response(400, { error: "Invalid employee request action." });
        }
        if (user.role !== "employee" || user.requestStatus !== "pending") {
          return response(409, { error: "This employee request is no longer pending." });
        }

        if (b.requestStatus === "rejected") {
          await users.item(userId, userId).delete();
          await audit(admin, "REJECT_EMPLOYEE_REQUEST", userId, { email: user.email });
          return response(200, { message: "Employee request rejected." });
        }

        const existingProfile = await employees.items.query({
          query: "SELECT * FROM c WHERE c.userId = @userId",
          parameters: [{ name: "@userId", value: userId }]
        }).fetchAll();
        let employee = existingProfile.resources[0];
        if (!employee) {
          employee = {
            id: "employee-" + userId,
            userId,
            employeeId: "EMP" + Date.now() + String(Math.floor(Math.random() * 1000)).padStart(3, "0"),
            name: user.name,
            email: user.email,
            department: user.department || "General",
            jobTitle: "Employee",
            phone: "",
            createdAt: new Date().toISOString()
          };
          await employees.items.create(employee);
        }

        user.active = true;
        user.requestStatus = "approved";
        user.employeeId = employee.employeeId;
        user.approvedAt = new Date().toISOString();
        await users.item(userId, userId).replace(user);
        await audit(admin, "APPROVE_EMPLOYEE_REQUEST", userId, { employeeId: employee.employeeId });
        return response(200, { user: safeUser(user), employee });
      }

      if (user.requestStatus === "pending") {
        return response(409, { error: "Pending employee requests must be approved or rejected." });
      }

      user.active = b.active === undefined ? user.active : Boolean(b.active);
      if (b.role) user.role = b.role;

      await users.item(userId, userId).replace(user);
      await audit(admin, "UPDATE_USER", userId, {
        active: user.active,
        role: user.role
      });

      return response(200, { user: safeUser(user) });
    } catch (e) {
      return response(e.status || 500, { error: e.message || "Unable to update this account." });
    }
  }
});

app.http("profile", {
  methods: ["PATCH"], authLevel: "anonymous", route: "profile",
  handler: async (req) => {
    try {
      const p = auth(req);
      const b = await req.json();
      const { employees } = containers();
      const q = await employees.items.query({
        query: "SELECT * FROM c WHERE c.userId = @id",
        parameters: [{ name: "@id", value: p.sub }]
      }).fetchAll();

      if (!q.resources.length) return response(404, { error: "Employee profile not found." });

      const e = q.resources[0];
      for (const k of ["phone", "department", "jobTitle"]) {
        if (b[k] !== undefined) e[k] = String(b[k]).slice(0, 120);
      }

      await employees.item(e.id, e.id).replace(e);
      await audit(p, "UPDATE_PROFILE", e.id);
      return response(200, { profile: e });
    } catch (e) { return response(e.status || 500, { error: e.message }); }
  }
});
