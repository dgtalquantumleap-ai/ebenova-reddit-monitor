import sharp from 'sharp'
import {fileURLToPath} from 'node:url'

const regular=fileURLToPath(new URL('../../assets/fonts/Lato-Regular.ttf',import.meta.url))
const bold=fileURLToPath(new URL('../../assets/fonts/Lato-Bold.ttf',import.meta.url))
const escape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;')
export function graphicSpec(draft){
  const value=draft?.visualBrief?.headline
  if(typeof value!=='string'||!value.trim()||value.length>100)throw new Error('Invalid graphic headline')
  // Existing saved briefs allow multiline text. Normalize only for rendering;
  // keep the original brief and its content hash unchanged.
  const headline=value.replace(/[\x00-\x1f\x7f\s]+/g,' ').trim()
  if(!headline)throw new Error('Invalid graphic headline')
  const question=/walk.?in|appointment.?only/i.test(headline)?'“Do you take walk-ins?”':/cancel|policy/i.test(headline)?'“What is your cancellation policy?”':/price|pricing|cost/i.test(headline)?'“Where can I find your prices?”':/hours|open/i.test(headline)?'“What are your opening hours?”':/booking|appointment|calendar/i.test(headline)?'“Is my appointment confirmed?”':/number/i.test(headline)?'“Can I keep my business number?”':'“Can someone call me back?”'
  return {headline,question,altText:`Ebenova Front Desk graphic for salon and barbershop owners: ${headline}. Illustrative scenario. Business questions answered; callback requests captured. Demo at ebenova.net.`}
}
export async function validateJpeg(bytes){
  try{
    if(!Buffer.isBuffer(bytes)||bytes.length<4||bytes.length>10485760||bytes.readUInt16BE(0)!==0xffd8||bytes.readUInt16BE(bytes.length-2)!==0xffd9)throw Error('JPEG')
    const image=sharp(bytes,{failOn:'warning',limitInputPixels:4194304}),meta=await image.metadata()
    if(meta.format!=='jpeg'||!meta.width||!meta.height||meta.width>2048||meta.height>2048||(meta.pages||1)!==1)throw Error('dimensions')
    await image.raw().toBuffer()
    return bytes
  }catch{throw new Error('Invalid JPEG background or image limit exceeded')}
}
async function textLayer(text,{left,top,width,height,size=44,color='#163e3b',weight='regular'}){
  // Pango markup is escaped, fonts are bundled, and only fixed colors/sizes are used.
  for(let fontSize=size;fontSize>=20;fontSize-=2){
    const layer=await sharp({text:{text:`<span foreground="${color}">${escape(text)}</span>`,font:`Lato${weight==='bold'?' Bold':''} ${fontSize}`,fontfile:weight==='bold'?bold:regular,width,rgba:true,wrap:'word-char',spacing:4,dpi:72}}).png().toBuffer({resolveWithObject:true})
    if(layer.info.height<=height)return {input:layer.data,left,top}
  }
  throw new Error('Graphic text does not fit; shorten the headline')
}
export async function renderSocialGraphic(spec,background,{publication=false}={}){
  const {headline,question}=graphicSpec({visualBrief:spec})
  const layers=[]
  const shapes=`<svg width="1080" height="1350" xmlns="http://www.w3.org/2000/svg"><defs><clipPath id="panel"><rect x="72" y="560" width="936" height="480" rx="30"/></clipPath></defs><rect width="1080" height="1350" fill="#f4f0e7"/><path d="M72 156h936" stroke="#c8b384" stroke-width="2"/><g clip-path="url(#panel)"><rect x="72" y="560" width="936" height="480" fill="#163e3b"/><circle cx="850" cy="680" r="190" fill="#254f48"/><circle cx="230" cy="950" r="170" fill="#1e4942"/><path d="M120 620h160M120 638h100" stroke="#c8b384" stroke-width="3"/></g><path d="M72 1210h936" stroke="#c8b384" stroke-width="2"/></svg>`
  layers.push({input:Buffer.from(shapes),left:0,top:0})
  if(background){await validateJpeg(background);layers.push({input:await sharp(background,{failOn:'warning',limitInputPixels:4194304}).resize(936,480,{fit:'cover'}).png().toBuffer(),left:72,top:560})}
  else{
    layers.push(await textLayer('An example customer question',{left:120,top:705,width:800,height:60,size:28,color:'#dfd0af'}))
    layers.push(await textLayer(question,{left:120,top:790,width:800,height:165,size:60,color:'#ffffff',weight:'bold'}))
  }
  for(const [text,options]of [
    ['Ebenova',{left:72,top:60,width:600,height:60,size:46,weight:'bold'}],
    ['FRONT DESK',{left:770,top:79,width:240,height:40,size:22}],
    ['FOR SALON & BARBERSHOP OWNERS',{left:72,top:200,width:936,height:50,size:25}],
    [headline,{left:72,top:275,width:936,height:235,size:78,weight:'bold'}],
    [publication?'ILLUSTRATIVE SCENARIO': 'ILLUSTRATIVE SCENARIO · REVIEW REQUIRED',{left:72,top:1074,width:936,height:40,size:22}],
    ['Business questions answered. Callback requests captured.',{left:72,top:1128,width:936,height:65,size:32}],
    ['Try the demo at ebenova.net',{left:72,top:1250,width:936,height:55,size:36,weight:'bold'}],
  ])layers.push(await textLayer(text,options))
  return sharp({create:{width:1080,height:1350,channels:3,background:'#f4f0e7'}}).composite(layers).png({progressive:false}).toBuffer()
}
