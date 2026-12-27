import { createClient } from "npm:@supabase/supabase-js@2";
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
async function gemini(key:string,prompt:string){
 const model=Deno.env.get("GEMINI_MODEL")||"gemini-3.5-flash-lite";
 const r=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent?key="+encodeURIComponent(key),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:0.2,maxOutputTokens:1200,responseMimeType:"application/json"}})});
 if(!r.ok)throw Error("Gemini returned "+r.status);const d=await r.json();return d.candidates?.[0]?.content?.parts?.map((p:any)=>p.text||"").join("\n")||"";
}
async function compatible(url:string,key:string,model:string,prompt:string,referer?:string){
 const h:Record<string,string>={"Content-Type":"application/json",Authorization:"Bearer "+key};if(referer){h["HTTP-Referer"]=referer;h["X-Title"]="Vsbil Cabinet Designer";}
 const r=await fetch(url,{method:"POST",headers:h,body:JSON.stringify({model,temperature:0.2,max_tokens:1200,messages:[{role:"system",content:"You are a careful cabinetmaking design reviewer. Never invent measurements or claim an unverified cut layout is safe. Return only JSON with keys review (string) and suggestedConfiguration (object or null). Suggestions are advisory and must be checked by the deterministic optimizer."},{role:"user",content:prompt}]})});
 if(!r.ok)throw Error("AI provider returned "+r.status);const d=await r.json();return d.choices?.[0]?.message?.content||"";
}
function parse(raw:string){const a=raw.indexOf("{"),b=raw.lastIndexOf("}");if(a<0||b<a)throw Error("AI returned invalid review format");return JSON.parse(raw.slice(a,b+1));}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 const auth=req.headers.get("Authorization"),url=Deno.env.get("SUPABASE_URL")||"",anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"";
 if(!auth||!url||!anon)return reply({error:"Sign-in verification unavailable."},401);
 const client=createClient(url,anon,{global:{headers:{Authorization:auth}}}),token=auth.replace(/^Bearer\s+/i,"");
 const {data:who,error:authError}=await client.auth.getUser(token);if(authError||!who.user)return reply({error:"Please sign in to use the design assistant."},401);
 let body:any;try{body=await req.json();}catch{return reply({error:"Invalid request body."},400);}
 if(body?.task!=="review"||!body.configuration||typeof body.configuration!=="object")return reply({error:"Cabinet configuration is required."},400);
 const prompt="Review this cabinet design for buildability, missing assumptions, shelf spacing, panel thickness, material grouping and ways to reduce sheet waste. State that grain direction, joinery, edge banding, actual saw kerf and site conditions must be confirmed. Never claim an unverified layout is safe. Suggest only conservative changes to width, height, depth, shelfCount or dividerCount. User request: "+String(body.prompt||"Review the design.").slice(0,1200)+"\nConfiguration and parts:\n"+JSON.stringify(body.configuration).slice(0,9000)+"\nPacking summary:\n"+JSON.stringify(body.packing||null).slice(0,1500)+"\nReturn JSON: {\"review\":\"...\",\"suggestedConfiguration\":null or {\"width\":number,\"height\":number,\"depth\":number,\"shelfCount\":integer,\"dividerCount\":integer}}.";
 const providers=[async()=>{const k=Deno.env.get("GEMINI_API_KEY");if(!k)throw Error("Gemini key missing");return gemini(k,prompt);},async()=>{const k=Deno.env.get("GROQ_API_KEY");if(!k)throw Error("Groq key missing");return compatible("https://api.groq.com/openai/v1/chat/completions",k,Deno.env.get("GROQ_MODEL")||"openai/gpt-oss-120b",prompt);},async()=>{const k=Deno.env.get("OPENROUTER_API_KEY");if(!k)throw Error("OpenRouter key missing");return compatible("https://openrouter.ai/api/v1/chat/completions",k,Deno.env.get("OPENROUTER_MODEL")||"openrouter/free",prompt,"https://vsbil.com");}];
 const failures:string[]=[];for(const provider of providers){try{const result=parse(await provider());if(typeof result.review!=="string")throw Error("Review missing");const safe:any={},s=result.suggestedConfiguration;if(s&&typeof s==="object")for(const key of ["width","height","depth","shelfCount","dividerCount"]){const v=Number(s[key]);if(Number.isFinite(v)&&v>0&&v<=10000)safe[key]=Math.round(v);}return reply({review:result.review.slice(0,6000),suggestedConfiguration:Object.keys(safe).length?safe:null,provider:"AI"});}catch(e){failures.push(e instanceof Error?e.message:"provider error");}}
 return reply({error:"All configured AI providers are unavailable. Check GEMINI_API_KEY, GROQ_API_KEY and OPENROUTER_API_KEY. "+failures.join("; ")},503);
});