import express from 'express'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createBusinessApp} from '../lib/business/app.js'
const mailbox=new Map(),origin='http://localhost:3041'
const service=await createBusinessApp({directory:await mkdtemp(join(tmpdir(),'business-browser-')),origin,secureCookies:false,allowedEmails:['owner-a@example.invalid','owner-b@example.invalid'],deliverLogin:async m=>mailbox.set(m.email,m)})
const app=express();app.get('/synthetic-mailbox',(req,res)=>res.type('html').send('<!doctype html><h1>Disposable local synthetic mailbox</h1>'+[...mailbox.values()].map(m=>'<p><a href="'+m.url+'">'+m.email+'</a></p>').join('')));app.use(service.app);app.use(express.static('public'));const server=app.listen(3041,'127.0.0.1',()=>console.log('Local synthetic business preview3041; no credentials or real mail'))
process.on('SIGTERM',()=>server.close(async()=>{await service.close();process.exit(0)}))
