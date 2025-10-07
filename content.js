// 内容脚本 - 处理页面交互和DOM操作

// 全局配置
let config = {
  isEnabled: true,
  aiBaseUrl: '',
  apiKey: '',
  aiModel: 'x-ai/grok-4-fast'
};

// 初始化配置
async function initConfig() {
  try {
    const storedConfig = await chrome.storage.sync.get(['isEnabled', 'aiBaseUrl', 'apiKey', 'aiModel']);
    config = { ...config, ...storedConfig };
    console.log('配置初始化完成:', config);
  } catch (error) {
    console.error('获取配置失败:', error);
  }
}

// 检查选中的文本是否为有效的英文文本
function isValidEnglishText(text) {
  if (!text || text.trim().length === 0) {
    return false;
  }
  // 允许英文字母、常见标点和空格，但主要部分应该是英文
  const trimmedText = text.trim();
  if (trimmedText.length < 1 || trimmedText.length > 50) {  // 限制长度
    return false;
  }
  // 检查是否包含英文字母，且英文字母占主要部分
  const englishChars = trimmedText.match(/[a-zA-Z]/g) || [];
  return englishChars.length > 0 && (englishChars.length / trimmedText.length) > 0.5;
}

// 获取选中的文本及其上下文
// 新功能：此函数现在不仅返回选中的文本，还返回其所在的上下文
// 上下文是通过获取选中文本所在父级标签的innerText来实现的
function getSelectedTextWithContext() {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) {
    return null;
  }
  
  const selectedText = selection.toString().trim();
  if (!isValidEnglishText(selectedText)) {
    return null;
  }
  
  // 获取选中文本的上下文（父级标签的innerText）
  // 新功能：通过DOM操作获取选中文本所在的父级元素，然后提取其文本内容作为上下文
  let contextText = '';
  try {
    const range = selection.getRangeAt(0);
    const parentNode = range.commonAncestorContainer.parentNode;
    
    // 如果父节点是文本节点，则获取其父元素
    const parentElement = parentNode.nodeType === Node.TEXT_NODE ? parentNode.parentElement : parentNode;
    
    if (parentElement) {
      contextText = parentElement.innerText || parentElement.textContent || '';
      
      // 限制上下文长度，避免过长
      // 上下文过长可能会影响API调用效率和成本，所以限制在500字符以内
      if (contextText.length > 500) {
        contextText = contextText.substring(0, 500) + '...';
      }
    }
  } catch (error) {
    console.error('获取上下文时出错:', error);
    contextText = '';
  }
  
  console.log('选中的文本:', selectedText);
  console.log('上下文:', contextText);
  
  return {
    text: selectedText,
    context: contextText
  };
}

// 保持向后兼容的getSelectedText函数
// 此函数确保与现有代码的兼容性，只返回选中的文本而不包含上下文
function getSelectedText() {
  const result = getSelectedTextWithContext();
  return result ? result.text : null;
}

// 检查是否已存在翻译结果
function hasExistingTranslation(selection) {
  if (!selection || selection.rangeCount === 0) {
    return false;
  }
  
  const range = selection.getRangeAt(0);
  const selectedElement = range.commonAncestorContainer;
  
  // 获取选中内容的下一个兄弟节点
  let nextSibling = selectedElement.nextSibling;
  if (selectedElement.nodeType === Node.TEXT_NODE) {
    nextSibling = selectedElement.parentNode.nextSibling;
  }
  
  // 检查是否存在翻译元素
  while (nextSibling) {
    if (nextSibling.nodeType === Node.ELEMENT_NODE) {
      if (nextSibling.classList && nextSibling.classList.contains('my-ai-translation')) {
        return true;
      }
    }
    nextSibling = nextSibling.nextSibling;
  }
  
  return false;
}

// 插入翻译结果
function insertTranslation(selection, translation) {
  if (!selection || selection.rangeCount === 0) {
    return;
  }
  
  try {
    const range = selection.getRangeAt(0);
    
    // 创建翻译元素
    const translationElement = document.createElement('code');
    translationElement.className = 'my-ai-translation';
    translationElement.textContent = `${translation}`; // 全角空格 + 翻译结果
    
    // 添加样式
    translationElement.style.cssText = `
      background-color: #e3f2fd !important;
      color: #1976d2 !important;
      font-weight: bold !important;
      padding: 2px 4px !important;
      border-radius: 3px !important;
      font-size: 0.9em !important;
      cursor: pointer !important;
      user-select: none !important;
      margin-left: 2px !important;
    `;
    
    // 在选中文本后插入翻译
    range.collapse(false); // 折叠到选区末尾
    range.insertNode(translationElement);
    
    console.log('翻译已插入:', translation);
    
  } catch (error) {
    console.error('插入翻译失败:', error);
  }
}

// 删除翻译元素
function removeTranslation(element) {
  if (element && element.classList.contains('my-ai-translation')) {
    element.remove();
    console.log('翻译已删除');
  }
}

// 处理选择变化事件
// 新功能：此函数现在会获取选中文本的上下文，并将其传递给翻译请求
async function handleSelectionChange() {
  // 检查功能是否启用
  if (!config.isEnabled) {
    return;
  }
  
  // 延迟执行，确保选区已建立
  setTimeout(async () => {
    try {
      const selection = window.getSelection();
      const selectedData = getSelectedTextWithContext();
      
      if (!selectedData) {
        return;
      }
      
      const { text: selectedText, context } = selectedData;
      
      // 检查是否已存在翻译
      if (hasExistingTranslation(selection)) {
        console.log('该单词已翻译，跳过');
        return;
      }
      
      console.log('选中的英文单词:', selectedText);
      console.log('上下文:', context);
      
      // 调用后台脚本进行翻译
      // 新功能：现在传递context参数，包含选中文本的上下文信息
      const response = await chrome.runtime.sendMessage({
        action: 'translate',
        text: selectedText,
        context: context
      });
      
      if (response && response.success) {
        // 插入翻译结果
        insertTranslation(selection, response.translation);
      } else {
        console.error('翻译失败:', response);
      }
      
    } catch (error) {
      console.error('翻译过程出错:', error);
    }
  }, 100);
}

// 处理点击事件（用于删除翻译）
function handleClick(event) {
  // 检查点击的是否是翻译元素
  if (event.target.classList.contains('my-ai-translation')) {
    event.preventDefault();
    event.stopPropagation();
    removeTranslation(event.target);
  }
}

// 监听来自后台脚本的消息
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'configUpdated') {
    // 更新配置
    if (request.changes.isEnabled) {
      config.isEnabled = request.changes.isEnabled.newValue;
    }
    if (request.changes.aiBaseUrl) {
      config.aiBaseUrl = request.changes.aiBaseUrl.newValue;
    }
    if (request.changes.apiKey) {
      config.apiKey = request.changes.apiKey.newValue;
    }
    if (request.changes.aiModel) {
      config.aiModel = request.changes.aiModel.newValue;
    }
    
    console.log('配置已更新:', config);
    sendResponse({ success: true });
  }
});

// 初始化
function init() {
  // 加载配置
  initConfig();
  
  // 绑定事件监听器
  document.addEventListener('selectionchange', handleSelectionChange);
  document.addEventListener('click', handleClick, true); // 使用捕获阶段
  
  console.log('AI翻译内容脚本已加载');
}

// 页面加载完成后初始化
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}