# 物理题本地推荐

[打开对比页](https://zmdyy.github.io/xqfx-zsxq-tk/local-search/)，无需先导入成绩。可切换自编示例或同一站点、同一浏览器中的当前题库。左侧保留原版匹配，右侧显示新版结果。用自己的题目时，在输入框粘贴题干并点击「对比推荐」。计时包含首次索引或加载模型的耗时。

## 使用方法

在「推荐练习」或「找相似题」展开「推荐设置」，选择方式并点击「应用」。这两个本地选项无需 API 密钥。另一个入口「AI 个性练习」仍按教师选择调用外部服务。

- **本地快速**用 MiniSearch 的 BM25+ 检索题干、设问与答案，合并考法、标签及相邻知识点候选，再用原有物理规则细筛。新增具体考法覆盖串联电路、凸透镜成像、浮力计算、声现象和物态变化中的部分常见问题。
- **本地语义**用 BGE 对最多 32 个候选比较文字相似度。规则没有选中时，从关键词候选中补充语义相近的题，并标明需要教师核对，首次加载约 35 MB 同站点资源。仅比较文字，图示仍需教师核对。模型加载失败会退回本地快速。
- 按组推荐时结合知识关系和难度倾向，用加权倒数排名融合（RRF）排序，再以最大边际相关性（MMR）思路降低首批练习的重复度。教师手动选题会在本机按题库和等级保存四项偏好权重，影响有限。示例结果不能代表整库准确率。

## 本地运行和验证

从仓库根目录执行 `python -m http.server 8000`，访问 [本机对比页](http://localhost:8000/local-search/)。需支持 Web Worker 和 WebAssembly 的浏览器。安装项目测试依赖及 Playwright Chromium 后运行 `npm run test:local-search`。可用环境变量 CHROMIUM_EXECUTABLE 指定浏览器。

## 依赖与许可

- [MiniSearch 7.2.0](https://github.com/lucaong/minisearch)，MIT，见 minisearch-LICENSE.txt。
- [ONNX Runtime Web 1.22.0](https://github.com/microsoft/onnxruntime)，MIT，见 ort-LICENSE.txt 与 ort-ThirdPartyNotices.txt。
- [BAAI/bge-small-zh-v1.5](https://huggingface.co/BAAI/bge-small-zh-v1.5)，MIT，见 bge-LICENSE.txt。使用 [Xenova 的量化版和词表](https://huggingface.co/Xenova/bge-small-zh-v1.5/tree/75c43b069aac4d136ba6bc1122f995fedcfd2781)。分片按 0、1、2 拼接为 23903394 字节，SHA-256 为 `b9837c19ce154ff0726d398ee77abbc03a7faf0476c6f93016c84e531be7ebb5`。本地实现简化的 WordPiece 分词和 CLS 向量归一化。

## 合并计分的试题

从热力图或小题分析进入「推荐练习」时，每个原卷题号单独读取文字、切图和标注，分别展示结果。学生原始成绩仍保留为合计分。每个题号单独调用 API 时可能产生费用。没有文字层的扫描件可以粘贴题干，也可以在 API 识别后切回本地模式，复用同一题图、同一模型配置的缓存。
