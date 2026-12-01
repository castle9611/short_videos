package cn.shiying.studio;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;

/** Official platform browsing only. This WebView has no native JavaScript bridge. */
public final class PlatformLibraryActivity extends Activity {
    private WebView browser;
    private String platform,list,reader;
    private TextView status;
    private Button read;
    private String mobileAgent;
    private boolean desktop=true;
    static boolean validPlatform(String value){return "douyin".equals(value)||"kuaishou".equals(value)||"xiaohongshu".equals(value);}
    private static String domain(String platform){return platform+".com";}
    private static SharedPreferences prefs(Context context){return context.getSharedPreferences("platform-library",MODE_PRIVATE);}
    static boolean allowed(String url,String platform){
        if(url==null||!validPlatform(platform))return false;
        Uri uri=Uri.parse(url);String host=uri.getHost(),domain=domain(platform);
        return "https".equals(uri.getScheme())&&(uri.getPort()==-1||uri.getPort()==443)&&uri.getUserInfo()==null&&host!=null&&(host.equals(domain)||host.endsWith("."+domain));
    }
    static void disconnect(Context context,String platform){
        Set<String> urls=new HashSet<>();String domain=domain(platform);urls.add("https://"+domain+"/");urls.add("https://www."+domain+"/");urls.add("https://m."+domain+"/");
        for(String list:new String[]{"likes","collections"}){String last=prefs(context).getString(platform+":"+list,"");if(allowed(last,platform))urls.add(last);prefs(context).edit().remove(platform+":"+list).apply();}
        CookieManager manager=CookieManager.getInstance();
        for(String url:urls){String cookies=manager.getCookie(url);if(cookies!=null)for(String pair:cookies.split(";")){String name=pair.split("=",2)[0].trim();if(!name.matches("[a-zA-Z0-9_.-]+"))continue;manager.setCookie(url,name+"=; Max-Age=0; Path=/");manager.setCookie(url,name+"=; Max-Age=0; Path=/; Domain=."+domain);}Uri uri=Uri.parse(url);WebStorage.getInstance().deleteOrigin("https://"+uri.getHost());}
        manager.flush();
    }
    @SuppressLint("SetJavaScriptEnabled")
    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);platform=getIntent().getStringExtra("platform");list=getIntent().getStringExtra("list");
        if(!validPlatform(platform)||!("likes".equals(list)||"collections".equals(list))){finish();return;}
        try(InputStream in=getAssets().open("web/library-reader.js");ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] buffer=new byte[4096];int n;while((n=in.read(buffer))!=-1)out.write(buffer,0,n);reader=out.toString("UTF-8");}catch(Exception error){Toast.makeText(this,"列表读取组件缺失，请重新安装更新包",Toast.LENGTH_LONG).show();finish();return;}
        LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(Color.WHITE);
        if(android.os.Build.VERSION.SDK_INT>=30)getWindow().setDecorFitsSystemWindows(false);
        root.setOnApplyWindowInsetsListener((view,insets)->{if(android.os.Build.VERSION.SDK_INT>=30){android.graphics.Insets bars=insets.getInsets(android.view.WindowInsets.Type.systemBars()|android.view.WindowInsets.Type.displayCutout()|android.view.WindowInsets.Type.ime());view.setPadding(bars.left,bars.top,bars.right,bars.bottom);}else view.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());return insets;});
        LinearLayout toolbar=new LinearLayout(this);Button close=new Button(this);close.setText("返回");read=new Button(this);read.setText("读取列表");Button mode=new Button(this);mode.setText("电脑版 ✓");
        int toolbarHeight=(int)(56*getResources().getDisplayMetrics().density);toolbar.addView(close,new LinearLayout.LayoutParams(0,toolbarHeight,1));toolbar.addView(mode,new LinearLayout.LayoutParams(0,toolbarHeight,1));toolbar.addView(read,new LinearLayout.LayoutParams(0,toolbarHeight,1));root.addView(toolbar);
        status=new TextView(this);status.setTextSize(13);status.setTextColor(Color.rgb(53,80,120));status.setPadding(16,10,16,10);status.setText("在平台登录，进入自己的"+("likes".equals(list)?"喜欢 / 赞过":"收藏")+"列表，加载作品后点击上方读取。可切换电脑版 / 手机版。");root.addView(status);
        browser=new WebView(this);root.addView(browser,new LinearLayout.LayoutParams(-1,0,1));setContentView(root);
        WebSettings settings=browser.getSettings();settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);settings.setSupportMultipleWindows(false);settings.setJavaScriptCanOpenWindowsAutomatically(false);settings.setBuiltInZoomControls(true);settings.setDisplayZoomControls(false);settings.setUseWideViewPort(true);settings.setLoadWithOverviewMode(true);
        mobileAgent=settings.getUserAgentString();settings.setUserAgentString("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36");
        CookieManager.getInstance().setAcceptCookie(true);
        browser.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){if(!request.isForMainFrame())return false;boolean blocked=!allowed(request.getUrl().toString(),platform);if(blocked)Toast.makeText(PlatformLibraryActivity.this,"请在当前平台网页中完成操作，暂不打开外部应用",Toast.LENGTH_SHORT).show();return blocked;}
            @Override public void onPageFinished(WebView view,String url){if(allowed(url,platform)){prefs(PlatformLibraryActivity.this).edit().putString(platform+":"+list,url).apply();CookieManager.getInstance().flush();}}
        });
        close.setOnClickListener(v->finish());mode.setOnClickListener(v->{desktop=!desktop;settings.setUserAgentString(desktop?"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36":mobileAgent);mode.setText(desktop?"电脑版 ✓":"手机版 ✓");browser.reload();});read.setOnClickListener(v->readList());
        String last=prefs(this).getString(platform+":"+list,"");if(saved==null||browser.restoreState(saved)==null)browser.loadUrl(allowed(last,platform)?last:"https://www."+domain(platform)+"/");
    }
    private void readList(){
        if(!allowed(browser.getUrl(),platform)){status.setText("请先打开对应平台的个人列表");return;}
        read.setEnabled(false);
        String script="JSON.stringify(("+reader+")({platform:"+JSONObject.quote(platform)+",list:"+JSONObject.quote(list)+"}))";
        browser.evaluateJavascript(script,value->{
            read.setEnabled(true);
            try{
                if(!allowed(browser.getUrl(),platform))throw new Exception();
                Object decoded=new JSONTokener(value).nextValue();if(!(decoded instanceof String)||((String)decoded).getBytes(StandardCharsets.UTF_8).length>200000)throw new Exception();
                JSONObject result=new JSONObject((String)decoded);JSONArray items=result.optJSONArray("items");
                if(items==null||items.length()==0){status.setText(result.optString("msg","没有读取到内容，请确认当前列表已加载"));return;}
                if(items.length()>200)throw new Exception();for(int i=0;i<items.length();i++)if(!allowed(items.getJSONObject(i).optString("url"),platform))throw new Exception();
                CookieManager.getInstance().flush();setResult(RESULT_OK,new Intent().putExtra("result",result.toString()));finish();
            }catch(Exception error){status.setText("读取失败，请等待页面加载、确认已进入对应列表后重试。");}
        });
    }
    @Override public void onBackPressed(){if(browser!=null&&browser.canGoBack())browser.goBack();else finish();}
    @Override protected void onSaveInstanceState(Bundle state){if(browser!=null)browser.saveState(state);super.onSaveInstanceState(state);}
    @Override protected void onDestroy(){if(browser!=null){browser.stopLoading();browser.destroy();}super.onDestroy();}
}
