# Deployment guide

## 1. Azure SQL Database
Create a new, empty Azure SQL Database. The current schema is not a migration for legacy Cosmos DB or incompatible SQL tables.

Run [`../database/create-sql-tables.sql`](../database/create-sql-tables.sql) against the new database and confirm that `Users`, `Employees`, `Leaves`, and `AuditLogs` exist.

Configure SQL Server firewall rules to allow the Function App to connect. Prefer a narrow, documented rule or private networking over allowing all Azure services.

## 2. Blob Storage
Create a private container named `employee-resumes` in an HTTPS-only Storage Account. Keep anonymous blob access disabled. Configure `BLOB_CONNECTION_STRING` and `BLOB_CONTAINER=employee-resumes` on the Function App.

## 3. Function App
Use a Node.js 20+ Azure Functions v4 Function App. Configure:
- `SQL_CONNECTION_STRING` for the new database
- `JWT_SECRET` as a random secret of at least 32 characters
- `BLOB_CONNECTION_STRING` and `BLOB_CONTAINER`
- `ADMIN_EMAIL` and `ADMIN_PASSWORD` for the first admin only

Do not paste secrets into chat or commit them. After the first admin account is created, remove `ADMIN_EMAIL` and `ADMIN_PASSWORD` from the Function App settings.

From `backend/`, install dependencies and publish:
```powershell
npm install
func azure functionapp publish <function-app-name> --build local
```

Set Function App CORS to the exact Static Web App origin. Do not enable credentialed CORS unless the frontend requires browser cookies.

## 4. Static Web App
Set `frontend/config.js` `API_BASE_URL` to `https://<function-app-name>.azurewebsites.net/api`, then deploy the contents of `frontend/` to Azure Static Web Apps.

## 5. Verify
Test:
1. `GET /api/health`
2. Register and log in with a test employee.
3. Confirm `GET /api/me` returns the test profile.
4. Verify employee, manager, and admin permissions.
5. Test resume upload/download only after Blob Storage is configured.

The health endpoint reports Function host health; it does not verify SQL or Blob connectivity.

## 6. Cost and security
Review Azure pricing and the database's auto-pause/free-tier settings. Use test data only. Before real HR use, use managed identities and least-privilege data roles, enterprise authentication/MFA, upload malware scanning, rate limiting, retention controls, and a privacy review.
