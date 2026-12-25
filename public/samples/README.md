# 公开预置样本实拍图目录（对象存储 / CDN 优先 + 本地自动兜底）

本目录保存全部 9 张公开展示用 WebP 样本图（单张约 44~166 KB），用于：
1. 未配置外部对象存储/CDN 时作为默认静态图源；
2. 在 `.env` / `.env.local` 中配置 `ASSET_BASE_URL` 后（兼容任意对象存储或静态托管平台，如 EdgeOne、COS、OSS、R2、S3、Nginx 等），当远端节点不可达或超时时自动无感回退至本目录同名副本。

需同步上传至对象存储根目录的文件清单：

1. `hero-kagami-specimen.webp` — 首页顶部明镜对比主图
2. `grapefruit-soda.webp` — 鲜榨红西柚气泡饮
3. `yolk-pie.webp` — 法式夹心蛋黄派（含脱氢乙酸钠/食用酒精/花生提示）
4. `boba-tea.webp` — 网红黑糖波波乳茶
5. `cold-meds.webp` — 999 感冒灵胶囊 + 泰诺林（对乙酰氨基酚缓释片）药盒同框
6. `cefixime-huoxiang.webp` — 头孢克肟胶囊 + 传统藿香正气水药盒同框
7. `clean-oatmilk.webp` — 零添加有机纯燕麦奶
8. `meal-braised-pork.webp` — 红烧肉盖饭配例汤
9. `meal-fitness-bowl.webp` — 轻食煎鸡胸虾仁能量碗（含去壳大虾仁与半颗溏心蛋）

> 注：对象存储仅用于以上公开展示图；用户实拍照片全程在浏览器端脱敏并留存本机 IndexedDB，永不上传至云端对象存储。
