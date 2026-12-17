/*
  Run this script in the target Azure SQL Database using Query Editor or SSMS.
  It creates the four application tables. It does not delete or overwrite existing data.
*/
IF OBJECT_ID('dbo.Users', 'U') IS NULL
CREATE TABLE dbo.Users (
  id NVARCHAR(200) NOT NULL PRIMARY KEY,
  email NVARCHAR(320) NULL,
  userId NVARCHAR(200) NULL,
  employeeId NVARCHAR(100) NULL,
  createdAt DATETIME2 NOT NULL CONSTRAINT DF_Users_createdAt DEFAULT SYSUTCDATETIME(),
  payload NVARCHAR(MAX) NOT NULL
);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_Users_email' AND object_id=OBJECT_ID('dbo.Users'))
CREATE UNIQUE INDEX IX_Users_email ON dbo.Users(email) WHERE email IS NOT NULL;

IF OBJECT_ID('dbo.Employees', 'U') IS NULL
CREATE TABLE dbo.Employees (
  id NVARCHAR(200) NOT NULL PRIMARY KEY,
  email NVARCHAR(320) NULL,
  userId NVARCHAR(200) NULL,
  employeeId NVARCHAR(100) NULL,
  createdAt DATETIME2 NOT NULL CONSTRAINT DF_Employees_createdAt DEFAULT SYSUTCDATETIME(),
  payload NVARCHAR(MAX) NOT NULL
);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_Employees_userId' AND object_id=OBJECT_ID('dbo.Employees'))
CREATE INDEX IX_Employees_userId ON dbo.Employees(userId);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_Employees_employeeId' AND object_id=OBJECT_ID('dbo.Employees'))
CREATE UNIQUE INDEX IX_Employees_employeeId ON dbo.Employees(employeeId) WHERE employeeId IS NOT NULL;

IF OBJECT_ID('dbo.Leaves', 'U') IS NULL
CREATE TABLE dbo.Leaves (
  id NVARCHAR(200) NOT NULL PRIMARY KEY,
  email NVARCHAR(320) NULL,
  userId NVARCHAR(200) NULL,
  employeeId NVARCHAR(100) NULL,
  createdAt DATETIME2 NOT NULL CONSTRAINT DF_Leaves_createdAt DEFAULT SYSUTCDATETIME(),
  payload NVARCHAR(MAX) NOT NULL
);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_Leaves_employeeId' AND object_id=OBJECT_ID('dbo.Leaves'))
CREATE INDEX IX_Leaves_employeeId ON dbo.Leaves(employeeId);

IF OBJECT_ID('dbo.AuditLogs', 'U') IS NULL
CREATE TABLE dbo.AuditLogs (
  id NVARCHAR(200) NOT NULL PRIMARY KEY,
  email NVARCHAR(320) NULL,
  userId NVARCHAR(200) NULL,
  employeeId NVARCHAR(100) NULL,
  createdAt DATETIME2 NOT NULL CONSTRAINT DF_AuditLogs_createdAt DEFAULT SYSUTCDATETIME(),
  payload NVARCHAR(MAX) NOT NULL
);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_AuditLogs_createdAt' AND object_id=OBJECT_ID('dbo.AuditLogs'))
CREATE INDEX IX_AuditLogs_createdAt ON dbo.AuditLogs(createdAt DESC);
