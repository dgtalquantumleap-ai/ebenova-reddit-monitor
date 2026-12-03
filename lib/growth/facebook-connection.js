// Deliberately identity-only: a successful GET is not a publishing permission check.
export const FACEBOOK_PAGE={id:'1535057569681552',name:'Ebenova Front Desk'}
export function createFacebookConnection({token,fetchImpl=fetch}={}){
 const configured=typeof token==='string'&&token.length>=20&&token.length<=4096&&!/\s/.test(token)
 let identityVerified=false,busy=false
 const status=()=>({configured,identityVerified,publishingEnabled:false,...(identityVerified?{page:{...FACEBOOK_PAGE}}:{})})
 return {
  status,
  async check(){
   if(!configured)throw new Error('Facebook connection not configured')
   if(busy)throw new Error('Facebook connection check in progress')
   busy=true;identityVerified=false
   try{
    let page
    try{
     const result=await fetchImpl('https://graph.facebook.com/v27.0/me?fields=id%2Cname',{
      method:'GET',redirect:'error',headers:{Authorization:'Bearer '+token,Accept:'application/json'},signal:AbortSignal.timeout(8000),
     })
     if(!result.ok||result.redirected||!result.body)throw Error('provider')
     const reader=result.body.getReader(),chunks=[];let total=0
     try{
      while(true){const part=await reader.read();if(part.done)break;total+=part.value.length;if(total>16384)throw Error('size');chunks.push(part.value)}
     }finally{await reader.cancel().catch(()=>{})}
     page=JSON.parse(Buffer.concat(chunks).toString('utf8'))
    }catch{throw new Error('Facebook connection check failed; review the private Meta grant')}
    if(page?.id!==FACEBOOK_PAGE.id||page?.name!==FACEBOOK_PAGE.name)throw new Error('Facebook Page identity mismatch; connection refused')
    identityVerified=true;return status()
   }finally{busy=false}
  },
 }
}
