# 安卓在线更新

首次安装本次 1.1.5（构建 15）后，在“设置 → 检查更新”检查 GitHub 最新正式发布。新版本由浏览器下载，再按 Android 系统提示覆盖安装；应用不会静默安装或申请安装权限。未安装此版的旧包需要先从发布页手动下载。

发布页：https://github.com/castle9611/short_videos/releases/latest

## 两种现有签名

之前 GitHub 发布包与本地提供的 APK 使用了不同签名。Android 无法跨签名覆盖安装，因此每次发布提供两个兼容包：

- `Shiying-1.1.5.apk`：沿用 GitHub 既有签名，适用于从 GitHub 安装的旧版。
- `Shiying-1.1.5-local.apk`：沿用此前本地签名，适用于本地提供的安装包。

应用检查更新时读取已安装签名指纹，并从 `update.json` 的 `variants` 选择相同签名的包。不匹配的包不会提示自动下载。手动下载时请选择与原安装来源匹配的 APK；同签名覆盖升级会保留应用设置。无需卸载后重装。

## 维护发布

1. 修改 `android/app/build.gradle` 中的版本；每次增加 `versionCode`，即使版本名称不变。
2. 测试后提交并推送源码。创建并推送 `v{versionName}-build{versionCode}` 标签，例如 `v1.1.5-build15`。
3. GitHub Actions 的 Android 工作流安装依赖，分别签名构建两个 APK，验证签名并生成 `update.json` 和 `SHA256SUMS.txt`。
4. 工作流在草稿发布中上传附件，完成后发布并设置为 latest。已经正式发布的同名标签不会覆盖附件；修改代码应使用更高构建号和新标签。

工作流使用仓库加密 Secrets：原有 `ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD` 保持不变；本地兼容签名使用 `ANDROID_LOCAL_KEYSTORE_BASE64`、`ANDROID_LOCAL_KEYSTORE_PASSWORD`。密钥仅用于构建，不提交到 Git，不上传为发布附件。

更新清单包含版本、构建号、APK 地址、大小、SHA256 和签名指纹。APK 安装签名最终由 Android 校验；通过浏览器下载时，应用不代替系统执行安装。
