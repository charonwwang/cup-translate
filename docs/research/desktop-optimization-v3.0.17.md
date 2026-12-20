# 第四阶段安装包体积实验

以 3.0.16 为基线，在同一 Windows x64 主机、同一 MSVC 工具链、相同前端构建、Tauri custom-protocol 和 updater 配置下使用同一份 NSIS 脚本与 LZMA 参数。数据为实验构建字节数，正式发行值以发布页为准。

| 实验 | 主程序 | NSIS 安装包 |
| --- | ---: | ---: |
| A 完整构建 | 105786880 | 46630405 |
| B 仅清空 Piper、eSpeak 和 Sherpa 的内嵌资源 | 57736704 | 33689043 |
| C 在 B 上切换至现有不支持本地翻译的占位实现 | 51009536 | 31811949 |

B 比 A 小 27.8%，C 仅再减少 1.88 MB。实验 B、C 不对外分发。交付保留 CTranslate2、llama.cpp 和语言检测，Windows x64 增加可选语音组件。Piper 与 Sherpa 的 ONNX Runtime 版本与摘要不同，继续分目录加载。完整安装及自动更新保留现有离线能力。其他平台保留现有运行库分发方式。只调整应用本身的 Rust 优化级别和代码生成单元，保留调试符号和原生依赖的优化配置。

## 发布门槛

- 先生成完整安装包、更新包与签名，归档到发布目录，再运行 `packaging/build-compact.ps1`。该脚本只处理 Windows x64，检查精简包不超过同版完整版的 75%，且应用内置摘要与组件 ZIP 完全匹配。自动更新清单保持六个原有目标。
- 组件按应用版本、架构和哈希存放。只有用户确认后才能下载或调用本机文件选择器。检查剩余空间、输入长度、整包摘要和试加载结果，同卷重命名提交。应用加载时重新校验。严格限制恢复下载的起点、终点和总长度。
- Windows 精简版测试覆盖两个运行库的真实加载、中文词典完整性、中断重试、错误区间、损坏归档、重复导入、移除、旧版保留和隐私。旧版 Kokoro 权重只在已安装目录中按原始大小和摘要识别。新下载使用上游发布资产 677610567 的 SHA-256 和 377 项文件清单。
- 用 `cargo test --release --locked --manifest-path src-tauri/Cargo.toml --features custom-protocol,compact-speech --target x86_64-pc-windows-msvc` 验证精简版。完整构建去掉 compact-speech。真实语音验证另行配置已校验的 CUP_PIPER_MODEL_DIR 和 CUP_KOKORO_MODEL_DIR，运行两个 real 语音测试。
