const {app}=require("@azure/functions");
const {containers,auth,response,audit}=require("../shared/core");
app.http("leaves",{methods:["GET","POST"],authLevel:"anonymous",route:"leaves",handler:async(req)=>{
 try{const p=auth(req),{leaves}=containers();
 if(req.method==="POST"){if(p.role!=="employee")return response(403,{error:"Only employees can submit leave requests."});const b=await req.json(),from=String(b.from||""),to=String(b.to||""),reason=String(b.reason||"").trim();if(!from||!to||to<from||!reason)return response(400,{error:"Enter valid dates and reason."});const l={id:"leave-"+crypto.randomUUID(),employeeId:p.sub,employeeEmail:p.email,from,to,reason,status:"Pending",createdAt:new Date().toISOString()};await leaves.items.create(l);await audit(p,"SUBMIT_LEAVE",l.id);return response(201,{leave:l});}
 let q;if(p.role==="employee")q=await leaves.items.query({query:"SELECT * FROM c WHERE c.employeeId=@id",parameters:[{name:"@id",value:p.sub}]}).fetchAll();else if(["manager","admin"].includes(p.role))q=await leaves.items.query("SELECT * FROM c").fetchAll();else return response(403,{error:"Forbidden."});return response(200,{leaves:q.resources});
 }catch(e){return response(e.status||500,{error:e.message});}
}});
app.http("leaveDecision",{methods:["PATCH"],authLevel:"anonymous",route:"leaves/{id}",handler:async(req)=>{
 try{const p=auth(req,["manager","admin"]),id=req.params.id,b=await req.json();if(!["Approved","Rejected"].includes(b.status))return response(400,{error:"Status must be Approved or Rejected."});const {leaves}=containers(),l=(await leaves.item(id,id).read()).resource;l.status=b.status;l.reviewedBy=p.email;l.reviewedAt=new Date().toISOString();await leaves.item(id,id).replace(l);await audit(p,"LEAVE_"+b.status.toUpperCase(),id);return response(200,{leave:l});
 }catch(e){return response(e.status||500,{error:e.message});}
}});