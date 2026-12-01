export const platforms={douyin:{url:'https://www.douyin.com/',domain:'douyin.com'},kuaishou:{url:'https://www.kuaishou.com/',domain:'kuaishou.com'},xiaohongshu:{url:'https://www.xiaohongshu.com/',domain:'xiaohongshu.com'}};

// Read only the list the user explicitly opened; never switch to a guessed private API.
export function collectLibrary({platform,list}){
    const patterns={douyin:/^\/(video|note)\/\d+/,kuaishou:/^\/(short-video|photo)\/[\w-]+/,xiaohongshu:/^\/(explore|discovery\/item)\/[a-f\d]+/i};
    const expected=list==='likes'?/喜欢|赞过|点赞/:/收藏/;
    const active=[...document.querySelectorAll('[aria-selected="true"], [data-state="active"], [class*="active"], [class*="selected"]')].find(el=>expected.test(el.textContent.trim())&&el.textContent.trim().length<30);
    if(!active)return {items:[],msg:'请在平台窗口打开自己的个人主页，并点击对应的喜欢/赞过或收藏标签后再读取。'};
    const items=new Map();
    for(const a of document.querySelectorAll('a[href]')){
      let u;try{u=new URL(a.href);}catch{continue;}
      if(u.origin!==location.origin||!patterns[platform].test(u.pathname))continue;
      const key=u.origin+u.pathname;if(items.has(key))continue;
      const card=a.closest('article,li,[class*="card"],[class*="item"]')||a;
      const image=card.querySelector('img');
      items.set(key,{url:u.href,title:(image?.alt||a.textContent||card.textContent||'未命名作品').trim().slice(0,300),cover:image?.currentSrc||image?.src||'',author:(card.querySelector('[class*="author"],[class*="nickname"]')?.textContent||'').trim().slice(0,100)});
      if(items.size>=200)break;
    }
    return {items:[...items.values()],msg:items.size?'已读取当前页面已加载内容；在平台窗口向下滚动后再次读取可继续合并。':'当前列表未发现作品，请确认已登录、列表可见并已加载。'};
}

export async function readLibrary(page,platform,list){
  return page.evaluate(collectLibrary,{platform,list});
}
