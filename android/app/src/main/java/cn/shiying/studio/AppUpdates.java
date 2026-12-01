package cn.shiying.studio;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.concurrent.atomic.AtomicBoolean;

/** User-initiated release checks; installation stays with Android's normal installer. */
final class AppUpdates {
    static final String RELEASES="https://github.com/castle9611/short_videos/releases/latest";
    private static final String API="https://api.github.com/repos/castle9611/short_videos/releases/latest";
    private static final String DOWNLOAD="https://github.com/castle9611/short_videos/releases/download/";
    private final AtomicBoolean busy=new AtomicBoolean();
    static boolean releaseAsset(String value,String tag){return value!=null&&tag!=null&&tag.matches("[a-zA-Z0-9_.-]+")&&value.startsWith(DOWNLOAD+tag+"/")&&!value.contains("?")&&!value.contains("#");}
    static boolean trusted(URL url){String host=url.getHost();return "https".equals(url.getProtocol())&&url.getUserInfo()==null&&(url.getPort()==-1||url.getPort()==443)&&(host.equals("api.github.com")||host.equals("github.com")||host.equals("release-assets.githubusercontent.com")||host.equals("objects.githubusercontent.com"));}
    private static JSONObject json(String address) throws Exception {
        URL url=new URL(address);
        for(int i=0;i<5;i++){
            if(!trusted(url))throw new Exception("Unexpected update host");
            HttpURLConnection connection=(HttpURLConnection)url.openConnection();
            try{
                connection.setInstanceFollowRedirects(false);connection.setConnectTimeout(8000);connection.setReadTimeout(10000);connection.setRequestProperty("User-Agent","Shiying-Android");connection.setRequestProperty("Accept","application/json");
                int status=connection.getResponseCode();String next=connection.getHeaderField("Location");if(status>=300&&status<400&&next!=null){url=new URL(url,next);continue;}if(status!=200)throw new Exception("Update server HTTP "+status);
                try(InputStream in=connection.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] buffer=new byte[8192];int n;while((n=in.read(buffer))!=-1){if(out.size()+n>512*1024)throw new Exception("Update response too large");out.write(buffer,0,n);}return new JSONObject(out.toString("UTF-8"));}
            }finally{connection.disconnect();}
        }throw new Exception("Too many update redirects");
    }
    private static void open(Activity activity,String url){try{activity.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)));}catch(Exception error){Toast.makeText(activity,"没有可用浏览器，请打开 GitHub 发布页下载",Toast.LENGTH_LONG).show();}}
    void check(Activity activity){
        if(!busy.compareAndSet(false,true)){Toast.makeText(activity,"正在检查更新，请稍候",Toast.LENGTH_SHORT).show();return;}
        Toast.makeText(activity,"正在检查 GitHub 最新版本…",Toast.LENGTH_SHORT).show();
        new Thread(()->{
            try{
                JSONObject release=json(API);String tag=release.getString("tag_name"),manifestUrl=null;JSONArray assets=release.getJSONArray("assets");
                for(int i=0;i<assets.length();i++){JSONObject asset=assets.getJSONObject(i);if("update.json".equals(asset.optString("name")))manifestUrl=asset.getString("browser_download_url");}
                if(!releaseAsset(manifestUrl,tag))throw new Exception("No update manifest");
                PackageInfo installed=activity.getPackageManager().getPackageInfo(activity.getPackageName(),Build.VERSION.SDK_INT>=28?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES);
                Signature signer=Build.VERSION.SDK_INT>=28?installed.signingInfo.getApkContentsSigners()[0]:installed.signatures[0];StringBuilder digest=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(signer.toByteArray()))digest.append(String.format("%02x",b&255));
                JSONObject update=json(manifestUrl);JSONArray variants=update.optJSONArray("variants");if(variants!=null)for(int i=0;i<variants.length();i++){JSONObject candidate=variants.getJSONObject(i);if(digest.toString().equalsIgnoreCase(candidate.optString("signingCertificateSha256"))){update=candidate;break;}}
                if(!digest.toString().equalsIgnoreCase(update.optString("signingCertificateSha256")))throw new Exception("No compatible signing variant");
                String apk=update.getString("apkUrl"),name=update.getString("versionName");long code=update.getLong("versionCode");
                boolean listed=false;for(int i=0;i<assets.length();i++){JSONObject asset=assets.getJSONObject(i);if(asset.optString("name").endsWith(".apk")&&apk.equals(asset.optString("browser_download_url")))listed=true;}
                if(!releaseAsset(apk,tag)||!listed||!update.optString("sha256").matches("[a-fA-F0-9]{64}"))throw new Exception("Invalid update manifest");
                long current=Build.VERSION.SDK_INT>=28?installed.getLongVersionCode():installed.versionCode;
                activity.runOnUiThread(()->{if(activity.isFinishing()||activity.isDestroyed())return;
                    if(code<=current)new AlertDialog.Builder(activity).setTitle("已是最新版本").setMessage("当前版本 "+installed.versionName+" · 构建 "+current).setPositiveButton("确定",null).show();
                    else new AlertDialog.Builder(activity).setTitle("发现新版本 "+name).setMessage("新构建 "+code+"，当前构建 "+current+"。\n\n将通过浏览器下载 GitHub 官方仓库安装包，再按系统提示覆盖安装，保留现有设置。").setNegativeButton("稍后",null).setPositiveButton("下载更新",(dialog,which)->open(activity,apk)).show();
                });
            }catch(Exception error){activity.runOnUiThread(()->{if(!activity.isFinishing()&&!activity.isDestroyed())new AlertDialog.Builder(activity).setTitle("暂时无法检查更新").setMessage("请检查网络连接，或打开 GitHub 发布页手动下载最新版。").setNegativeButton("取消",null).setPositiveButton("打开发布页",(dialog,which)->open(activity,RELEASES)).show();});}
            finally{busy.set(false);}
        },"shiying-updates").start();
    }
}
