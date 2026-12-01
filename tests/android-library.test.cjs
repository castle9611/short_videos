const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const assets='android/app/build/generated/webAssets/web/',html=fs.readFileSync(assets+'index.html','utf8');
// Check the native interception policy, not just the APK ZIP contents.
const activity=fs.readFileSync('android/app/src/main/java/cn/shiying/studio/MainActivity.java','utf8');
const policy=new Set([...activity.match(/FILES =[^;]+/)[0].matchAll(/"([\w.-]+)"/g)].map(match=>match[1]));
for(const match of html.matchAll(/(?:src|href)="\.\/([^"?#]+)"/g))assert.ok(policy.has(match[1]),'Native WebView blocks '+match[1]);
const remote=fs.readFileSync('android/app/src/main/java/cn/shiying/studio/PlatformLibraryActivity.java','utf8');assert.ok(!remote.includes('addJavascriptInterface('));
const dom=new JSDOM(html,{url:'https://appassets.androidplatform.net/assets/web/index.html',runScripts:'outside-only'}),w=dom.window;
Object.assign(w,{TextEncoder,Blob,Response,Headers,AbortController,AbortSignal,DOMException,scrollTo(){},matchMedia:()=>({matches:true})});
w.HTMLElement.prototype.scrollIntoView=()=>{};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
let hold=false,cancelled='',reads=0,parses=0;
w.ShiyingAndroid={serverUrl:()=> 'device',folderName:()=> '素材',apiRequest(){throw Error('Must not use PC/cloud');},cancelRequest:id=>cancelled=id,
 libraryRequest(id,platform,list,action){reads++;assert.ok(['douyin','kuaishou','xiaohongshu'].includes(platform));assert.equal(list,'likes');assert.ok(['open','library'].includes(action));if(!hold)queueMicrotask(()=>w.ShiyingDownloads.onResponse(id,JSON.stringify({status:200,body:JSON.stringify({items:[{url:`https://www.${platform}.com/video/123`,title:'所选作品',author:'作者'}]})})));return '';}};
w.ShiyingDeviceParser={async parse(url){parses++;return {code:200,data:{title:'手机所选作品',type:'image',downloads:[{id:'1'.repeat(32),name:'image.jpg',url:'https://example.com/image.jpg',kind:'image'}]}};}};
w.fetch=()=>{throw Error('Must not use WebView fetch');};
w.eval(['android/native-ui.js','android/native-downloads.js','web/app.js','web/library.js'].map(file=>fs.readFileSync(file,'utf8')).join('\n'));
(async()=>{try{
 const $=id=>w.document.getElementById(id);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(w.document.querySelector('.library-panel').hidden,false);assert.ok(w.document.querySelector('#app-page-parse .library-panel'));assert.equal($('auth-dialog').open,false);
 for(const platform of ['douyin','kuaishou','xiaohongshu']){$('library-platform').value=platform;$('library-platform').onchange();await $('library-open').onclick();assert.equal(w.document.querySelectorAll('[data-library-url]').length,1);}
 w.document.querySelector('.library-choice input').click();await $('library-prepare').onclick();assert.equal(parses,1);assert.equal(w.document.querySelectorAll('[data-file-id]:checked').length,1);assert.equal($('selection-save').disabled,false);
 hold=true;const controller=new AbortController();const request=w.ShiyingDownloads.request('platform/douyin/library',{list:'likes'},'',controller.signal);controller.abort();await assert.rejects(request,/取消/);assert.ok(cancelled.startsWith('library_'));assert.equal(reads,4);
 console.log('PASS: native resource policy, no remote native bridge, three-platform local lists, parser handoff, preserved selection and cancellation without PC/cloud');
}finally{w.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
