const {app}=require("@azure/functions");
const {containers,auth,response}=require("../shared/core");
app.http("auditLogs",{methods:["GET"],authLevel:"anonymous",route:"management/audit-logs",handler:async(req)=>{
 try{auth(req,["admin"]);const {audit}=containers(),r=await audit.items.query({query:"SELECT TOP 200 * FROM c ORDER BY c.createdAt DESC"}).fetchAll();return response(200,{logs:r.resources});}catch(e){return response(e.status||500,{error:e.message});}
}});
app.http("adminSummary",{methods:["GET"],authLevel:"anonymous",route:"management/summary",handler:async(req)=>{
 try{auth(req,["admin"]);const {users,employees,leaves}=containers();const [u,e,l]=await Promise.all([users.items.query("SELECT VALUE COUNT(1) FROM c").fetchAll(),employees.items.query("SELECT VALUE COUNT(1) FROM c").fetchAll(),leaves.items.query("SELECT VALUE COUNT(1) FROM c").fetchAll()]);return response(200,{users:u.resources[0]||0,employees:e.resources[0]||0,leaveRequests:l.resources[0]||0});}catch(e){return response(e.status||500,{error:e.message});}
}});
