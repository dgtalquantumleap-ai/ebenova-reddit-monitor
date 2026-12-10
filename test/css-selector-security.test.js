import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {load} from 'cheerio'
const require=createRequire(import.meta.url)
test('selector parser and serializer survive deeply nested untrusted selector data',()=>{
 const {parse,stringify}=require('css-what')
 const selector=':not('.repeat(10000)+'a'+')'.repeat(10000)
 assert.equal(stringify(parse(selector)),selector)
})
test('patched parser remains compatible with existing Cheerio and css-select consumers',()=>{
 const $=load('<main><a class="demo" href="/demo">Demo</a><a href="/x">Other</a><section><p>Evidence</p></section></main>')
 assert.equal($('main > a.demo[href^="/"]:not([href="/x"])').text(),'Demo')
 assert.equal($('main:has(section p) a:first-child').attr('href'),'/demo')
})
