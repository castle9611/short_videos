// Kept separate so the existing parser and Android download bridge remain reusable.
(()=>{
  const nativeLibrary=!!window.ShiyingAndroid?.libraryRequest;
  const host=document.createElement('section');host.className='parser-card library-panel';host.hidden=true;
  host.innerHTML=`<div class="card-heading"><h2>我的喜欢与收藏</h2><span class="badge">本机登录</span></div>
  <div class="library-controls"><label>平台 <select id="library-platform"><option value="douyin">抖音</option><option value="kuaishou">快手</option><option value="xiaohongshu">小红书</option></select></label>
  <label>列表 <select id="library-list"><option value="likes">喜欢 / 赞过</option><option value="collections">收藏</option></select></label>
  <button type="button" class="secondary" id="library-open">打开平台 / 登录</button><button type="button" class="secondary" id="library-disconnect">断开平台</button><button type="button" class="primary" id="library-read">读取当前列表</button></div>
  <p class="field-note">在独立平台窗口登录，进入自己的主页并点击对应的喜欢或收藏标签。读取当前已加载内容；向下滚动后再次读取会合并去重。平台不提供网页列表时无法读取。</p>
  <div class="library-controls"><label>搜索标题或作者 <input id="library-search" type="search" placeholder="输入关键词"></label></div><div class="library-controls library-selection-bar"><span id="library-count" aria-live="polite"></span><button type="button" class="secondary" id="library-all">全选当前结果</button><button type="button" class="secondary" id="library-invert">反选</button><button type="button" class="secondary" id="library-none">清空选择</button><button type="button" class="primary" id="library-prepare">解析所选作品</button><button type="button" class="secondary" id="library-cancel" hidden>停止解析</button><button type="button" class="secondary" id="library-retry" hidden>重试失败项</button></div>
  <p id="library-status" role="status" aria-live="polite"></p><div id="library-items" class="library-grid"></div>`;
  $('parser').after(host);
  const filters=node('div','library-controls');
  filters.innerHTML=`<label>搜索标题 / 作者 <input id="result-search" type="search"></label><label>内容类型 <select id="result-kind"><option value="">全部</option><option value="video">视频</option><option value="image">图片</option><option value="live">实况</option><option value="music">音乐</option><option value="cover">封面</option></select></label><label>下载状态 <select id="result-downloaded"><option value="">全部</option><option value="no">本次会话未下载</option><option value="yes">本次会话已下载</option></select></label><button type="button" class="secondary" id="result-select">勾选筛选结果</button><button type="button" class="secondary" id="result-skip">取消已下载项</button><button type="button" class="secondary" id="result-retry" hidden>重试失败下载</button>`;
  $('works').before(filters);
  const skipLabel=node('label','');const skip=node('input');skip.type='checkbox';skip.id='result-auto-skip';skip.checked=true;skipLabel.append(skip,document.createTextNode('跳过本次会话已下载素材'));filters.append(skipLabel);
  skipLabel.className='skip-downloaded';
  const tap=node('button','secondary','点图勾选：开');tap.type='button';tap.id='result-tap-select';tap.setAttribute('aria-pressed','true');tap.onclick=()=>{tapToSelect=!tapToSelect;tap.setAttribute('aria-pressed',String(tapToSelect));tap.textContent='点图勾选：'+(tapToSelect?'开':'关');};filters.append(tap);
  const invert=node('button','secondary','反选当前结果');invert.type='button';invert.id='result-invert';invert.onclick=()=>{visibleFiles().forEach(id=>selected.has(id)?selected.delete(id):selected.add(id));updateSelection();};filters.append(invert);
  $('select-all').textContent='全选当前结果';$('select-all').onclick=()=>{visibleFiles().forEach(id=>selected.add(id));updateSelection();};
  const dock=node('div','selection-dock');dock.innerHTML=`<span id="selection-count" aria-live="polite"></span><button type="button" class="secondary" id="selection-clear">清空</button><button type="button" class="secondary" id="selection-zip">打包 ZIP</button><button type="button" class="primary" id="selection-save">下载所选</button>`;$('result').append(dock);
  $('selection-clear').onclick=()=>$('select-none').click();$('selection-zip').onclick=()=>$('download-selected').click();$('selection-save').onclick=()=>$('download-individual').click();
  function syncDock(){const ids=visibleFiles(),hidden=[...selected].filter(id=>!ids.includes(id)).length;$('selection-count').textContent=`已选 ${selected.size} 项`+(hidden?` · 筛选外 ${hidden} 项`:'');for(const id of ['selection-save','selection-zip'])$(id).disabled=!selected.size||!!downloadController||busy;$('selection-clear').disabled=!!downloadController||busy;dock.hidden=!files.length;}
  document.addEventListener('shiying:selection',syncDock);document.addEventListener('shiying:page',syncDock);
  function filterResults(){
    const query=$('result-search').value.trim().toLowerCase(),kind=$('result-kind').value,state=$('result-downloaded').value;
    document.querySelectorAll('#works>.work-card').forEach((card,index)=>{
      const matches=card.textContent.toLowerCase().includes(query);let count=0;
      card.querySelectorAll('.media-card').forEach(el=>{const file=files.find(f=>f.id===el.querySelector('[data-file-id]')?.dataset.fileId);const saved=file&&downloadedUrls.has(mediaKey(file));el.hidden=!matches||!!kind&&file?.kind!==kind||state==='yes'&&!saved||state==='no'&&saved;if(!el.hidden)count++;});card.hidden=!count;
    });
    $('result-retry').hidden=!failedDownloads.length;
    syncDock();
  }
  ['result-search','result-kind','result-downloaded'].forEach(id=>$(id).addEventListener('input',filterResults));
  document.addEventListener('shiying:results',filterResults);document.addEventListener('shiying:downloads',filterResults);
  $('result-select').onclick=()=>{document.querySelectorAll('#works>.work-card:not([hidden]) .media-card:not([hidden]) [data-file-id]').forEach(el=>selected.add(el.dataset.fileId));updateSelection();};
  $('result-skip').onclick=()=>{files.filter(file=>downloadedUrls.has(mediaKey(file))).forEach(file=>selected.delete(file.id));updateSelection();};
  $('result-retry').onclick=()=>download([...failedDownloads],false);
  let items=[],chosen=new Set(),scope='',controller,failures=[],failedScope='',lastChosen='';
  const resolved=new Map();
  const key=()=>$('library-platform').value+':'+$('library-list').value;
  const message=text=>$('library-status').textContent=text;
  const visible=()=>items.filter(item=>(item.title+' '+item.author).toLowerCase().includes($('library-search').value.trim().toLowerCase()));
  function render(){
    const grid=$('library-items');grid.replaceChildren();
    for(const item of visible()){
      const card=node('article','work-card'),label=node('label','library-choice'),check=node('input');check.type='checkbox';check.checked=chosen.has(item.url);check.disabled=!!controller;
      const choose=(checked,range=false)=>{const urls=visible().map(item=>item.url),from=urls.indexOf(lastChosen),to=urls.indexOf(item.url);const targets=range&&from>=0?urls.slice(Math.min(from,to),Math.max(from,to)+1):[item.url];targets.forEach(url=>checked?chosen.add(url):chosen.delete(url));lastChosen=item.url;count();};
      check.onclick=e=>choose(check.checked,e.shiftKey);check.onchange=()=>choose(check.checked);label.append(check,document.createTextNode(item.title||'未命名作品'));card.append(label);card.dataset.libraryUrl=item.url;card.tabIndex=0;card.setAttribute('role','group');card.setAttribute('aria-label','选择作品 '+(item.title||'未命名作品'));
      card.onclick=e=>{if(!controller&&!e.target.closest('a,button,input,label'))choose(!chosen.has(item.url),e.shiftKey);};card.onkeydown=e=>{if(!controller&&e.target===card&&[' ','Enter'].includes(e.key)){e.preventDefault();choose(!chosen.has(item.url),e.shiftKey);}};
      if(safeUrl(item.cover)){const img=node('img','work-cover');img.src=safeUrl(item.cover);img.alt=item.title;img.loading='lazy';img.referrerPolicy='no-referrer';card.append(img);}
      card.append(node('p','work-meta',item.author||'作者信息未提供'));
      const link=node('a','text-button','在平台查看完整内容 ↗');link.href=item.url;link.target='_blank';link.rel='noopener noreferrer';card.append(link);grid.append(card);
    }
    count();
  }
  function count(){const shown=visible();$('library-count').textContent=`当前 ${shown.length} / ${items.length} 条 · 已选 ${chosen.size} 条`;$('library-prepare').textContent=`解析所选 (${chosen.size})`;$('library-prepare').disabled=!!controller||!chosen.size;document.querySelectorAll('[data-library-url]').forEach(card=>{const checked=chosen.has(card.dataset.libraryUrl);card.classList.toggle('is-selected',checked);card.querySelector('input').checked=checked;});}
  function reset(){controller?.abort();items=[];chosen.clear();scope=key();failures=[];$('library-retry').hidden=true;message('打开平台并进入自己的对应列表后读取。');render();}
  $('library-platform').onchange=reset;$('library-list').onchange=reset;$('library-search').oninput=render;
  $('library-all').onclick=()=>{visible().forEach(item=>chosen.add(item.url));render();};$('library-none').onclick=()=>{chosen.clear();render();};
  $('library-invert').onclick=()=>{visible().forEach(item=>chosen.has(item.url)?chosen.delete(item.url):chosen.add(item.url));render();};
  async function action(name){if(!token&&!nativeLibrary)return showAuth();return api('platform/'+$('library-platform').value+'/'+name,{list:$('library-list').value},AbortSignal.timeout(600000));}
  function mergeList(result,current,version){if(!result||current!==key()||version!==sessionVersion)return;if(scope!==current){items=[];chosen.clear();scope=current;}for(const item of result.items||[]){if(!safeUrl(item.url)||items.some(old=>old.url.split('?')[0]===item.url.split('?')[0]))continue;items.push(item);}render();message(`${result.msg||''} 当前共 ${items.length} 条。`);}
  $('library-open').onclick=async()=>{const current=key(),version=sessionVersion,button=$('library-open');button.disabled=true;try{const state=await action('open');if(state&&current===key()&&version===sessionVersion){if(Array.isArray(state.items))mergeList(state,current,version);else message(state.msg||'平台窗口正在打开，请完成登录后进入自己的喜欢或收藏列表。');}}catch(e){message(e.message);}finally{button.disabled=false;}};
  $('library-disconnect').onclick=async()=>{try{const state=await action('disconnect');if(state){reset();message('已断开平台，请重新登录后读取。');}}catch(e){message(e.message);}};
  $('library-read').onclick=async()=>{
    if(controller)return;const current=key(),version=sessionVersion,button=$('library-read');button.disabled=true;
    try{const result=await action('library');mergeList(result,current,version);
    }catch(e){message(e.message);}finally{button.disabled=false;}
  };
  async function prepare(urls){
    if(!token)return showAuth();if(busy||downloadController||controller)return message('请等待当前解析或下载结束。');
    if(urls.length>54)return message('每批最多解析 54 条，请减少勾选。');
    const version=sessionVersion,current=key(),results=[];failures=[];failedScope=current;controller=new AbortController();const signal=controller.signal;busy=true;
    $('library-cancel').hidden=false;$('library-retry').hidden=true;
    host.querySelectorAll('button,select,input').forEach(el=>el.disabled=el.id!=='library-cancel');
    try{
      let next=0,completed=0;
      const worker=async()=>{while(next<urls.length&&!signal.aborted&&version===sessionVersion&&current===key()){
        const i=next++,cacheKey=version+':'+$('parse-quality')?.value+':'+urls[i];message(`三路解析 · 已完成 ${completed} / ${urls.length}，失败 ${failures.length}`);
        try{const cached=resolved.get(cacheKey);const result=cached?.until>Date.now()?cached.result:await api('parse',{url:urls[i]},signal);if(Number(result.code)!==200||!result.data)throw new Error(result.msg||'解析失败');results[i]=result.data;resolved.set(cacheKey,{result,until:Date.now()+120000});if(resolved.size>100)resolved.delete(resolved.keys().next().value);}
        catch(e){if(signal.aborted||version!==sessionVersion)break;failures.push({url:urls[i],error:e.message});}
        completed++;
      }};
      await Promise.all(Array.from({length:Math.min(3,urls.length)},worker));
      const parsed=results.filter(Boolean);
      if(version!==sessionVersion||current!==key())return;
      if(parsed.length){renderResults(parsed,true);updateSelection();$('result-title').textContent=`所选列表作品 · ${parsed.length} 条`;}
      message(`${signal.aborted?'已停止。':''}已解析 ${parsed.length} 条；失败 ${failures.length} 条。请在下方预览素材并勾选下载。`+(failures.length?' '+failures.map(f=>f.error).slice(0,3).join('；'):''));
      $('library-retry').hidden=!failures.length;
    }finally{busy=false;controller=undefined;host.querySelectorAll('button,select,input').forEach(el=>el.disabled=false);$('library-cancel').hidden=true;render();syncDock();}
  }
  $('library-prepare').onclick=()=>prepare([...chosen]);$('library-retry').onclick=()=>{if(failedScope===key())prepare(failures.map(f=>f.url));};$('library-cancel').onclick=()=>controller?.abort();
  const originalClear=clearSession;clearSession=function(){controller?.abort();resolved.clear();originalClear();reset();};
  if(nativeLibrary){host.querySelector('.badge').textContent='手机本机登录';host.querySelector('.field-note').textContent='在手机内的平台窗口登录，打开自己的喜欢 / 赞过或收藏标签，点击窗口顶部“读取列表”返回。再次打开并向下滚动后读取，可继续合并。平台不提供网页列表时无法读取。';$('library-read').textContent='打开列表 / 继续读取';}
  api('health').then(data=>{host.hidden=!nativeLibrary&&!data.features?.library;if(window.ShiyingApp&&host.hidden){const guide=node('section','parser-card library-guide');guide.append(node('h2','','管理喜欢与收藏'),node('p','field-note','当前安装包不支持本机列表登录，请安装新版，或连接电脑服务。'));const setup=node('button','secondary','设置电脑服务');setup.type='button';setup.onclick=()=>window.ShiyingApp.show('settings');guide.append(setup);host.after(guide);}}).catch(()=>{});
})();
