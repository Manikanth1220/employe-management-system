# Cloud-Based Employee Management System 2.0 – Azure

This package upgrades the supplied starter project with employee registration/login, server-side role checks, admin account management, employee self-service, leave workflows, private resume upload, audit logs and admin summary.

## Azure architecture
Azure Static Web Apps (frontend) → Azure Functions (Node.js API) → Azure SQL Database (Users, Employees, Leaves, AuditLogs) + Azure Blob Storage (private resumes).

## Roles and privacy
- Public self-registration submits a pending employee request; the account and employee profile become active only after an admin approves it.
- Admin and manager accounts are created by an authenticated admin.
- The first admin is bootstrapped from `ADMIN_EMAIL` and `ADMIN_PASSWORD` application settings. Remove those settings after the admin exists. This demo has no in-app password-change or reset flow; add one before production use.
- Employees can read only their own profile, employee record, leave requests and resume. The API enforces this on the server; hiding UI controls is not the security boundary.
- Managers can view employee directory and review leave requests.
- Admins can create, disable, enable and delete accounts, view employee records, summary and audit logs. Only the Admin role can call the delete API; Employees and Managers receive HTTP 403.
- Resume blobs are stored in a private container and are streamed only after API authorization.
- Passwords are bcrypt hashes; JWT sessions expire after 8 hours.

## Important setup
Create a **new, empty** Azure SQL database and run [`database/create-sql-tables.sql`](database/create-sql-tables.sql). The migration script is additive, but it does not convert an existing legacy table schema or migrate Cosmos DB data.

Create a Storage Account and a **private** blob container named `employee-resumes`. Do not enable anonymous blob access.

Backend app settings:
- `SQL_CONNECTION_STRING`
- `JWT_SECRET` (random secret, at least 32 characters)
- `BLOB_CONNECTION_STRING` (learning/demo; use managed identity in production)
- `BLOB_CONTAINER=employee-resumes`
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD` (temporary bootstrap password, 12+ characters)

Never commit `local.settings.json`, secrets, connection strings or real employee data. The `.gitignore` excludes local settings.

## Run locally
1. Install Node.js 20+, Azure Functions Core Tools v4, and Azurite (or provide a real AzureWebJobsStorage setting).
2. Copy `backend/local.settings.example.json` to `backend/local.settings.json` and enter your own test resource settings.
3. From `backend/`: `npm install`, then `npm start`.
4. From `frontend/config.js`, set `API_BASE_URL` to `http://localhost:7071/api`.
5. Serve `frontend/` using a local static server; do not open `index.html` with `file://`.
6. Submit an employee account request, sign in as the bootstrapped admin, and approve or reject it from **Users**. Employees can sign in only after approval.

## API routes
- `POST /api/auth/register` – submit an employee account request; admin approval is required before login
- `POST /api/auth/login`
- `GET /api/me`
- `PATCH /api/profile`
- `GET /api/employees` – employee gets own record; manager/admin get directory
- `POST /api/users`, `GET /api/users` – admin only
- `PATCH /api/users/{id}`, `DELETE /api/users/{id}` – admin only; PATCH approves or rejects pending employee requests
- `PATCH /api/employees/{id}` – admin only
- `GET /api/leaves` – employee sees own; manager/admin see all
- `POST /api/leaves` – employee submits
- `PATCH /api/leaves/{id}` – manager/admin approve or reject
- `POST /api/resume` – employee uploads own PDF/DOC/DOCX (5 MB limit)
- `GET /api/resume/{userId}` – owner, manager or admin
- `GET /api/management/audit-logs` – admin only
- `GET /api/management/summary` – admin only
- `GET /api/health`

## Deployment outline
1. Create a new Azure SQL database and run `database/create-sql-tables.sql`.
2. Create a private Blob container `employee-resumes`.
3. Deploy `backend/` to an Azure Function App (Node.js 20+, Functions v4); configure all application settings above.
4. Set Function App CORS to the exact Static Web App origin.
5. Deploy `frontend/` to Azure Static Web Apps and update `frontend/config.js` with the Function API URL.
6. Test using separate employee, manager and admin accounts. Confirm employee A cannot retrieve employee B's record or resume.
7. Enable Application Insights and review logs. Configure managed identity and data-plane RBAC before real use.

## Security and production limitations
This is a learning/demo implementation, not a certified production HR system. Before real personal data is stored:
- Replace SQL credentials and Blob connection-string access with managed identities and least-privilege data roles.
- Use Microsoft Entra ID / a managed identity provider for enterprise authentication, MFA and account lifecycle; the included password/JWT flow is a demo authentication layer.
- Add rate limiting, password reset, email verification, lockout, stronger validation, malware scanning for uploads, retention/deletion policy, encryption governance and security monitoring.
- Add manager-to-department/team authorization; current manager role can view the employee directory and all leave requests.
- Review applicable privacy, employment and data-protection requirements.
- Rotate bootstrap credentials and JWT secret; never use example credentials in production.
