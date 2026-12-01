import http from 'node:http';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

// Windows php -S is single-threaded. Run bounded, independent CGI requests instead.
export function createPhpServer({php,ini,root=process.cwd(),env=process.env,limit=8}){
  let active=0;const queue=[],children=new Set();
  const fail=(res,code,msg)=>{if(res.headersSent){res.destroy();return;}res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify({msg}));};
  function pump(){while(active<limit&&queue.length){const job=queue.shift();if(!job.res.destroyed)run(job);}}
  function run({req,res,body}){
    active++;let headers=Buffer.alloc(0),started=false;
    const cgi={...env,REDIRECT_STATUS:'200',GATEWAY_INTERFACE:'CGI/1.1',SERVER_PROTOCOL:'HTTP/1.1',SERVER_SOFTWARE:'Shiying',SERVER_NAME:'localhost',SERVER_PORT:String(server.address().port),REMOTE_ADDR:req.socket.remoteAddress?.replace(/^::ffff:/,''),SCRIPT_FILENAME:path.join(root,'server/router.php'),SCRIPT_NAME:'/router.php',DOCUMENT_ROOT:root,REQUEST_METHOD:req.method,REQUEST_URI:req.url,QUERY_STRING:'',CONTENT_TYPE:req.headers['content-type']||'',CONTENT_LENGTH:String(body.length)};
    for(const name of Object.keys(cgi))if(name.startsWith('HTTP_'))delete cgi[name];
    for(const name of ['authorization','origin','user-agent','x-bridge-secret'])if(req.headers[name])cgi['HTTP_'+name.toUpperCase().replaceAll('-','_')]=req.headers[name];
    // Never inherit a prior request's authentication or CGI-provided PHP settings.
    for(const name of ['PHP_VALUE','PHP_ADMIN_VALUE','HTTP_PROXY'])delete cgi[name];
    const child=spawn(php,[...(ini?['-c',ini]:[])],{cwd:root,env:cgi,windowsHide:true});children.add(child);
    child.stdin.on('error',()=>{});child.stdin.end(body);
    child.stderr.on('data',chunk=>process.stderr.write(chunk));
    res.on('close',()=>{if(!res.writableEnded)child.kill();});
    child.on('error',()=>fail(res,503,'PHP 服务无法启动，请检查运行环境'));
    child.stdout.on('data',chunk=>{
      if(!started){headers=Buffer.concat([headers,chunk]);const end=headers.indexOf('\r\n\r\n');if(end<0){if(headers.length>65536){child.kill();fail(res,502,'PHP 响应头异常');}return;}
        let status=200;const output={};for(const line of headers.subarray(0,end).toString('latin1').split('\r\n')){const colon=line.indexOf(':');if(colon<1)continue;const name=line.slice(0,colon).toLowerCase(),value=line.slice(colon+1).trim();if(name==='status')status=Number(value.split(' ')[0]);else if(!['connection','transfer-encoding'].includes(name))output[name]=value;}
        res.writeHead(status,output);started=true;chunk=headers.subarray(end+4);headers=undefined;
      }
      if(chunk.length&&!res.write(chunk))child.stdout.pause();
    });
    res.on('drain',()=>child.stdout.resume());
    child.on('close',code=>{children.delete(child);active--;if(!res.destroyed){if(!started)fail(res,502,'PHP 服务返回异常');else if(code&& !res.writableEnded)res.destroy();else res.end();}pump();});
  }
  const server=http.createServer(async(req,res)=>{
    const chunks=[];let size=0;try{for await(const chunk of req){size+=chunk.length;if(size>16384){fail(res,413,'请求内容过长');return;}chunks.push(chunk);}}catch{return;}
    if(queue.length>=32){fail(res,503,'当前任务较多，请稍后重试');return;}queue.push({req,res,body:Buffer.concat(chunks)});pump();
  });
  server.requestTimeout=30000;server.headersTimeout=15000;
  server.on('close',()=>{for(const child of children)child.kill();});
  return server;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===path.resolve(process.argv[1])){
  const server=createPhpServer({php:process.env.PHP_CGI_BIN,ini:process.env.PHP_CGI_INI});
  server.listen(Number(process.env.APP_PORT||8080),process.env.APP_LISTEN_ADDRESS||'127.0.0.1',()=>console.log('Concurrent PHP server ready'));
  const stop=()=>{server.closeAllConnections();server.close();};process.on('SIGTERM',stop);process.on('SIGINT',stop);
}
