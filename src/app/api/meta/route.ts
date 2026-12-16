import {requireRole,UnauthorizedError,ForbiddenError} from '@/lib/auth/account'
import {check,Problem,audit,str,scoped,unwrap} from '@/lib/meta/core'
import {start,discover,disconnect,origin} from '@/lib/meta/oauth'
import {checkRateLimit,RATE_LIMITS,rateLimitResponse} from '@/lib/rate-limit'
export async function POST(req:Request){
 if(process.env.NEXT_PUBLIC_META_ENABLED!=='true')return new Response(null,{status:404})
 try{
 check(req.headers.get('origin')===origin()&&req.headers.get('content-type')?.startsWith('application/json'),'Origin or content type rejected')
 const b=await req.json()
 const action=str(b.action,40)
 const {accountId:a,userId:u,role}=await requireRole(action==='overview'?'viewer':'admin')
 const limit=checkRateLimit('meta:'+u,RATE_LIMITS.adminAction)
 if(!limit.success)return rateLimitResponse(limit)
 if(action!=='overview')await audit(a,u,action)
 let result
 switch(action){
 case 'overview':result={role,assets:unwrap(await scoped(a,'meta_assets')),permissions:unwrap(await scoped(a,'meta_asset_permissions','asset,module,expires_at')),connections:unwrap(await scoped(a,'meta_connections','module,expires_at').eq('actor',u))};break
 case 'authorize':result=await start(a,u,str(b.module));break
 case 'discover':result=await discover(a,u,str(b.module));break
 case 'connect':check(Array.isArray(b.selection));result=await discover(a,u,str(b.module),b.selection);break
 case 'disconnect':await disconnect(a,b.id);break
 default:throw new Problem('Unknown action')
 }
 return Response.json(result??{ok:true})
 }catch(e){
 const auth=e instanceof UnauthorizedError||e instanceof ForbiddenError
 return Response.json({error:auth?'Access denied':e instanceof Problem?e.message:'Request failed. Check setup and account access.'},{status:auth?403:400})
 }
}
