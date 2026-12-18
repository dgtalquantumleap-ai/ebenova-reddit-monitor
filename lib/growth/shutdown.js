// The launcher allows three seconds before exit. Drain requests before releasing
// durable-store locks; a failed/timed-out drain must retain fail-closed locks.
export function registerGracefulShutdown({server,closeState,signals=process,exit=code=>process.exit(code),timeoutMs=2000,log=message=>console.error(message)}){
 let pending
 server.on?.('request',(_req,res)=>{
  // Active keep-alive sockets become idle only after the response finishes.
  res.once('finish',()=>{if(pending)setImmediate(()=>server.closeIdleConnections?.())})
 })
 const shutdown=()=>{
  if(pending)return pending
  pending=(async()=>{
   let timer
   try{
    await Promise.race([
     (async()=>{
      await new Promise((resolve,reject)=>{
       server.close(error=>error?reject(error):resolve())
       server.closeIdleConnections?.()
      })
      await closeState()
     })(),
     new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(Error('Shutdown deadline exceeded')),timeoutMs)})
    ])
    exit(0);return 0
   }catch{
    log('[api] Graceful shutdown incomplete; storage reconciliation may be required')
    exit(1);return 1
   }finally{clearTimeout(timer)}
  })()
  return pending
 }
 signals.on('SIGTERM',shutdown)
 signals.on('SIGINT',shutdown)
 return shutdown
}
