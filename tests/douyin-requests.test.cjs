const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
const methods=[];
const server=http.createServer((req,res)=>{methods.push(req.method);if(req.url==='/short'){res.writeHead(302,{Location:'/video/1234567890123456789'});res.end();}else if(req.url==='/redirect'){res.writeHead(302,{Location:'/media'});res.end();}else{res.writeHead(200,{'Content-Type':'video/mp4','Content-Length':50000000});if(req.method==='HEAD')res.end();else res.end(Buffer.alloc(50000000));}});
(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));try{
 const php=process.env.PHP_BIN||(fs.existsSync('.runtime/php/php.exe')?path.resolve('.runtime/php/php.exe'):'php');
 const code='require "api/douyin/DouyinParser.php"; $p=new DouyinParser(); $a=new ReflectionMethod($p,"resolveRedirect");$b=new ReflectionMethod($p,"followLocation");echo json_encode([$a->invoke($p,$argv[1]."/short"),$b->invoke($p,$argv[1]."/redirect")]);';
 const output=await new Promise((resolve,reject)=>{const child=spawn(php,[...(fs.existsSync('.runtime/php/php.ini')?['-c',path.resolve('.runtime/php/php.ini')]:[]),'-r',code,'http://127.0.0.1:'+server.address().port],{windowsHide:true});let out='',err='';child.stdout.on('data',b=>out+=b);child.stderr.on('data',b=>err+=b);child.on('error',reject);child.on('close',status=>status===0?resolve(out):reject(Error(err)));});
 const result=JSON.parse(output);assert.ok(result[0].endsWith('/video/1234567890123456789'));assert.ok(result[1].endsWith('/media'));assert.ok(methods.length>=2);assert.ok(methods.every(method=>method==='HEAD'));
 console.log('PASS: share and video redirects use HEAD and never download media bodies while parsing');
}finally{await new Promise(resolve=>server.close(resolve));}})().catch(error=>{console.error(error);process.exitCode=1;});
