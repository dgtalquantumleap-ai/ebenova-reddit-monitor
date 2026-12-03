import {inflateSync} from 'node:zlib'
import {validateJpeg} from './image-template.js'
const crc32=bytes=>{let crc=0xffffffff;for(const value of bytes){crc^=value;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}return (crc^0xffffffff)>>>0}
export function validatePng(bytes){
  if(!Buffer.isBuffer(bytes)||bytes.length<45||bytes.length>10485760||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||bytes.subarray(12,16).toString()!=='IHDR'||bytes.subarray(-8,-4).toString()!=='IEND')throw new Error('Invalid image output')
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20)
  if(width<1||height<1||width>4096||height>4096)throw new Error('Invalid image dimensions')
  try{
    let offset=8,seenHeader=false,ended=false,idatEnded=false,palette=false;const compressed=[]
    let bitDepth,type,channels
    while(offset<bytes.length){
      if(offset+12>bytes.length)throw new Error('chunk')
      const length=bytes.readUInt32BE(offset),end=offset+12+length
      if(end>bytes.length)throw new Error('length')
      const name=bytes.subarray(offset+4,offset+8).toString(),data=bytes.subarray(offset+8,end-4)
      if(!/^[A-Za-z]{4}$/.test(name)||crc32(bytes.subarray(offset+4,end-4))!==bytes.readUInt32BE(end-4))throw new Error('CRC')
      if(!seenHeader&&name!=='IHDR')throw new Error('first chunk')
      if(name==='IHDR'){
        if(seenHeader||length!==13||offset!==8)throw new Error('header')
        seenHeader=true;bitDepth=data[8];type=data[9];channels={0:1,2:3,3:1,4:2,6:4}[type]
        const depths={0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]}
        if(!depths[type]?.includes(bitDepth)||data[10]!==0||data[11]!==0||data[12]!==0)throw new Error('unsupported PNG encoding')
      }else if(name==='PLTE'){
        if(palette||compressed.length||length<3||length>768||length%3!==0)throw new Error('palette')
        palette=true
      }else if(name==='IDAT'){
        if(idatEnded||(type===3&&!palette))throw new Error('pixels')
        compressed.push(data)
      }else if(name==='IEND'){
        if(length!==0||!compressed.length||end!==bytes.length)throw new Error('end')
        ended=true
      }else{
        if(compressed.length)idatEnded=true
        if(name[0]===name[0].toUpperCase())throw new Error('unknown critical chunk')
      }
      offset=end
    }
    if(!ended)throw new Error('incomplete')
    const stride=Math.ceil(width*channels*bitDepth/8)+1,expected=stride*height
    if(expected>67108864)throw new Error('decompression limit')
    const pixels=inflateSync(Buffer.concat(compressed),{maxOutputLength:expected})
    if(pixels.length!==expected)throw new Error('pixel size')
    for(let row=0;row<height;row++)if(pixels[row*stride]>4)throw new Error('filter')
    return {width,height}
  }catch{throw new Error('Invalid PNG structure or pixel data')}
}
export async function generateOpenAIImage({key,prompt,fetchImpl=fetch}){
  if(typeof key!=='string'||!key||typeof prompt!=='string'||prompt.length>6000)throw new Error('Image provider unavailable')
  try{
    const response=await fetchImpl('https://api.openai.com/v1/images/generations',{method:'POST',redirect:'error',signal:AbortSignal.timeout(180000),headers:{authorization:`Bearer ${key}`,'content-type':'application/json'},body:JSON.stringify({model:'gpt-image-2',prompt,n:1,size:'1024x1280',quality:'medium',output_format:'png',moderation:'auto'})})
    if(response.status!==200||!response.headers.get('content-type')?.includes('application/json'))throw new Error('provider')
    const reader=response.body?.getReader();if(!reader)throw new Error('body')
    let size=0;const parts=[]
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>15000000)throw new Error('oversize');parts.push(value)}}finally{await reader.cancel().catch(()=>{})}
    const data=JSON.parse(Buffer.concat(parts).toString('utf8'))
    if(data.data?.length!==1||typeof data.data[0].b64_json!=='string'||!data.data[0].b64_json||!/^[A-Za-z0-9+/]+={0,2}$/.test(data.data[0].b64_json))throw new Error('base64')
    const bytes=Buffer.from(data.data[0].b64_json,'base64');validatePng(bytes);return bytes
  }catch{throw new Error('Image provider unavailable or invalid output; no automatic retry')}
}

export async function generateCloudflareBackground({accountId,key,prompt,fetchImpl=fetch}){
  if(!/^[a-f0-9]{32}$/.test(accountId||'')||typeof key!=='string'||!key||typeof prompt!=='string'||!prompt.trim()||prompt.length>2048)throw new Error('Cloudflare image provider unavailable or invalid configuration')
  try{
    const response=await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/black-forest-labs/flux-1-schnell`,{method:'POST',redirect:'error',signal:AbortSignal.timeout(180000),headers:{authorization:`Bearer ${key}`,'content-type':'application/json'},body:JSON.stringify({prompt,steps:4})})
    if(response.status!==200||!response.headers.get('content-type')?.includes('application/json'))throw Error('provider')
    const reader=response.body?.getReader();if(!reader)throw Error('body')
    let size=0;const parts=[]
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>15000000)throw Error('limit');parts.push(value)}}finally{await reader.cancel().catch(()=>{})}
    const data=JSON.parse(Buffer.concat(parts).toString('utf8')),encoded=data.result?.image
    if(data.success!==true||typeof encoded!=='string'||!encoded||encoded.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw Error('output')
    const bytes=Buffer.from(encoded,'base64');if(bytes.toString('base64')!==encoded)throw Error('encoding')
    await validateJpeg(bytes);return bytes
  }catch{throw new Error('Cloudflare image provider unavailable or invalid output; no automatic retry')}
}
