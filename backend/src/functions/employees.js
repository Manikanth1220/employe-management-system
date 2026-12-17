const {app}=require("@azure/functions");
const {containers,auth,response,audit}=require("../shared/core");
app.http("employees",{methods:["GET"],authLevel:"anonymous",route:"employees",handler:async(req)=>{
 try{const p=auth(req),{employees}=containers();if(p.role==="employee"){const r=await employees.items.query({query:"SELECT * FROM c WHERE c.userId=@id",parameters:[{name:"@id",value:p.sub}]}).fetchAll();return response(200,{employees:r.resources});}
 if(!["manager","admin"].includes(p.role))return response(403,{error:"Forbidden."});
 const r=await employees.items.query("SELECT * FROM c").fetchAll();return response(200,{employees:r.resources});
 }catch(e){return response(e.status||500,{error:e.message});}
}});
app.http("employeeAdmin",{methods:["PATCH"],authLevel:"anonymous",route:"employees/{id}",handler:async(req)=>{
 try{const p=auth(req,["admin"]),id=req.params.id,b=await req.json(),{employees}=containers();const e=(await employees.item(id,id).read()).resource;
 for(const k of ["department","jobTitle","phone"])if(b[k]!==undefined)e[k]=String(b[k]).slice(0,120);await employees.item(id,id).replace(e);await audit(p,"UPDATE_EMPLOYEE",id);return response(200,{employee:e});
 }catch(e){return response(e.status||500,{error:e.message});}
}});