const $ = id => document.getElementById(id);
const base = window.APP_CONFIG?.apiBase?.replace(/\/$/,'') || location.origin;
const sessionStore=window.APP_CONFIG?.persistSession?localStorage:sessionStorage;
const sessionKey=window.APP_CONFIG?.sessionKey||'shiying-token';
const deviceMode=!!window.APP_CONFIG?.deviceMode;
let token=deviceMode?'0'.repeat(64):sessionStore.getItem(sessionKey)||'', registering=false, busy=false, sessionVersion=0;
let parseController,downloadController;let files=[];const selected=new Set();
let platformTimer;
let previewFiles=[],previewIndex=0;
let failedDownloads=[];
let downloadedUrls=new Set();
const mediaKey=file=>{try{const u=new URL(file.url);return u.origin+u.pathname;}catch{return '';}};
function rememberDownload(file){downloadedUrls.add(mediaKey(file));document.dispatchEvent(new Event('shiying:downloads'));}
document.addEventListener('shiying:file-saved',event=>{const file=files.find(file=>file.id===event.detail?.id);if(file)rememberDownload(file);});
let parseCache;
let lastSelectedFile='',tapToSelect=true;
function visibleFiles(){return [...document.querySelectorAll('#works .media-card')].filter(card=>!card.hidden&&!card.closest('.work-card')?.hidden).map(card=>card.querySelector('[data-file-id]')?.dataset.fileId).filter(Boolean);}
function chooseFile(file,checked,range=false){
  const ids=visibleFiles(),from=ids.indexOf(lastSelectedFile),to=ids.indexOf(file.id);
  const targets=range&&from>=0&&to>=0?ids.slice(Math.min(from,to),Math.max(from,to)+1):[file.id];
  targets.forEach(id=>checked?selected.add(id):selected.delete(id));lastSelectedFile=file.id;updateSelection();
}
function node(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;}
function safeUrl(value){if(typeof value!=='string')return null;try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}
async function api(path,body,signal,binary=false){
  if(path==='parse'&&body)body={...body,preferOriginal:$('parse-quality')?.value==='original'};
  const version=sessionVersion;
  const response=!binary&&window.ShiyingDownloads?.request?await window.ShiyingDownloads.request(path,body,token,signal||AbortSignal.timeout(95000)):await fetch(base+'/api/'+path,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:signal||AbortSignal.timeout(95000)});
  const checkSession=()=>{if(path!=='health'&&version!==sessionVersion)throw new DOMException('登录状态已变更，请重试','AbortError');};
  checkSession();
  if(binary&&response.ok){
    const reader=response.body.getReader(),chunks=[];
    while(true){const {value,done}=await reader.read();if(done)break;chunks.push(value);}
    checkSession();return new Blob(chunks,{type:response.headers.get('Content-Type')||'application/octet-stream'});
  }
  const result=await response.json().catch(()=>{throw new Error('服务返回异常，请稍后重试');});
  checkSession();
  if(response.status===401&&!['login','register'].includes(path)){clearSession();showAuth();}
  if(!response.ok)throw new Error(result.msg||'请求失败');return result;
}
function showAuth(){if(!$('auth-dialog').open)$('auth-dialog').showModal();}
function clearSession(){failedDownloads=[];downloadedUrls.clear();sessionVersion++;parseCache=undefined;clearInterval(platformTimer);platformTimer=undefined;parseController?.abort();downloadController?.abort();token='';sessionStore.removeItem(sessionKey);files=[];selected.clear();$('works').replaceChildren();$('result').hidden=true;$('image-preview').close();$('preview-image').removeAttribute('src');previewFiles=[];$('douyin-state').textContent='抖音尚未连接';$('douyin-disconnect').hidden=true;renderAccount();}
function renderAccount(email){
  if(deviceMode){$('account').replaceChildren(node('span','','手机本地解析 · 无需登录'));return;}
  $('account').replaceChildren();if(email)$('account').append(node('span','',email));
  const button=node('button','text-button',token?'退出登录 ↗':'登录 / 注册 ↗');
  button.onclick=async()=>{if(!token)return showAuth();button.disabled=true;parseController?.abort();downloadController?.abort();try{await api('logout',{});clearSession();$('status').textContent='已退出登录';}catch(e){button.disabled=false;$('status').textContent='退出失败，请重试：'+e.message;}};
  $('account').append(button);
}
$('close-auth').onclick=()=>$('auth-dialog').close();
$('switch-auth').onclick=()=>{registering=!registering;$('auth-title').textContent=registering?'创建你的账号':'登录拾影';$('auth-submit').textContent=registering?'注册并登录 ↗':'登录 ↗';$('password').autocomplete=registering?'new-password':'current-password';$('switch-auth').textContent=registering?'已有账号？返回登录':'还没有账号？立即注册';$('auth-error').textContent='';};
$('auth-form').onsubmit=async event=>{
  event.preventDefault();$('auth-submit').disabled=true;$('auth-error').textContent='';
  try{if(new TextEncoder().encode($('password').value).length>72)throw new Error('密码不能超过 72 字节');const data=await api(registering?'register':'login',{email:$('email').value,password:$('password').value});sessionVersion++;token=data.token;sessionStore.setItem(sessionKey,token);renderAccount(data.email);$('password').value='';$('auth-dialog').close();$('status').textContent='登录成功，可以开始解析了';}
  catch(e){$('auth-error').textContent=e.message;}finally{$('auth-submit').disabled=false;}
};
function mode(home){$('home-form').hidden=!home;$('parse-form').hidden=home;$('tab-home').setAttribute('aria-selected',String(home));$('tab-single').setAttribute('aria-selected',String(!home));$('nav-home').classList.toggle('active',home);$('nav-single').classList.toggle('active',!home);if(home&&token)platformStatus();}
async function platformStatus(){if(!token)return;const version=sessionVersion;try{const state=await api('platform/douyin/status');if(version!==sessionVersion)return;const labels={connected:'抖音已登录 · 可获取主页',opening:'正在打开独立登录窗口…',waiting:'请在抖音窗口中完成登录',disconnected:'抖音尚未连接',unavailable:state.msg,error:state.msg};$('douyin-state').textContent=labels[state.state]||state.msg||'抖音尚未连接';$('douyin-disconnect').hidden=!['connected','waiting','opening'].includes(state.state);if(['connected','error','unavailable','disconnected'].includes(state.state)){clearInterval(platformTimer);platformTimer=undefined;}}catch(e){$('douyin-state').textContent=e.message;clearInterval(platformTimer);platformTimer=undefined;}}
$('douyin-login').onclick=async()=>{if(!token)return showAuth();$('douyin-login').disabled=true;try{await api('platform/douyin/login',{});$('douyin-state').textContent='请在独立的抖音窗口中完成登录';clearInterval(platformTimer);platformTimer=setInterval(platformStatus,2500);await platformStatus();}catch(e){$('douyin-state').textContent=e.message;}finally{$('douyin-login').disabled=false;}};
$('douyin-disconnect').onclick=async()=>{try{await api('platform/douyin/disconnect',{});await platformStatus();}catch(e){$('douyin-state').textContent=e.message;}};
$('tab-home').onclick=()=>mode(true);$('tab-single').onclick=()=>mode(false);$('nav-home').onclick=()=>mode(true);$('nav-single').onclick=()=>mode(false);
async function parse(event,home){
  event.preventDefault();if(!token)return showAuth();if(busy||downloadController)return;$('status').textContent=home?'正在获取主页作品，请稍候…':'正在解析作品，请稍候…';busy=true;const version=sessionVersion;
  const button=$(home?'home-button':'parse-button');button.disabled=true;parseController=new AbortController();const controller=parseController;const timer=setTimeout(()=>controller.abort('timeout'),95000);
  const payload=home?{url:$('home-url').value,count:Number($('home-count').value)}:{url:$('share').value};
  const key=(payload.url.match(/https?:\/\/[^\s<>"']+/i)?.[0]||payload.url).replace(/[，。；,.;]+$/u,'').trim()+'|'+$('parse-quality').value;
  const cached=!home&&parseCache?.key===key&&parseCache.version===version&&parseCache.until>Date.now();
  try{const result=cached?parseCache.result:await api(home?'home':'parse',payload,controller.signal);if(version!==sessionVersion||!token)return;if(Number(result.code)!==200)throw new Error(result.msg||'解析失败，请检查链接');renderResults(home?result.data:[result.data],home,result.pagination);if(!home&&!cached)parseCache={key,version,result,until:Date.now()+120000};$('status').textContent=home?'主页作品已获取，可勾选批量下载':cached?'已复用最近解析结果，可直接下载':'解析完成，可选择需要保存的素材';}
  catch(e){if(version===sessionVersion)$('status').textContent=controller.signal.reason==='timeout'?'请求超时，请稍后重试':controller.signal.aborted?'解析已取消':e.message;}
  finally{clearTimeout(timer);busy=false;parseController=undefined;button.disabled=false;}
}
$('parse-form').onsubmit=e=>parse(e,false);$('home-form').onsubmit=e=>parse(e,true);
document.addEventListener('shiying:open',async()=>{
  $('share').value='';if(busy||downloadController)return;window.ShiyingApp?.show('parse');
  if(!window.ShiyingDownloads?.autoClipboardEnabled?.())return;
  const text=window.ShiyingDownloads.clipboardText(),url=window.ShiyingDeviceParser?.shareUrl(text);if(!url)return;
  $('share').value=url;if(!token&&!deviceMode){$('status').textContent='已填入剪贴板链接，请先登录后解析';return;}
  await parse({preventDefault(){}},false);
});
$('clear-share').onclick=()=>{$('share').value='';$('share').dispatchEvent(new Event('input',{bubbles:true}));$('share').focus();};
const kinds={video:'视频',image:'原图',live:'实况视频',music:'背景音乐',cover:'封面'};
$('parse-quality').onchange=()=>{parseCache=undefined;};
function updateSelection(){
  $('result-meta').textContent=`${files.length} 个素材 · 已选择 ${selected.size} 个`;
  $('download-selected').textContent=`下载所选 ZIP (${selected.size})`;$('download-selected').disabled=!selected.size||!!downloadController;
  $('download-individual').textContent=`逐个下载 (${selected.size})`;$('download-individual').disabled=!selected.size||!!downloadController;
  document.querySelectorAll('input[data-file-id]').forEach(input=>{input.checked=selected.has(input.dataset.fileId);});
  document.querySelectorAll('input[data-work]').forEach(input=>{const group=files.filter(f=>f.work===Number(input.dataset.work)&&['video','image','live','motion'].includes(f.kind));input.checked=group.length>0&&group.every(f=>selected.has(f.id));input.indeterminate=group.some(f=>selected.has(f.id))&&!input.checked;});
  document.querySelectorAll('.media-card').forEach(card=>card.classList.toggle('is-selected',selected.has(card.querySelector('[data-file-id]')?.dataset.fileId)));
  document.querySelectorAll('.work-card').forEach(card=>{const check=card.querySelector('input[data-work]');if(check){card.classList.toggle('is-selected',check.checked);card.classList.toggle('is-partial',check.indeterminate);}});
  document.dispatchEvent(new Event('shiying:selection'));
}
async function saveBlob(blob,name,signal){if(window.ShiyingDownloads?.save)return await window.ShiyingDownloads.save(blob,name,signal);const url=URL.createObjectURL(blob);const a=node('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
async function download(items,zip){
  if($('result-auto-skip')?.checked){items=items.filter(file=>!downloadedUrls.has(mediaKey(file)));if(!items.length){$('status').textContent='所选素材在本次会话中已下载；如需再次下载，请取消“跳过已下载”。';return;}}
  if(downloadController||busy)return;if(!token)return showAuth();if(!items.length||items.length>100){$('status').textContent='每次请选择 1–100 个文件';return;}
    const version=sessionVersion;downloadController=new AbortController();const controller=downloadController;const entries=[],failed=[];failedDownloads=[];let savedCount=0,directory;
  $('download-progress').hidden=false;updateSelection();
  let errorDetails=$('download-errors');if(!errorDetails){errorDetails=node('details','field-note');errorDetails.id='download-errors';$('download-progress').after(errorDetails);}errorDetails.hidden=true;errorDetails.replaceChildren();
  try{
    if(window.ShiyingDownloads?.download){const message=await window.ShiyingDownloads.download(items,zip,token,controller.signal);if(version===sessionVersion&&!controller.signal.aborted){$('status').textContent=message;if(message?.includes('失败')){parseCache=undefined;failedDownloads=items.filter(file=>!downloadedUrls.has(mediaKey(file)));}else items.forEach(rememberDownload);}return;}
    if(!zip&&items.length>1){
      if(window.ShiyingDownloads?.beginBatch)await window.ShiyingDownloads.beginBatch(controller.signal);
      else if(window.showDirectoryPicker)directory=await window.showDirectoryPicker({mode:'readwrite',id:'shiying-materials'});
      else $('status').textContent='正在逐个保存；如果浏览器询问，请允许本站下载多个文件。';
    }
    // Keep at most three image requests in flight; save in selection order.
    const parallel=items.every(file=>['image','cover'].includes(file.kind))?3:1,pending=new Map();
    const fetchFile=i=>{if(i<items.length)pending.set(i,api('download',{id:items[i].id},controller.signal,true).then(blob=>({blob}),error=>({error})));};
    for(let i=0;i<Math.min(parallel,items.length);i++)fetchFile(i);
    for(let i=0;i<items.length;i++){
      if(controller.signal.aborted)throw new Error('下载已取消');$('download-label').textContent=`正在下载 ${i+1} / ${items.length} · ${items[i].name}`;
      try{const result=await pending.get(i);pending.delete(i);if(result.error)throw result.error;const blob=result.blob;if(version!==sessionVersion||!token)return;
        if(zip)entries.push({name:items[i].name,blob});
        else{if(directory){const handle=await directory.getFileHandle(items[i].name,{create:true});const stream=await handle.createWritable();await stream.write(blob);await stream.close();}else await saveBlob(blob,items[i].name,controller.signal);savedCount++;rememberDownload(items[i]);}
      }
      catch(e){parseCache=undefined;if(controller.signal.aborted||!token||e.name==='AbortError'||e.message==='已取消保存')throw e;failedDownloads.push(items[i]);failed.push(items[i].name+'：'+e.message);}
      fetchFile(i+parallel);
    }
    if(version!==sessionVersion||!token)return;if(zip?!entries.length:!savedCount)throw new Error(failed[0]||'没有可下载的文件');
    if(zip){if(failed.length)entries.push({name:'下载失败清单.txt',blob:new Blob([failed.join('\n')],{type:'text/plain;charset=utf-8'})});$('download-label').textContent='正在生成 ZIP…';const blob=await window.DownloadZip.create(entries);if(controller.signal.aborted||version!==sessionVersion)return;await saveBlob(blob,'拾影素材_'+new Date().toISOString().slice(0,10)+'.zip',controller.signal);items.filter(file=>!failedDownloads.includes(file)).forEach(rememberDownload);}
    $('status').textContent=`已保存 ${zip?entries.length-(failed.length?1:0):savedCount} 个文件`+(failed.length?`；${failed.length} 个失败`+(zip?'，详情见 ZIP 内清单':'，请稍后重试'):'');
  }catch(e){parseCache=undefined;if(version===sessionVersion){if(window.ShiyingDownloads?.download&&!controller.signal.aborted)failedDownloads=items.filter(file=>!downloadedUrls.has(mediaKey(file)));$('status').textContent=(controller.signal.aborted||e.name==='AbortError'?'下载已取消':e.message)+(savedCount?`，已保存 ${savedCount} 个文件`:'');}}
  finally{if(failedDownloads.length){errorDetails.hidden=false;errorDetails.append(node('summary','',`${failedDownloads.length} 个文件下载失败，点击查看原因`));const list=node('ul');(failed.length?failed:failedDownloads.map(file=>file.name+'：'+$('status').textContent)).forEach(message=>list.append(node('li','',message)));errorDetails.append(list);}controller.abort();window.ShiyingDownloads?.endBatch?.();downloadController=undefined;$('download-progress').hidden=true;updateSelection();document.dispatchEvent(new Event('shiying:downloads'));}
}
$('cancel-download').onclick=()=>downloadController?.abort();$('download-selected').onclick=()=>download(files.filter(f=>selected.has(f.id)),true);
$('download-individual').onclick=()=>download(files.filter(f=>selected.has(f.id)),false);
$('select-all').onclick=()=>{files.forEach(f=>selected.add(f.id));updateSelection();};$('select-none').onclick=()=>{selected.clear();updateSelection();};
function showImage(file){previewFiles=files.filter(f=>['image','cover'].includes(f.kind));previewIndex=previewFiles.findIndex(f=>f.id===file.id);refreshImage();if(!$('image-preview').open)$('image-preview').showModal();}
function refreshImage(){const file=previewFiles[previewIndex];if(!file)return;$('preview-image').src=safeUrl(file.url);$('preview-image').alt=file.name;$('preview-count').textContent=`${previewIndex+1} / ${previewFiles.length}`;$('preview-prev').disabled=previewIndex===0;$('preview-next').disabled=previewIndex===previewFiles.length-1;}
$('preview-close').onclick=()=>$('image-preview').close();$('preview-prev').onclick=()=>{if(previewIndex>0){previewIndex--;refreshImage();}};$('preview-next').onclick=()=>{if(previewIndex<previewFiles.length-1){previewIndex++;refreshImage();}};$('preview-download').onclick=()=>download([previewFiles[previewIndex]],false);
$('image-preview').onkeydown=e=>{if(e.key==='ArrowLeft')$('preview-prev').click();if(e.key==='ArrowRight')$('preview-next').click();};
let touchX;$('preview-image').addEventListener('touchstart',e=>{touchX=e.changedTouches[0].clientX;},{passive:true});$('preview-image').addEventListener('touchend',e=>{if(touchX===undefined)return;const dx=e.changedTouches[0].clientX-touchX;if(Math.abs(dx)>45)$(dx<0?'preview-next':'preview-prev').click();touchX=undefined;},{passive:true});
function fileCard(file){
  const card=node('article','media-card');card.dataset.kind=file.kind;const top=node('div','media-preview');const src=safeUrl(file.url);
  if((['video','live'].includes(file.kind)||file.kind==='motion')&&src){const video=node('video');video.src=file.kind==='motion'?safeUrl(file.motionVideo.url):src;video.controls=true;video.preload='none';const poster=file.kind==='motion'?src:safeUrl(file.cover);if(poster)video.poster=poster;top.append(video);}
  else if(file.kind==='music'){const audio=node('audio');audio.controls=true;audio.preload='none';audio.src=src;top.append(node('span','audio-mark','♫'),audio);}
  else if(src){const link=node('button','image-open');link.type='button';link.setAttribute('aria-label','选择或预览 '+file.name);link.onclick=e=>tapToSelect?chooseFile(file,!selected.has(file.id),e.shiftKey):showImage(file);const img=node('img');img.src=src;img.alt=file.name;img.loading='lazy';img.referrerPolicy='no-referrer';link.append(img);top.append(link);}
  const choose=node('label','file-choice');const input=node('input');input.type='checkbox';input.dataset.fileId=file.id;input.setAttribute('aria-label','选择 '+file.name);input.onclick=e=>chooseFile(file,input.checked,e.shiftKey);input.onchange=()=>{input.checked?selected.add(file.id):selected.delete(file.id);updateSelection();};choose.append(input,node('span','',kinds[file.kind]||'素材'));top.append(choose);card.append(top);
  const bottom=node('div','media-bottom');const name=node('span','file-name',file.name);name.title=file.name;const button=node('button','secondary','下载 ↓');button.onclick=()=>download([file],false);bottom.append(name);
  if(['image','cover'].includes(file.kind)){const preview=node('button','secondary media-preview-button','预览');preview.type='button';preview.onclick=()=>showImage(file);bottom.append(preview);}bottom.append(button);card.append(bottom);
  card.onclick=e=>{if(!e.target.closest('button,a,input,label,video,audio'))chooseFile(file,!selected.has(file.id),e.shiftKey);};return card;
}
function groupMotionPhotos(assets,pairs){
  if(!window.ShiyingDownloads?.motionPhotos||!Array.isArray(pairs))return assets;
  const byImage=new Map(assets.filter(file=>file.kind==='image').map(file=>[file.url,file]));
  const byVideo=new Map(assets.filter(file=>file.kind==='live').map(file=>[file.url,file]));
  const replacements=new Map(),usedVideos=new Set();
  for(const pair of pairs){
    const image=byImage.get(pair.image),video=byVideo.get(pair.video);
    if(!image||!video||replacements.has(image.id))continue;
    replacements.set(image.id,{...image,kind:'motion',name:image.name.replace(/\.[^.]+$/,'.jpg'),motionVideo:{id:video.id,url:video.url}});
    usedVideos.add(video.id);
  }
  return assets.filter(file=>!usedVideos.has(file.id)).map(file=>replacements.get(file.id)||file);
}
function renderResults(items,home,pagination){
  if(!Array.isArray(items))throw new Error('接口未返回有效作品列表');files=[];selected.clear();$('works').replaceChildren();$('result-title').textContent=home?`主页作品 · ${items.length} 条`:'作品素材';$('works').className=home?'home-works':'';
  items.forEach((item,index)=>{
    if(!item||typeof item!=='object')return;const assets=groupMotionPhotos((Array.isArray(item.downloads)?item.downloads:[]).filter(f=>/^[a-f0-9]{32}$/.test(f.id)&&safeUrl(f.url)).map(f=>({...f,work:index,cover:item.cover})),item.live_photo);files.push(...assets);assets.filter(f=>['video','image','live','motion'].includes(f.kind)).forEach(f=>selected.add(f.id));
    const section=node('article','work-card');const heading=node('div','work-heading');const title=node('h3','',item.title||item.desc||'未命名作品');heading.append(title,node('span','type-tag',item.type==='video'?'视频':item.type==='live'?'实况':'图集'));section.append(heading);
    const meta=node('p','work-meta',[item.author?.name,item.quality==='original'?'平台原画':item.quality,item.duration?item.duration+' 秒':'',`${assets.length} 个素材`].filter(Boolean).join(' · '));section.append(meta);
    if(home){const controls=node('div','work-actions');const label=node('label','');const checkbox=node('input');checkbox.type='checkbox';checkbox.dataset.work=String(index);checkbox.onchange=()=>{assets.filter(f=>['video','image','live','motion'].includes(f.kind)).forEach(f=>checkbox.checked?selected.add(f.id):selected.delete(f.id));updateSelection();};label.append(checkbox,document.createTextNode(' 选择整条作品'));const all=node('button','secondary','下载此作品');all.onclick=()=>download(assets.filter(f=>['video','image','live','motion'].includes(f.kind)),assets.length!==1);controls.append(label,all);section.append(controls);if(safeUrl(item.cover)){const cover=node('img','work-cover');cover.src=safeUrl(item.cover);cover.alt=item.title||'作品封面';cover.loading='lazy';cover.referrerPolicy='no-referrer';section.append(cover);}section.onclick=e=>{if(!e.target.closest('button,a,input,label,video,audio,details,.media-card'))checkbox.click();};}
    const grid=node('div','media-grid');assets.forEach(f=>grid.append(fileCard(f)));
    if(home){const details=node('details','work-details');details.append(node('summary','',`展开 ${assets.length} 个素材`),grid);section.append(details);}else section.append(grid);
    if(!assets.length)section.append(node('p','field-note','此作品未返回可下载素材，可能已失效或受到平台限制。'));$('works').append(section);
  });
  if(!items.length)$('works').append(node('p','empty-result','没有找到公开作品，请检查主页和 Cookie。'));
  if(home&&pagination?.has_more)$('works').append(node('p','field-note','主页还有更多作品。本次已返回所选数量，可调整获取数量后重试。'));
  $('result').hidden=false;updateSelection();document.dispatchEvent(new Event('shiying:results'));if(window.ShiyingApp)window.ShiyingApp.show('materials');else $('result').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
}
renderAccount();api('health').then(d=>{$('parse-quality-setting').hidden=!d.features?.fastParse||deviceMode;$('connection').textContent=(deviceMode?'手机解析已就绪':'服务已连接')+' · 支持抖音 / 快手 / 小红书'+(d.platformWarnings?.xiaohongshu?'。'+d.platformWarnings.xiaohongshu:'');if(d.platformWarnings?.xiaohongshu)document.querySelector('[data-platform="xiaohongshu"]').title=d.platformWarnings.xiaohongshu;if(d.features?.home){document.querySelector('.mode-tabs').hidden=false;$('nav-home').hidden=false;}}).catch(()=>{$('connection').textContent='后端暂时无法连接，请检查服务状态';});
if(token&&!deviceMode){const version=sessionVersion;api('me').then(d=>{if(version===sessionVersion)renderAccount(d.email);}).catch(e=>{if(version===sessionVersion)$('status').textContent=e.message;});}
