# 改进翻译功能 - 添加上下文和优化提示词

## 任务概述
改进Chrome翻译插件的翻译功能，通过获取所选单词的上下文（父级标签的innerText）并优化提示词，提供更准确的翻译结果。

## TODO: 获取所选单词的上下文
- [x] 分析当前content.js中的单词选择逻辑
- [-] 实现获取所选单词父级标签的innerText功能
  - 在getSelectedText()函数中添加获取父级标签innerText的逻辑
  - 使用selection.getRangeAt(0).commonAncestorContainer.parentNode获取父级元素
  - 添加新函数getContextText()来处理上下文获取
- [ ] 将上下文信息传递给翻译请求
  - 修改handleSelectionChange()函数，将上下文信息包含在消息中
  - 更新chrome.runtime.sendMessage调用，添加context参数

## TODO: 优化翻译提示词
- [x] 修改background.js中的提示词模板
- [-] 实现新的提示词格式："请翻译 ${word} 在 ${sentence} 中的中文意思，仅返回翻译结果，不要有任何其他内容"
  - 修改handleTranslation()函数中的requestBody.messages[0].content
  - 使用模板字符串格式化新的提示词
  - 处理可能缺少上下文信息的情况
- [ ] 确保提示词正确接收和使用上下文信息
  - 更新消息监听器以处理context参数
  - 添加错误处理，确保向后兼容性

## TODO: 测试和验证
- [ ] 测试新功能在不同网页上的表现
  - 测试简单段落中的单词翻译
  - 测试复杂HTML结构中的单词翻译
  - 测试长文本中的单词翻译
- [ ] 验证翻译结果的准确性
  - 对比新旧提示词的翻译质量
  - 确保上下文信息被正确使用
- [ ] 确保用户体验流畅
  - 验证翻译响应时间没有明显增加
  - 确保UI显示正常

## 文档要求
- [ ] 更新README.md说明新功能
  - 添加上下文翻译功能的说明
  - 更新使用示例
- [ ] 在代码中添加必要的注释
  - 在新添加的函数中添加注释
  - 在修改的函数中添加变更说明