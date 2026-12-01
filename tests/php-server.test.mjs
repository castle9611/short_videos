import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,access} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {createPhpServer} from '../scripts/php-server.mjs';
const root=await mkdtemp(path.join(tmpdir(),'shiying-cgi-'));
await mkdir(path.join(root,'server'));
await writeFile(path.join(root,'server/router.php'),`<?php
header('Content-Type: application/json');
if(str_starts_with($_SERVER['REQUEST_URI'],'/slow')){file_put_contents(__DIR__.'/started','1');usleep(1200000);}
echo json_encode(['method'=>$_SERVER['REQUEST_METHOD'],'auth'=>$_SERVER['HTTP_AUTHORIZATION']??'','origin'=>$_SERVER['HTTP_ORIGIN']??'','query'=>$_SERVER['QUERY_STRING'],'body'=>file_get_contents('php://input')]);`);
const server=createPhpServer({root,php:path.resolve('.runtime/php/php-cgi.exe'),ini:path.resolve('.runtime/php/php.ini'),limit:3});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
try{
 let done=false;const slow=fetch(base+'/slow').then(r=>r.json()).then(r=>{done=true;return r;});
 for(let i=0;i<100;i++){try{await access(path.join(root,'server/started'));break;}catch{}await new Promise(r=>setTimeout(r,10));}
 const fast=await fetch(base+'/fast?-d+auto_prepend_file=bad',{method:'POST',headers:{Authorization:'Bearer check',Origin:'http://local','Content-Type':'application/json'},body:'{"test":1}'}).then(r=>r.json());
 assert.equal(done,false,'A slow request must not block another request');assert.equal(fast.method,'POST');assert.equal(fast.auth,'Bearer check');assert.equal(fast.origin,'http://local');assert.equal(fast.query,'');assert.equal(fast.body,'{"test":1}');await slow;
 const isolated=await fetch(base+'/fast').then(r=>r.json());assert.equal(isolated.auth,'');assert.equal(isolated.origin,'');
 assert.equal((await fetch(base+'/large',{method:'POST',body:'x'.repeat(16385)})).status,413);
 console.log('PASS: independent concurrent CGI requests, auth/body transport, header isolation, query argument safety and body limits');
}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await rm(root,{recursive:true,force:true});}
