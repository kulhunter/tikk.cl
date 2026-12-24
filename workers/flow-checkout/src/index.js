const ORIGIN = "https://tikk.cl";
const PRODUCTS = {
  single: { amount: 2990, subject: "Tikk · Experiencia digital individual" },
  pack3: { amount: 6990, subject: "Tikk · Pack de tres experiencias" }
};
const json = (data, status=200) => new Response(JSON.stringify(data), {status,headers:{"content-type":"application/json; charset=utf-8","access-control-allow-origin":ORIGIN,"access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type"}});
async function sign(params, secret) {
  const canonical = Object.keys(params).sort().map(k => k + params[k]).join("");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(canonical));
  return [...new Uint8Array(sig)].map(b=>b.toString(16).padStart(2,"0")).join("");
}
async function flowRequest(path, params, env) {
  const body = {...params, apiKey:env.FLOW_API_KEY};
  body.s = await sign(body, env.FLOW_SECRET_KEY);
  const res = await fetch((env.FLOW_API_BASE || "https://www.flow.cl/api") + path, {method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams(body)});
  const data = await res.json();
  if(!res.ok || data.code) throw new Error("Flow API error");
  return data;
}
async function flowGetStatus(token, env) {
  const params = {apiKey:env.FLOW_API_KEY, token};
  params.s = await sign(params, env.FLOW_SECRET_KEY);
  const query = new URLSearchParams(params);
  const res = await fetch((env.FLOW_API_BASE || "https://www.flow.cl/api") + "/payment/getStatus?" + query.toString());
  const data = await res.json();
  if(!res.ok || data.code) throw new Error("Flow status error");
  return data;
}
export default {
 async fetch(request, env) {
  if(request.method==="OPTIONS") return new Response(null,{headers:{"access-control-allow-origin":ORIGIN,"access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type"}});
  const url=new URL(request.url);
  if(url.pathname==="/health") return json({ok:true,service:"tikk-checkout"});
  if(request.method==="POST" && url.pathname==="/checkout") {
   try {
    const input=await request.json(); const product=PRODUCTS[input.productId];
    if(!product) return json({error:"Producto no válido"},400);
    if(!input.gift || !["aventura","carta","historia","calendario","trivia","mazo","invitacion"].includes(input.gift.type)) return json({error:"Experiencia no válida"},400);
    const payload=JSON.stringify(input.gift);
    if(payload.length>12000) return json({error:"El contenido supera el límite permitido"},413);
    const orderId=crypto.randomUUID();
    const email=String(input.email||"").trim().slice(0,160);
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({error:"Ingresa un correo válido"},400);
    await env.DB.prepare("INSERT INTO orders (id, product_id, amount, email, payload, status, created_at) VALUES (?, ?, ?, ?, ?, 'pending', datetime('now'))").bind(orderId,input.productId,product.amount,email,payload).run();
    const p=await flowRequest("/payment/create",{commerceOrder:orderId,subject:product.subject,currency:"CLP",amount:String(product.amount),email,urlConfirmation:"https://api.tikk.cl/flow/confirm",urlReturn:"https://api.tikk.cl/flow/return"},env);
    await env.DB.prepare("UPDATE orders SET flow_token=? WHERE id=?").bind(p.token,orderId).run();
    return json({paymentUrl:p.url+"?token="+encodeURIComponent(p.token),orderId});
   } catch(e) { return json({error:"No pudimos iniciar el pago. Intenta nuevamente."},502); }
  }
  if(request.method==="GET" && url.pathname.startsWith("/gifts/")) {
   const id=url.pathname.split("/").pop();
   const row=await env.DB.prepare("SELECT payload FROM orders WHERE gift_id=? AND status='paid'").bind(id).first();
   if(!row) return json({error:"No disponible"},404);
   return json(JSON.parse(row.payload));
  }
  if(request.method==="GET" && url.pathname==="/orders/status") {
   const token=url.searchParams.get("token"); if(!token) return json({error:"missing token"},400);
   const row=await env.DB.prepare("SELECT status,gift_id FROM orders WHERE flow_token=?").bind(token).first();
   if(!row) return json({status:"pending"});
   return json({status:row.status,giftId:row.gift_id});
  }
  if(request.method==="POST" && url.pathname==="/flow/confirm") {
   try {
    const form=await request.formData(); const token=String(form.get("token")||"");
    if(!token) return new Response("missing token",{status:400});
    const status=await flowGetStatus(token,env);
    const row=await env.DB.prepare("SELECT id FROM orders WHERE flow_token=?").bind(token).first();
    if(!row) return new Response("unknown order",{status:404});
    if(Number(status.status)===2) await env.DB.prepare("UPDATE orders SET status='paid',gift_id=id,paid_at=datetime('now') WHERE id=?").bind(row.id).run();
    else if([3,4].includes(Number(status.status))) await env.DB.prepare("UPDATE orders SET status='failed' WHERE id=?").bind(row.id).run();
    return new Response("OK");
   } catch(e) { return new Response("confirmation error",{status:500}); }
  }
  if(request.method==="GET" && url.pathname==="/flow/return") {
   const token=url.searchParams.get("token_ws")||"";
   return Response.redirect(ORIGIN+"/gracias/?token="+encodeURIComponent(token),303);
  }
  return json({error:"Not found"},404);
 }
};