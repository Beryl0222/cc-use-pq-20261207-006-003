# 历史短剧台词与史料核对台

短剧编辑从本地字幕中整理任职、到访和器物使用的线索。戏剧情景保留原字幕并标为演绎。历史说明引用可定位的史料，争议和未核对片段保留在编辑台账。

## 安装与验收

项目使用 Node.js 22 和锁定的 TypeScript 开发依赖。编译后的工具可离线运行。已准备依赖时执行：

```sh
npm test
npm run acceptance
npm start -- --help
```

`npm run acceptance` 用完全虚构的年号、人物和史料运行实际命令，检查文献引文、两个核对岗位和暂扣判定。输入样例由 `tests/fixture.ts` 定义，完整文件往返见 `tests/acceptance.ts`。

## 编辑流程

```sh
npm start -- import work.json --out desk.json
npm start -- dispatch desk.json research-plan.json --out research-sheet.json
npm start -- receive desk.json research-sheet.json research-answer.json --out first-reviewed.json
npm start -- dispatch first-reviewed.json advisor-plan.json --out advisor-sheet.json
npm start -- receive first-reviewed.json advisor-sheet.json advisor-answer.json --out fully-reviewed.json
npm start -- publish fully-reviewed.json publication-plan.json --out history-notes.json
```

作品含场景、字幕、人物实体、纪年、文献和文献引证。场景内字幕以毫秒定位，时间不能重叠。正文坐标为 JavaScript UTF-16 半开区间，引文必须逐字匹配。`tests/fixture.ts` 中的格式可作为输入范本。

核对计划以 `kind` 指定 `researcher` 或 `advisor`，另填唯一 `ticket`。回单填相同的 `ticket` 和核对单的 `fingerprint`，填写 `reviewer` 和 `answers`。每条回答含 `assertion`、`disposition` 和 `note`。两级审阅由不同人员作出，复核单仅列初核已通过的关系。

发布计划示例为 `{"release":"first","mode":"companion","scene":"annotation"}`。单独发布戏剧字幕可使用 `mode: "drama"`。输出路径若已有不同内容，命令会退出并保留原文件。可去掉 `--out` 在终端查看 JSON。退出码 2 表示输入或状态校验未通过。

## 编辑回查

| 命令 | 用途 |
| --- | --- |
| queue、scene、brief | 查当前核对事项、原句和同年出处 |
| library、docket、timeline、concordance | 定位文献片段并查明被哪些字幕引用 |
| compare、align、source-delta、impact | 对读字幕和史料版本，定位可能受影响的关系 |
| reader、subtitles、broadcast、cast-diff | 生成观众说明、字幕及比对播出版时间 |
| register、release-history | 登记历史说明发布摘要并按版本对照 |
| measure、gate、regression | 按已检查的人工标注范围核对提取效果 |
| reconcile | 合并两份已核对的同一台账并报告回单冲突 |

## 称谓地区消歧（同年同称的“阮馆主”）

史料索引中同一称谓在同一年可能指不同地区的两个人（虚构样例：昭宁三年「阮馆主」在榆渡指阮峥、在北庭指阮岫）。地区消歧台（`src/alias/`）把剧组换场单的地区与原稿出处、索引登记、字幕批次和回单作为独立台账处理：

- 一条登记 = 原词 + 年份 + 地区 + 人物 + 使用习惯 + 换场单 + 可逐字定位的来源引文；同词同年同地区之外的碰撞按地区分流。
- 地点证据分三级：台词同句明确事件地（含“我在榆渡听说，北庭的阮馆主……”这类发言地与事件地分离的句子，按事件地检查）；本句无地名时回点到相邻字幕中给出地点的那段并保留坐标链；都不明确时保留全部候选人，即使某一人文献更多也不直接落指。
- 字幕已写本名、且原文引文逐字同时包含旧称与本名时，清单给出 `disambiguation` 帮助段落（文献、版本、出处、坐标与引文）。
- 撤销一条登记后重算整批清单，`recheck.pullback` 只列现在无法确认（`became-unconfirmable`）或指向/候选变化（`pointer-changed`）的片段；未受影响片段行指纹不变。
- 撤销后到达的回单按当前清单分流：签署已撤销旧人选的写入 `retained` 留存给编辑查阅；条目指纹与当前清单一致且签署当前指向的收回入账；依据已变或人选不符的转 `needs-rereview`。重复导回幂等，台账带 sha256 完整性摘要。

命令（输入均为 JSON，参数校验与主台账一致）：

```sh
npm run demo   # 重放 samples/ruan-guanzhu/ 的交叉样例，生成全部 JSON 与《清单前后对照.md》
npm test       # tests/alias.test.ts 覆盖四种交叉样例、撤销拉回、回单分流与 CLI 全程

npm start -- alias-prepare 案例.json --out alias-desk.json
npm start -- alias-checklist alias-desk.json
npm start -- alias-dispatch alias-desk.json 核对计划.json --out alias-sheet.json
npm start -- alias-revoke alias-desk.json 撤销决定.json --out alias-desk-after.json
npm start -- alias-receive alias-desk-after.json alias-sheet.json 回单批次.json --out alias-desk-received.json
```

`tests/alias-fixture.ts` 定义 X1–X6 六个片段（同年同称榆渡/北庭直写、台词只提外地、邻句地点回点、就地自报本名、没有可用地点）与撤销前后两批回单；`samples/ruan-guanzhu/清单前后对照.md` 是实际运行生成的清单前后变化与回单处置说明。

词语识别适用于本项目已登记的关系、纪年和别名。面对缺少证据或暂时无法解析的关系，编辑可查看疑点和原文，再决定如何补充材料。
