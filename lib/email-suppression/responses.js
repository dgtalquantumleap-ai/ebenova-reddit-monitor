export function closedSuppressionResponses(matches){
 return (req,res,next)=>{
  if(matches(req.path)){
   const json=res.json.bind(res)
   res.json=body=>json(body&&typeof body==='object'&&!Array.isArray(body)?{...body,sendingEnabled:false,canSend:false}:body)
  }
  next()
 }
}
