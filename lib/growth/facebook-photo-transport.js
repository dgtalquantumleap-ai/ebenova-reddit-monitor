import {z} from 'zod'
import {FACEBOOK_PAGE} from './facebook-connection.js'
import {validatePng} from './image-provider.js'
const root='https://graph.facebook.com/v27.0'
const numeric=z.string().regex(/^\d{1,32}$/)
const postId=z.string().regex(new RegExp(`^${FACEBOOK_PAGE.id}_\\d{1,32}$`))
const Content=z.object({pageId:z.literal(FACEBOOK_PAGE.id),caption:z.string().min(8).max(6000),altText:z.string().min(8).max(500),image:z.string().max(2800000),scheduledFor:z.string().datetime()}).strict()
const Reference=z.object({photoId:numeric,postId}).strict()
const owner=z.object({id:numeric})
const Photo=z.object({id:numeric,from:owner,name:z.string(),alt_text_custom:z.string()})
const Post=z.object({id:postId,from:owner,message:z.string(),is_published:z.boolean(),scheduled_publish_time:z.number().int().optional(),permalink_url:z.string().url(),attachments:z.object({data:z.array(z.object({target:z.object({id:numeric})})).length(1)})})
export function createFacebookPhotoTransport({token,enabled=false,fetchImpl=fetch,now=()=>new Date().toISOString()}={}){
 let on=enabled===true
 const configured=typeof token==='string'&&token.length>=20&&token.length<=4096&&!/\s/.test(token)
 const allowed=()=>{if(!on||!configured)throw Error('Facebook photo transport disabled')}
 async function request(path,{method='GET',body}={}){
  allowed()
  const r=await fetchImpl(root+'/'+path,{method,body,headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(12000)})
  if(r.status!==200||r.redirected||!r.headers.get('content-type')?.includes('application/json')||!r.body)throw Error('provider')
  const reader=r.body.getReader(),chunks=[];let total=0
  try{for(;;){const part=await reader.read();if(part.done)break;total+=part.value.length;if(total>65536)throw Error('size');chunks.push(part.value)}}finally{await reader.cancel().catch(()=>{})}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
 }
 return {
  status:()=>({configured,enabled:on&&configured,pageId:FACEBOOK_PAGE.id,permissionsVerified:false}),
  disconnect(){on=false},
  async create(value){
   allowed();const input=Content.parse(value),time=Date.parse(input.scheduledFor),delta=time-Date.parse(now())
   if(time%1000!==0||delta<600000||delta>30*86400000)throw Error('Choose an exact-second time between10minutes and30days ahead')
   const bytes=Buffer.from(input.image,'base64')
   if(bytes.toString('base64')!==input.image||bytes.length>2097152)throw Error('Invalid photo')
   const dimensions=validatePng(bytes);if(dimensions.width!==1080||dimensions.height!==1350)throw Error('Invalid photo dimensions')
   try{
    const page=await request('me?fields=id%2Cname')
    if(page.id!==FACEBOOK_PAGE.id||page.name!==FACEBOOK_PAGE.name)throw Error('identity')
    allowed()
    const remaining=time-Date.parse(now());if(remaining<600000||remaining>30*86400000)throw Error('expired window')
    const form=new FormData();form.set('source',new Blob([bytes],{type:'image/png'}),'approved-frontdesk.png')
    form.set('caption',input.caption);form.set('alt_text_custom',input.altText);form.set('published','false')
    form.set('scheduled_publish_time',String(time/1000));form.set('unpublished_content_type','SCHEDULED')
    const r=await request(FACEBOOK_PAGE.id+'/photos',{method:'POST',body:form})
    return {photoId:numeric.parse(r.id),postId:postId.parse(r.post_id)}
   }catch{throw Error('Facebook photo submission unavailable; outcome may be uncertain, do not retry automatically')}
  },
  async read(value){
   allowed();const ref=Reference.parse(value)
   try{
    const photo=Photo.parse(await request(ref.photoId+'?fields=id%2Cfrom%2Cname%2Calt_text_custom'))
    const post=Post.parse(await request(ref.postId+'?fields=id%2Cfrom%2Cmessage%2Cis_published%2Cscheduled_publish_time%2Cpermalink_url%2Cattachments%7Btarget%7D'))
    return {photo,post}
   }catch{throw Error('Facebook readback unavailable; retain the attempt for review')}
  },
 }
}
