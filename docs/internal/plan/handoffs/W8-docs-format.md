# W8 交接：文档格式整改

## 工作区（先做，避免与 W3 冲突）

```powershell
cd E:\TraeMaven\BISAI-AGENT
git worktree add E:\TraeMaven\LingYu-w8 -b docs/w8-format
cd E:\TraeMaven\LingYu-w8
```

之后所有改动都在 `LingYu-w8` 完成，不要动主工作区。

## 复制给开发对话的提示词

```text
仓库：E:\TraeMaven\LingYu-w8（分支 docs/w8-format）
项目：邻域 POI 平台，D 赛题。当前 main 已含高德底图与 E01–E10 证据。

任务：按官方《学生文档常见格式问题》21 条，整改 docs/preliminary 下的 00–06、可行性分析、设计文档精简版，并重新生成 docx/pdf。

必须遵守的口径（与 W2/W3 对齐）：
- 接口 46（公开 17 + 后台 29）
- 后端单测 36、前端单测 85、E2E 26 passed + 4 skipped
- 数据 5,443 POI（1,874 银行 + 3,569 在线小区）、4,941 待定位、486 条抓取任务
- 证据编号 E01–E10，引用 docs/evidence/README.md

格式要求（逐条）：
1. 封面：项目名、赛题、队伍、姓名、学号、报名序号、日期齐全；字体字号统一。
2. 目录：引用式、带页码、到二级；更新域后检查。
3. 标题：1 / 1.1 / 1.1.1；不用图表标题当子标题；三级标题重新编号。
4. 正文：首行缩进 2 字符、两端对齐、无多余空行与连续空格。
5. 图：真正居中（顶格居中）、图名简短一行、图下说明、裁剪多余空白。
6. 表：表名在表上方、序号第一列、表头居中、内容垂直居中、列宽自适应、紧凑。
7. 图表标题与正文行距一致。
8. 清除 AI 生成的多余空格、占位链接、“待制作”。

工作方式：
1. 先读 docs/preliminary/src/*.md 与 scripts/build-initial-docs.py、build-db-doc.py、build-submission-list.py。
2. 修改 Markdown 源与生成脚本（标题、表格、图注、目录），再重新生成 docx 与 build/*.pdf。
3. 工作区当前有 7 个 docx 未提交改动，先判断是否为更新版本；保留内容，不要覆盖丢失。
4. 更新 docs/preliminary/README.md 的数量口径为上面的最新值。
5. 只改 docs/preliminary/** 与 scripts/build-*.py；不要改 src/**、backend/**、docs/api/**、scripts/check-api-count.mjs（W3 负责）、docs/04-testing.md（W2 负责）。

验收：
- 21 条逐条自查表（通过/不适用/说明）；
- 随机抽 3 页人工复核：封面、目录、图表页；
- 重新生成的 docx 可打开、目录有页码、图表编号连续；
- PDF 无排版错乱；
- 全文无“44 接口”、无“32 项/75 项/20 项”旧口径。

交付报告：
提交哈希 / 改动文件 / 21 条检查表 / 抽检页面截图 / 未完成项。
```

## 边界

- 只动文档与文档生成脚本。
- 不改代码、不改接口、不改证据包。
- 提交只 `git add docs/preliminary scripts/build-*.py`，禁止 `git add -A`。
