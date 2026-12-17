const API = (window.APP_CONFIG?.API_BASE_URL || "").replace(/\/$/, ""); let token = localStorage.getItem("ems_token"), me = null, profile = null, activeTab = "";
const $ = id => document.getElementById(id);
async function api(path, opts = {}) { const headers = { ...(opts.headers || {}) }; if (token) headers.Authorization = "Bearer " + token; if (opts.body && !(opts.body instanceof FormData)) headers["Content-Type"] = "application/json"; const r = await fetch(API + path, { ...opts, headers }); if (r.status === 401) { logout(); throw Error("Session expired. Please login again."); } const ct = r.headers.get("content-type") || ""; if (!r.ok) { let x = {}; try { x = ct.includes("json") ? await r.json() : { error: await r.text() } } catch { } throw Error(x.error || "Request failed (" + r.status + ")"); } return ct.includes("json") ? r.json() : r.blob(); }
function message(id, text, ok = false) { $(id).textContent = text; $(id).className = "msg " + (ok ? "success" : ""); }
function logout() { token = null; me = null; profile = null; localStorage.removeItem("ems_token"); $("authView").classList.remove("hidden"); $("appView").classList.add("hidden"); $("logoutBtn").classList.add("hidden"); }
$("logoutBtn").onclick = logout;
$("loginForm").onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target); try { const x = await api("/auth/login", { method: "POST", body: JSON.stringify(Object.fromEntries(f)) }); token = x.token; me = x.user; localStorage.setItem("ems_token", token); await startApp(); } catch (err) { message("loginMsg", err.message); } };
$("registerForm").onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target); try { const x = await api("/auth/register", { method: "POST", body: JSON.stringify(Object.fromEntries(f)) }); message("registerMsg", x.message, true); e.target.reset(); } catch (err) { message("registerMsg", err.message); } };
async function startApp() { try { const x = await api("/me"); me = x.user; profile = x.profile; $("authView").classList.add("hidden"); $("appView").classList.remove("hidden"); $("logoutBtn").classList.remove("hidden"); $("welcome").textContent = "Welcome, " + me.name; $("roleLabel").textContent = "Role: " + me.role.toUpperCase(); buildTabs(); } catch (e) { logout(); } }
function buildTabs() { const names = me.role === "admin" ? ["Overview", "Users", "Employees", "Leaves", "Audit Logs"] : me.role === "manager" ? ["Employees", "Leaves", "Reports"] : ["My Profile", "My Leave", "My Resume"]; $("tabs").innerHTML = names.map(n => `<button data-tab="${n}">${n}</button>`).join(""); $("tabs").querySelectorAll("button").forEach(b => b.onclick = () => showTab(b.dataset.tab)); showTab(names[0]); }
async function showTab(tab) {
    activeTab = tab; $("tabs").querySelectorAll("button").forEach(b => b.classList.toggle("active", b.dataset.tab === tab)); const c = $("content"); c.innerHTML = '<div class="panel">Loading...</div>'; try {
        if (tab === "Overview") { const x = await api("/management/summary"); c.innerHTML = `<div class="cards">${stat("Users", x.users)}${stat("Employees", x.employees)}${stat("Leave requests", x.leaveRequests)}</div>`; }
        else if (tab === "Users") await usersView();
        else if (tab === "Employees" || tab === "Reports") await employeesView(tab);
        else if (tab === "Leaves") await leavesView(true);
        else if (tab === "Audit Logs") await auditView();
        else if (tab === "My Profile") await profileView();
        else if (tab === "My Leave") await myLeaveView();
        else if (tab === "My Resume") resumeView();
    } catch (e) { c.innerHTML = `<div class="panel msg">${esc(e.message)}</div>`; }
}
function stat(k, v) { return `<div class="stat">${k}<strong>${v}</strong></div>` }
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
async function usersView() {
    const x = await api("/users");
    const requestRows = (x.requests || []).map(u => [
        esc(u.name),
        esc(u.email),
        esc(u.department),
        esc(u.createdAt ? new Date(u.createdAt).toLocaleString() : "—"),
        `<button data-approve-request="${esc(u.id)}">Approve</button> <button class="danger" data-reject-request="${esc(u.id)}">Reject</button>`
    ]);
    $("content").innerHTML = `<div class="panel"><h2>Employee account requests</h2>${requestRows.length ? table(["Name", "Email", "Department", "Requested", "Actions"], requestRows) : "<p>No pending employee requests.</p>"}</div><div class="panel"><h2>Create account</h2><form id="newUser"><div class="cards"><label>Name<input name="name" required></label><label>Email<input name="email" type="email" required></label><label>Temporary password<input name="password" minlength="10" required></label><label>Role<select name="role"><option>employee</option><option>manager</option><option>admin</option></select></label><label id="employeeIdLabel">Employee ID<input name="employeeId" pattern="EMP[0-9]{3,}" title="Use a format such as EMP001" required></label><label>Department<input name="department"></label></div><button>Create user</button><span id="userMsg" class="msg"></span></form></div><div class="panel"><h2>Account management</h2>${table(["Name", "Email", "Role", "Status", "Actions"], x.users.map(u => [esc(u.name), esc(u.email), esc(u.role), u.active ? "Active" : "Disabled", `<button class="secondary" data-toggle="${esc(u.id)}" data-active="${u.active}">${u.active ? "Disable" : "Enable"}</button> <button class="danger" data-delete="${esc(u.id)}">Delete</button>`]))}</div>`;
    const form = $("newUser");
    const role = form.elements.role;
    const employeeId = form.elements.employeeId;
    const employeeIdLabel = $("employeeIdLabel");
    const updateEmployeeId = () => {
        const isEmployee = role.value === "employee";
        employeeId.required = isEmployee;
        employeeIdLabel.hidden = !isEmployee;
        if (!isEmployee) employeeId.value = "";
    };
    role.onchange = updateEmployeeId;
    updateEmployeeId();
    form.onsubmit = async e => {
        e.preventDefault();
        try {
            await api("/users", { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
            await usersView();
            message("userMsg", "User created.", true);
        } catch (err) { $("userMsg").textContent = err.message; }
    };
    $("content").querySelectorAll("[data-approve-request],[data-reject-request]").forEach(button => button.onclick = async () => {
        const approved = button.hasAttribute("data-approve-request");
        const userId = button.dataset.approveRequest || button.dataset.rejectRequest;
        if (!approved && !confirm("Reject this employee account request?")) return;
        button.disabled = true;
        try {
            await api("/users/" + encodeURIComponent(userId), {
                method: "PATCH",
                body: JSON.stringify({ requestStatus: approved ? "approved" : "rejected" })
            });
            await usersView();
        } catch (err) {
            button.disabled = false;
            alert(err.message);
        }
    });
    $("content").querySelectorAll("[data-toggle]").forEach(b => b.onclick = async () => { try { await api("/users/" + b.dataset.toggle, { method: "PATCH", body: JSON.stringify({ active: b.dataset.active !== "true" }) }); await usersView(); } catch (e) { alert(e.message); } });
    $("content").querySelectorAll("[data-delete]").forEach(b => b.onclick = async () => { if (confirm("Permanently delete this account and its employee profile?")) try { await api("/users/" + b.dataset.delete, { method: "DELETE" }); await usersView(); } catch (e) { alert(e.message); } });
}
async function employeesView(tab) {
    const x = await api("/employees");
    const isAdmin = me.role === "admin";
    const headers = ["Employee ID", "Name", "Email", "Department", "Job Title"];
    if (isAdmin) headers.push("Actions");
    const rows = x.employees.map(e => {
        const row = [esc(e.employeeId), esc(e.name), esc(e.email), esc(e.department), esc(e.jobTitle)];
        if (isAdmin) row.push(`<button class="secondary" data-employee-details="${esc(e.id)}">View details</button> ${e.userId ? `<button class="danger" data-remove-employee="${esc(e.userId)}">Remove</button>` : "—"}`);
        return row;
    });
    $("content").innerHTML = `<div class="panel"><h2>${tab === "Reports" ? "Employee report" : "Employee directory"}</h2>${table(headers, rows)}</div><div id="employeeDetails" class="hidden"></div>`;
    if (isAdmin) $("content").querySelectorAll("[data-employee-details]").forEach(button => button.onclick = () => {
        const employee = x.employees.find(e => e.id === button.dataset.employeeDetails);
        const details = $("employeeDetails");
        if (!employee) {
            details.innerHTML = `<section class="panel msg" role="alert">Employee details are unavailable. Refresh the directory and try again.</section>`;
            details.classList.remove("hidden");
            return;
        }
        const field = (label, value) => `<div><dt>${label}</dt><dd>${esc(value || "—")}</dd></div>`;
        details.innerHTML = `<section class="panel" aria-labelledby="employeeDetailsHeading"><div class="employee-details-heading"><h2 id="employeeDetailsHeading">Employee details</h2><button type="button" class="secondary" id="closeEmployeeDetails">Close</button></div><dl class="employee-details">${field("Employee ID", employee.employeeId)}${field("Name", employee.name)}${field("Email", employee.email)}${field("Department", employee.department)}${field("Job title", employee.jobTitle)}${field("Phone", employee.phone)}${field("Profile created", employee.createdAt ? new Date(employee.createdAt).toLocaleString() : "")}</dl></section>`;
        details.classList.remove("hidden");
        $("closeEmployeeDetails").onclick = () => details.classList.add("hidden");
    });
    if (isAdmin) $("content").querySelectorAll("[data-remove-employee]").forEach(button => button.onclick = async () => {
        if (!confirm("Permanently remove this employee and their login account?")) return;
        try {
            await api("/users/" + encodeURIComponent(button.dataset.removeEmployee), { method: "DELETE" });
            await employeesView(tab);
        } catch (e) { alert(e.message); }
    });
}
function table(head, rows) { return `<div class="table-wrap"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(v => `<td>${v}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${head.length}">No records</td></tr>`}</tbody></table></div>`; }
async function leavesView(manager) { const x = await api("/leaves"); $("content").innerHTML = `<div class="panel"><h2>Leave requests</h2>${table(["Employee", "From", "To", "Reason", "Status", "Action"], x.leaves.map(l => [esc(l.employeeEmail), esc(l.from), esc(l.to), esc(l.reason), esc(l.status), l.status === "Pending" ? `<button data-approve="${l.id}">Approve</button><button class="danger" data-reject="${l.id}">Reject</button>` : "—"]))}</div>`; $("content").querySelectorAll("[data-approve],[data-reject]").forEach(b => b.onclick = async () => { try { await api("/leaves/" + (b.dataset.approve || b.dataset.reject), { method: "PATCH", body: JSON.stringify({ status: b.dataset.approve ? "Approved" : "Rejected" }) }); await leavesView(true); } catch (e) { alert(e.message); } }); }
async function myLeaveView() { const x = await api("/leaves"); $("content").innerHTML = `<div class="panel"><h2>Request leave</h2><form id="leaveForm"><label>From<input name="from" type="date" required></label><label>To<input name="to" type="date" required></label><label>Reason<textarea name="reason" required></textarea></label><button>Submit request</button></form></div><div class="panel"><h2>My requests</h2>${table(["From", "To", "Reason", "Status"], x.leaves.map(l => [esc(l.from), esc(l.to), esc(l.reason), esc(l.status)]))}</div>`; $("leaveForm").onsubmit = async e => { e.preventDefault(); try { await api("/leaves", { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(e.target))) }); await myLeaveView(); } catch (err) { alert(err.message); } }; }
function profileView() { const p = profile || {}; $("content").innerHTML = `<div class="panel"><h2>My profile</h2><form id="profileForm"><label>Name<input value="${esc(me.name)}" disabled></label><label>Email<input value="${esc(me.email)}" disabled></label><label>Department<input name="department" value="${esc(p.department)}"></label><label>Job title<input name="jobTitle" value="${esc(p.jobTitle)}"></label><label>Phone<input name="phone" value="${esc(p.phone)}"></label><button>Save profile</button></form></div>`; $("profileForm").onsubmit = async e => { e.preventDefault(); try { await api("/profile", { method: "PATCH", body: JSON.stringify(Object.fromEntries(new FormData(e.target))) }); alert("Profile saved."); } catch (err) { alert(err.message); } }; }
function resumeView() { $("content").innerHTML = `<div class="panel"><h2>Upload resume</h2><p>PDF or Word document, maximum 5 MB. Your resume is private.</p><form id="resumeForm"><input type="file" name="file" accept=".pdf,.doc,.docx" required><button>Upload resume</button></form><p id="resumeMsg" class="msg"></p></div>`; $("resumeForm").onsubmit = async e => { e.preventDefault(); try { await api("/resume", { method: "POST", body: new FormData(e.target) }); message("resumeMsg", "Resume uploaded privately.", true); } catch (err) { message("resumeMsg", err.message); } }; }
async function auditView() { const x = await api("/management/audit-logs"); $("content").innerHTML = `<div class="panel"><h2>Audit logs (latest 200)</h2>${table(["Time", "Actor", "Action", "Target"], x.logs.map(l => [esc(l.createdAt), esc(l.actorEmail), esc(l.action), esc(l.target)]))}</div>`; }
if (token) startApp();
