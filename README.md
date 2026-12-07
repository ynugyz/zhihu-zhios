![知悟 · ZhiOS 封面](docs/cover-16x9.png)

> **线上正式体验（AI Works 已上线）**：[https://f6qtuive617b.aiworks.site](https://f6qtuive617b.aiworks.site)  
> **知乎黑客松 S3 参赛作品页**：[https://www.zhihu.com/hackathon/project/260?activity_code=zhihu_hackathon_2026_p3](https://www.zhihu.com/hackathon/project/260?activity_code=zhihu_hackathon_2026_p3)  
> **2 分钟 1080p 实机演示视频（Releases）**：[zhihu-zhios-demo-1080p.mp4](https://github.com/ynugyz/zhihu-zhios/releases/tag/v1.0-hackathon-s3)  
> **参赛队伍**：`Tea` · **赛道**：赛道一 `AI × 知识与探索`（社区 × 知识发现） · **协议**：MIT（源码，见 [LICENSE](LICENSE) 与 [ATTRIBUTION.md](ATTRIBUTION.md)）

# 知悟 · ZhiOS — 知乎活真源上的 30 秒盲押验真 × 一句闭卷

> **知乎黑客松 S3 · 赛道一（社区 × 知识发现）独立参赛作品**  
> 在知乎上，“赞同 + 收藏”往往只是“以为懂了”——**《知悟 · ZhiOS》**聚焦知乎争议问答的前提验真，将多派隐含前提与常见直觉误区（实时模式挂接知乎回答出处与直答概括标注，精选卡带标明演示样本），凝练为免登录 3 秒直玩的 **「1 秒直觉盲押 → 3 杆前提反转（出处标注 + 6 节点前提小图） → 一句闭卷复述核验 → 3:4 认知验真战报签回流社区」** 90 秒体验闭环。

---

## 1. 暖纸 / 深墨双主题（即时切换）

- **默认态 · 暖纸主题 (`swiss-paper`)**：雪花石膏暖纸 `#F7F5F0` 画布与微暖象牙纸面 `#FCFBF8`（全页零刺眼 `#FFFFFF` 纯白大底），搭配 `2px solid #1F1D1B` 结构分隔线、朱砂红 `#D12B1E` 盲押与偏差焦点、松绿 `#155D3E` 真值核验与中文衬线排印。
- **一键切换态 · 深墨主题 (`swiss-ink`)**：右上角 **`暖纸 ↔ 深墨`** 开关即时切换深墨底色 `#11100F` 与 `#191816` 面板（零死黑 `#000000`），配柔暖纸白文字 `#F4F1EA`、暖朱砂 `#E84738` 与柔松绿 `#3EB07A`。
- **持久化与全链路同步**：自动保存至 `localStorage`，支持 `?theme=swiss-paper` 与 `?theme=swiss-ink` URL 参数直达，全部 5 套交互图版、一句闭卷三色诊断条与 3:4 PNG 战报签随当前主题同步渲染。

---

## 2. 90 秒核心主路径：5 大可玩卡带 + 诚实来源标注 + 一句闭卷复述

1. **`CART 01 · 概率盲盒 (bayes)`**：*99% 准的体检阳性，我真中招了吗？*（`10×10` 标尺矩阵样本皿真阳 `10` 例 vs 假阳 `99` 例压沉精密刀口天平，实测 `9.02%`；精选演示样本）
2. **`CART 02 · 印钞阀门 (multiplier + 姊妹图版 duration)`**：*央行降准 0.5%，真能凭空印出 10 倍钱？*（商业银行 T 型账与 6 轮派生衰减，实测 `2.14×` vs `10.0×`；内置一键切换 **债券久期切线与二阶正凸性红利** 姊妹图版；精选演示样本）
3. **`CART 03 · 负权击穿 (dijkstra)`**：*零负环 DAG 只放 1 条负权边，标准 Dijkstra 为何算错？*（支持直拖底部负权游标，实时对照 Bellman-Ford 真解；精选演示样本）
4. **`CART 04 · 矩阵主轴 (eigen)`**：*矩阵特征向量在空间到底锁住了什么？*（支持 `getScreenCTM()` 绕极坐标圆环直拖向量 `v` 触发 `45° / 135°` 共线锁定 `Av = λv`；精选演示样本）
5. **`CART 05 · 热榜推演 (counterfactual)`**：*知乎回答出处标注 × 6 节点只读前提小图*（支持首屏或 `知乎探索` 粘贴知乎问题链接、搜关键词或点选今日热榜，拨动 3 根现实前提拉杆实时翻转正反派比分；实时模式挂接知乎回答出处并显性标明 `直答概括 · 非原文` 与 `AI 归纳的常见直觉`，精选卡带与离线快照显性标明 `演示样本 · 非知乎真实回答`）
6. **`STAGE 03 / 一句闭卷复述核验`（无状态 `POST /api/tutor/recall`）**：不逼写长文，用 1–2 句自己的话讲清结论与反转前提（内置 3 枚评委 1 秒试玩样句芯片），确定性规则引擎即时给出松绿 `✓` / 琥珀 `△` / 朱砂 `×` 逐点核对与追问提醒，仅将当前一条复述记录同步存入浏览器 `localStorage` 本机验真记录。
7. **`拯救吃灰收藏夹` + 知乎 OAuth**：免登录直接体验 4 篇高危「以为懂了」收藏问答前提验真演示样本；Live 态支持知乎 OAuth 无损 64 位 `uid` 授权只读拉取真实收藏夹。

---

## 3. 30 秒极速启动与全量门禁验证

环境要求：**Node.js >= 22**（100% 契合 AiWorks 零数据库、零服务端写盘无状态架构）。

```bash
# 1. 安装依赖
npm install

# 2. 构建前后端生产包 + 零密钥泄漏扫描 + 含 /api/tutor/recall 四态与来源诚实性的全部后端契约单测
npm run verify

# 3. 启动单进程无状态全栈服务（默认监听 http://0.0.0.0:3000）
npm start
```

### 离线演练与四态容错参数
- `http://localhost:3000/`（默认 `swiss-paper` 暖纸主题）
- `http://localhost:3000/?theme=swiss-ink`（直达 `swiss-ink` 深墨主题）
- `http://localhost:3000/?mock_state=429`（验证上游 `Code: 30001` 限流时实验台与 `/api/tutor/recall` 本地规则核验依然 100% 可用、零白屏）

---

## 4. 原创性边界、双 MIT 开源参考如实披露与刘看山官方 IP 合规声明

1. **本方赛期独立原创工程范围**：知乎开放平台双模四态容错无状态网关（含 Singleflight 合并、内存 TTL 缓存、热榜与直答日配额分级守卫）、暖纸 / 深墨双主题即时切换工作台（`swiss-paper` ↔ `swiss-ink`）、5 张争议议题交互 SVG 图版、`CART 05` 实时模式挂接知乎回答出处与直答概括标注（精选卡带标明演示样本）及 6 节点只读前提关系小图、「1 秒直觉盲押 + 防剧透锁盘启封 + Δ 直觉偏差体检单」闭环、吃灰收藏夹前提验真与无损 64 位 `uid` OAuth 安全隔离、以及 3:4 认知验真战报签 Canvas 导出器，均在独立物理隔离仓库内 100% 从零独立手写完成，严守纯只读调用与用户自主复制草稿（零自动发帖灌水）。
2. **双 MIT 开源设计理念参考如实披露（完整台账见 [`ATTRIBUTION.md`](./ATTRIBUTION.md)）**：
   - ① [`ZeKaiNie/universal-examprep-skill`](https://github.com/ZeKaiNie/universal-examprep-skill)（`Exam Cram Coach`，MIT License）：参考其单条件反事实变式证伪思路；
   - ② [`Tasihi89/vibe-learning`](https://github.com/Tasihi89/vibe-learning)（MIT License，锁定基线 commit `a3c73c5c16fa22eee403c3c94f89847f91c055e7`）：参考其闭卷复述红/黄/绿抓错核验思路；
   - **明确边界**：上述两项均 **0 行代码复制**，且**均严禁列入本方原创技术创新点、参赛说明书或路演口播声称首创**。
3. **开源依赖协议审计**：运行时仅 1 个直接依赖 `express`（MIT）；经 `package-lock.json` 全量核验，148 个传递依赖全部为 MIT（140）/ ISC（3）/ Apache-2.0（3）/ BSD-3-Clause（2），**0 AGPL / GPL / PolyForm 依赖**。
4. **刘看山官方 IP 一行解耦**：6 枚刘看山透明动态 GIF 取自知乎黑客松 S3 官方素材包，由 `public/assets/kanshan/kanshan-manifest.json`（含 `"enabled": true` 开关）统一驱动，仅限赛事展示体验，关闭开关即零残留剥离且版面不塌。
