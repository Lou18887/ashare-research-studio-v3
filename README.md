# A股智研室 V3(3.0.0)
范围:二连板采集、次日晋级跟踪、分组统计、市场概况。
## 部署(Windows PowerShell)
1. 安装 Node.js 22 LTS(nodejs.org)和 Python 3.12(python.org,勾选 Add to PATH)。
2. 解压后在 ashare-research-studio-v3 文件夹打开 PowerShell:
```
npm install
pip install -r collector/requirements.txt
npm test
npx wrangler login
npm run migrate
npm run deploy
npx wrangler secret put COLLECT_SECRET
npx wrangler secret put ADMIN_SECRET
```
两个密钥各自设置一串不同的长随机字符。换数据库时改 wrangler.toml 的 database_id。
建议先在 Cloudflare 后台确认没有同名 Worker。本项目不配置域名或路由,不影响现有 Pages 代理。

3. GitHub 新建**私有**仓库,然后(替换 你的用户名):
```
git init -b main
git add .
git commit -m v3
git remote add origin https://github.com/你的用户名/ashare-research-studio-v3.git
git push -u origin main
```
(没有 git 先装 git-scm.com)
4. 仓库 Settings → Secrets and variables → Actions,新增 `WORKER_URL`(部署时显示的网址)和 `COLLECT_SECRET`(与上面相同)。采集不需要 Cloudflare API Token。
5. Actions 页启用工作流,点 daily-collect → Run workflow。可填交易日期补采(东方财富涨停池只保留近期数据)。
6. 测试:浏览器打开 `WORKER_URL/api/health`,手机和电脑直接打开 `WORKER_URL`。
7. 可选的手动同步:`npx wrangler secret put GH_TOKEN`(仅本仓库 Actions 写权限)和 `GH_REPO`(用户名/仓库名),然后:
```
curl.exe -X POST -H "Authorization: Bearer 你的ADMIN_SECRET" 你的WORKER_URL/api/admin/sync
```
## 说明
- 网站和读取接口是公开的,知道网址即可访问;需要私密时启用 Cloudflare Access。
- 涨停判定以东方财富涨停池为准(不含 ST);collector/logic.py 的板块规则函数仅经过单元测试,未参与判定。
- 次日涨幅来自 BaoStock;北交所无数据。停牌或行情缺失不计入统计。样本少于 30 显示“样本不足”。
- GitHub 定时任务可能延迟。海外服务器访问国内数据源可能失败,失败会记录在 /api/scans/latest。
## 选股与持仓
- 均衡评分:估值、质量(ROE、现金流)、成长、60日趋势各占四分之一,按排名计算;缺任一数据或 PE/PB 非正则不评分。ROE 为报告期累计值。
- 持仓和自选需输入 ADMIN_SECRET。现价为最近一次采集的收盘快照。
- 从旧包升级:覆盖文件后执行 `npm run migrate` 和 `npm run deploy`,再推送到 GitHub。
## 涨停原因与题材
来自同花顺涨停池(非官方接口)。抓取失败显示“暂无数据”,扫描状态记为 partial,连板功能不受影响。题材按原因中的“+”拆分,不做同义词合并。升级旧版需再执行 `npm run migrate` 和 `npm run deploy`。
手动补录:二连板表格里点“改”,输入 ADMIN_SECRET 和原因。手动内容标注“手动”,优先显示且不被自动采集覆盖;只改当前所选第二板日期的记录。升级需执行 `npm run migrate` 和 `npm run deploy`。
## 本机采集(GitHub 连不上数据源时)
执行一次(替换两个值),然后重新打开 PowerShell:
```
setx WORKER_URL "你的WORKER_URL"
setx COLLECT_SECRET "你的COLLECT_SECRET"
```
之后在项目文件夹运行 `python collector/collect.py`。定时运行(同样在项目文件夹执行):
```
schtasks /create /tn AshareCollect /tr "cmd /c cd /d '%CD%' && python collector\collect.py" /sc weekly /d MON,TUE,WED,THU,FRI /st 18:30
```
PowerShell 中请先输入 `cmd` 再执行上面这行。电脑届时需开机。
## 尚未实现
行业景气度与量能指标、估值历史、资金流向、市场情绪评分、长期历史回测、AI。
