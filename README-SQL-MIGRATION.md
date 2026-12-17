# Employee Management System 2.0 — Azure SQL migration

This copy replaces the Cosmos DB data layer with Azure SQL Database. The existing frontend, API routes, Azure Functions and Blob Storage resume workflow are retained.

## Important
- This migration is deployed to the existing Azure Function App and verified against a dedicated Azure SQL database.
- Do not delete the existing Cosmos DB account until the SQL deployment and application tests pass.
- The SQL tables store each application record as JSON in `payload`, with common lookup columns indexed. This keeps the current API data shape while moving persistence to SQL.
- Existing records in Cosmos DB are not automatically copied. This is a new SQL database schema; migrate data separately only if you need to preserve existing records.

## 1. Create the SQL tables
1. Open the target Azure SQL Database in Azure Portal.
2. Open Query editor (or connect using SQL Server Management Studio).
3. Run `database/create-sql-tables.sql`.
4. Confirm tables `Users`, `Employees`, `Leaves`, `AuditLogs` exist.

## 2. Configure the Function App
In `employee-management-02` → Settings → Environment variables → App settings, add/update:
- `SQL_CONNECTION_STRING` = Azure SQL ADO.NET connection string
- `JWT_SECRET` = a newly generated random secret, at least 32 characters
- `ADMIN_EMAIL` = desired admin email (optional)
- `ADMIN_PASSWORD` = strong admin password, at least 12 characters (optional)
Keep `AzureWebJobsStorage` as it is. Keep `BLOB_CONNECTION_STRING` and `BLOB_CONTAINER` if resume upload/download is used.

For SQL connection string, use the server's ADO.NET format:
`Server=tcp:<server>.database.windows.net,1433;Initial Catalog=<database>;Persist Security Info=False;User ID=<sql-user>;Password=<password>;MultipleActiveResultSets=False;Encrypt=True;TrustServerCertificate=False;Connection Timeout=30;`

Do not paste secrets into chat or commit them to GitHub. Configure the SQL Server firewall to allow the Function App's outbound access as appropriate; for a learning deployment you may temporarily use the Azure-services firewall option only if your policy allows it.

## 3. Local install and test
From the `backend` folder:
```powershell
npm install
```
Copy `local.settings.example.json` to `local.settings.json`, then fill in local values privately. Do not commit `local.settings.json`.
Run:
```powershell
npm start
```
Test `/api/health`, submit an employee account request, approve it from the admin **Users** tab, then log in against the local Functions host.

## 4. Deploy backend
From the `backend` folder:
```powershell
func azure functionapp publish employee-management-02
```
For local builds, use `func azure functionapp publish employee-management-02 --build local`. Restart the Function App after updating app settings.

## 5. Verify
Test in order:
1. `GET /api/health`
2. Register a test employee (password minimum 10 characters)
3. Login with that account
4. `GET /api/me`
5. Employee list and leave submission
6. Manager/admin workflows using correctly provisioned roles
7. Resume upload/download only after Blob settings are configured

## Security
This deployment uses a freshly generated JWT secret. Never share SQL passwords, connection strings, storage keys, Cosmos keys, or JWT secrets.
