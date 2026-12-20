# 实际客户端组件的隔离检查

运行 `pnpm dev --host 127.0.0.1`，打开：

- `/tests/visual/index.html?view=translate`：词典（默认关闭所有 TTS，覆盖空列表）。
- `?view=translate&scenario=phrase`：短语结果，只显示译文。
- `?view=translate&scenario=paragraph`：段落整段译文，可切换逐句对照。
- 在以上翻译场景追加 `&speech=1&collection=1`：启用静音朗读和内存 Anki 夹具，可检查朗读对象、收藏入口和成功反馈。
- `?view=translate&width=350`：默认窄窗布局。
- `?view=translate&source=en&detect=it`：手动源语言覆盖旧的自动识别结果。
- `?view=translate&theme=dark&font=20`：深色、大字号。
- `?view=translate&scenario=multi`：两个引擎，第一份展开，第二份按需展开。
- `?view=translate&scenario=error`：失败与重试。
- `?view=translate&scenario=loading`：持续加载。
- `?view=config`：设置页，八个原有分区均可进入。
- `?view=config&firstRun=1` 模拟新配置。核对实际快捷键、试译、输入与关闭。去掉 `firstRun` 时隐藏引导。
- `?view=config&firstRun=1&conflict=1&denied=1&theme=dark&font=20` 模拟快捷键冲突与辅助功能拒权，检查大字号下的改键入口。动作仅记录在夹具内。

页面直接加载 `/src/main.jsx`，桌面 IPC、文件、数据库、HTTP、剪贴板全部模拟在内存中；不读取真实配置，不访问翻译服务，不写系统剪贴板。更改设置只影响本页，刷新后还原。窗口操作和原生功能需在 Tauri 客户端中验收。

本入口不在 Vite 的两个生产入口中，生产包不包含它。翻译结果是固定测试数据，不代表线上引擎质量。

检查要点：380 / 340px 浮窗下无横向溢出；释义字号大于词性；例句展开/收起；多引擎展开/收起；复制后仅有一个成功提示；清空原文后旧译文消失；深色及字体偏好；设置导航及滚动。

词典 P1 修复可用 `scenario=local&speech=1&privacy=device_only` 检查无音标的 HY-MT 结果（仍为内存夹具，不加载真实模型）：

- `&source=zh_cn&target=en&text=卸载向导&width=340&theme=dark`：词语 / 文本，无 IPA 缺失提示。
- `&source=en&target=zh_cn&text=hello&width=340&theme=dark`：单词、有本地朗读、联网补全禁用。
- `&source=en&target=zh_cn&text=uninstall%20wizard&width=340&theme=dark`：短语。
- `&source=en&target=zh_cn&text=Please%20uninstall%20the%20wizard.&width=340&theme=dark`：句子。

- `?view=translate&scenario=pinyin&source=zh_cn&target=en&text=卸载向导&width=340&theme=dark`：Google 兼容响应夹具通过现有缓存提供拼音；验证中文文本保留已有发音信息而不展示缺 IPA 提示。仍为隔离夹具，不访问真实 Google。
