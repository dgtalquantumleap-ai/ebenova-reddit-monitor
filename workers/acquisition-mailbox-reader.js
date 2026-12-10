import {createMailboxRelay} from '../lib/email-suppression/mailbox-relay.js'
export default {fetch(request,env){
 return createMailboxRelay({enabled:env.RELAY_ENABLED==='true',token:env.HOSTINGER_MAIL_TOKEN,secret:env.MAILBOX_RELAY_SECRET})(request)
}}
