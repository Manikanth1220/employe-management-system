const { app } = require("@azure/functions");
const { containers, tokenFor, response, safeUser, seedAdmin, bcrypt, audit } = require("../shared/core");

app.http("register", { methods:["POST"], authLevel:"anonymous", route:"auth/register", handler: async (req) => {
  try {
    const b = await req.json();
    const name = String(b.name || "").trim(), email = String(b.email || "").trim().toLowerCase(), password = String(b.password || "");
    if (!name || !email.includes("@") || password.length < 10) return response(400,{error:"Enter name, valid email and password (minimum 10 characters)."});
    await seedAdmin();
    const { users } = containers();
    const exists = await users.items.query({query:"SELECT VALUE c.id FROM c WHERE c.email=@email",parameters:[{name:"@email",value:email}]}).fetchAll();
    if (exists.resources.length) return response(409,{error:"An account with this email already exists."});
    const id = "user-" + crypto.randomUUID();
    const u = {id,email,name,role:"employee",active:false,requestStatus:"pending",department:String(b.department||"General"),passwordHash:await bcrypt.hash(password,12),createdAt:new Date().toISOString()};
    await users.items.create(u);
    await audit({sub:id,email},"EMPLOYEE_REQUEST",id);
    return response(202,{message:"Your employee account request was submitted. You can sign in after an administrator approves it."});
  } catch(e) { return response(e.status||500,{error:e.message||"Registration failed."}); }
}});
app.http("login", { methods:["POST"], authLevel:"anonymous", route:"auth/login", handler: async (req) => {
  try {
    const b=await req.json(), email=String(b.email||"").trim().toLowerCase(), password=String(b.password||"");
    await seedAdmin();
    const {users}=containers();
    const r=await users.items.query({query:"SELECT * FROM c WHERE c.email=@email",parameters:[{name:"@email",value:email}]}).fetchAll();
    const u=r.resources[0];
    if(!u || !(await bcrypt.compare(password,u.passwordHash))) return response(401,{error:"Invalid email or password."});
    if(u.requestStatus==="pending") return response(403,{error:"Your employee account request is awaiting administrator approval."});
    if(!u.active) return response(401,{error:"Invalid email or password."});
    return response(200,{token:tokenFor(u),user:safeUser(u)});
  } catch(e){return response(e.status||500,{error:e.message||"Login failed."});}
}});