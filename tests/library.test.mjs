import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';
import {readLibrary} from '../scripts/library.mjs';

const fixture=new JSDOM('<button aria-selected="true">喜欢</button><article><a href="/video/123"><img alt="测试作品" src="https://example.com/cover.jpg"></a></article><a href="/video/123?x=1">重复</a><a href="https://evil.example/video/456">外部</a>',{url:'https://www.douyin.com/'});
const page={evaluate:async(fn,args)=>{globalThis.document=fixture.window.document;globalThis.location=fixture.window.location;try{return fn(args);}finally{delete globalThis.document;delete globalThis.location;}}};
assert.equal((await readLibrary(page,'douyin','likes')).items.length,1);
assert.equal((await readLibrary(page,'douyin','collections')).items.length,0);
fixture.window.close();

const dom=new JSDOM(fs.readFileSync('web/index.html','utf8'),{url:'http://127.0.0.1:8080',runScripts:'outside-only'}),w=dom.window;
Object.assign(w,{TextEncoder,Blob,AbortController,AbortSignal,matchMedia:()=>({matches:true})});
w.HTMLElement.prototype.scrollIntoView=()=>{};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
w.sessionStorage.setItem('shiying-token','test-session');
let parses=0,reads=0,active=0,maxActive=0,multiple=false;
const media={title:'选中作品',type:'video',author:{name:'作者甲'},downloads:[{id:'1'.repeat(32),name:'video.mp4',kind:'video',url:'https://example.com/video.mp4'}]};
w.fetch=async(url,options)=>{
 const endpoint=url.split('/api/')[1];let data={};
 if(endpoint==='health')data={features:{library:true}};
 if(endpoint==='me')data={email:'test@example.com'};
 if(endpoint.endsWith('/library')){reads++;data={items:[{url:'https://www.douyin.com/video/123',title:'喜欢的作品',author:'作者甲'},{url:'https://www.douyin.com/video/456',title:'其他作品',author:'作者乙'},...Array.from({length:4},(_,i)=>({url:'https://www.douyin.com/video/'+(700+i),title:'更多作品',author:'作者乙'}))]};}
 if(endpoint==='parse'){parses++;if(!multiple)assert.equal(JSON.parse(options.body).url,'https://www.douyin.com/video/123');active++;maxActive=Math.max(maxActive,active);await new Promise(resolve=>setTimeout(resolve,10));active--;data={code:200,data:media};}
 return new Response(JSON.stringify(data));
};
try{
 w.eval(['web/app.js','web/library.js'].map(file=>fs.readFileSync(file,'utf8')).join('\n')+'\nwindow.libraryTestRemember=()=>rememberDownload(files[0]);');
 const tick=()=>new Promise(resolve=>setImmediate(resolve));await tick();
 assert.equal(w.document.querySelector('.library-panel').hidden,false);
 await w.document.getElementById('library-read').onclick();await w.document.getElementById('library-read').onclick();
 assert.equal(reads,2);assert.equal(w.document.querySelectorAll('.library-choice').length,6);
 assert.equal(w.document.querySelectorAll('.library-choice input:checked').length,0);
 const search=w.document.getElementById('library-search');search.value='作者甲';search.oninput();w.document.getElementById('library-all').click();
 await w.document.getElementById('library-prepare').onclick();assert.equal(parses,1);
 assert.equal(w.document.querySelectorAll('[data-file-id]:checked').length,1);
 w.document.getElementById('result-select').click();assert.equal(w.document.querySelectorAll('[data-file-id]:checked').length,1);
 w.libraryTestRemember();w.document.getElementById('result-skip').click();assert.equal(w.document.querySelectorAll('[data-file-id]:checked').length,0);
 multiple=true;const before=parses;search.value='';search.oninput();w.document.getElementById('library-all').click();await w.document.getElementById('library-prepare').onclick();assert.equal(parses,before+5,'A recent selected work must reuse its cached parse');const after=parses;await w.document.getElementById('library-prepare').onclick();assert.equal(parses,after);assert.equal(maxActive,3);w.document.getElementById('parse-quality').value='original';await w.document.getElementById('library-prepare').onclick();assert.equal(parses,after+6,'Quality changes must not reuse another source selection');
 w.document.getElementById('library-platform').value='kuaishou';w.document.getElementById('library-platform').onchange();assert.equal(w.document.querySelectorAll('.library-choice').length,0);
 console.log('PASS: list tab validation, external URL exclusion, deduplication, filtering, explicit selection, parser handoff, download state and platform isolation');
}finally{w.close();}
