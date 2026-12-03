import {createFacebookConnection} from '../lib/growth/facebook-connection.js'
if(process.env.GROWTH_STAGE_MODE!=='staging')throw new Error('Staging mode required')
const connection=createFacebookConnection({token:process.env.GROWTH_FACEBOOK_PAGE_TOKEN})
try{console.log(JSON.stringify(await connection.check()))}catch(error){console.error(error.message);process.exitCode=1}
