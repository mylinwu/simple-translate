// 内容脚本 - 处理页面交互和DOM操作

// 防抖函数工具
function debounce(func, delay) {
  let timeoutId = null;
  return function(...args) {
    // 清除之前的定时器
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
    // 设置新的定时器（尾处理）
    timeoutId = setTimeout(() => {
      func.apply(this, args);
    }, delay);
  };
}

// 全局配置
let config = {
  whitelist: [],
  aiBaseUrl: '',
  apiKey: '',
  aiModel: 'x-ai/grok-4-fast',
  // 生词本设置
  autoAddToVocabulary: true,
  maxVocabularySize: 100
};

// 当前页面的域名
let currentDomain = '';

// 事件监听器状态
let isListenersAttached = false;

// 提取一级域名的工具函数
function extractDomain(url) {
  try {
    const urlObj = new URL(url);
    const hostname = urlObj.hostname;
    // 提取一级域名（例如：www.example.com -> example.com）
    const parts = hostname.split('.');
    if (parts.length >= 2) {
      return parts.slice(-2).join('.');
    }
    return hostname;
  } catch (error) {
    console.error('提取域名失败:', error);
    return '';
  }
}

// 初始化配置
async function initConfig() {
  try {
    const storedConfig = await chrome.storage.sync.get(['whitelist', 'aiBaseUrl', 'apiKey', 'aiModel', 'autoAddToVocabulary', 'maxVocabularySize']);
    config = { ...config, ...storedConfig };
    
    // 获取当前页面的域名
    currentDomain = extractDomain(window.location.href);
    console.log('当前域名:', currentDomain);
    console.log('白名单:', config.whitelist);
    
    // 检查当前域名是否在白名单中
    const isEnabled = config.whitelist && config.whitelist.includes(currentDomain);
    console.log('当前域名是否启用:', isEnabled);
    
    return isEnabled;
  } catch (error) {
    console.error('获取配置失败:', error);
    return false;
  }
}

// 检查选中的文本是否为有效的英文文本
function isValidEnglishText(text) {
  if (!text || text.trim().length === 0) {
    return false;
  }
  // 只允许纯英文字母（a-zA-Z-）
  const trimmedText = text.trim();
  if (trimmedText.length < 1 || trimmedText.length > 50) {  // 限制长度
    return false;
  }
  // 检查是否只包含英文字母
  return /^[a-zA-Z\-]+$/.test(trimmedText);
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
// 新功能：通过检查父节点的innerHTML，判断该单词是否已经被翻译过
function hasExistingTranslation(selection, word) {
  if (!selection || selection.rangeCount === 0) {
    return false;
  }
  
  const range = selection.getRangeAt(0);
  const selectedElement = range.commonAncestorContainer;
  
  // 获取父节点
  let parentNode = selectedElement.parentNode;
  if (selectedElement.nodeType === Node.ELEMENT_NODE) {
    parentNode = selectedElement;
  }
  
  // 如果父节点是文本节点，则获取其父元素
  const parentElement = parentNode.nodeType === Node.TEXT_NODE ? parentNode.parentElement : parentNode;
  
  if (!parentElement) {
    return false;
  }
  
  // 检查父节点的innerHTML中是否已存在该单词的翻译
  // 通过查找带有data-original-word属性的code标签来判断
  const innerHTML = parentElement.innerHTML;
  const normalizedWord = word.toLowerCase();
  
  // 使用正则表达式查找是否存在该单词的翻译标签
  const translationRegex = new RegExp(`<code[^>]*data-original-word=["']${normalizedWord}["'][^>]*class=["'][^"']*my-ai-translation[^"']*["'][^>]*>`, 'i');
  const translationRegex2 = new RegExp(`<code[^>]*class=["'][^"']*my-ai-translation[^"']*["'][^>]*data-original-word=["']${normalizedWord}["'][^>]*>`, 'i');
  
  if (translationRegex.test(innerHTML) || translationRegex2.test(innerHTML)) {
    console.log(`单词 "${word}" 已经被翻译过，跳过`);
    return true;
  }
  
  return false;
}

// 插入翻译结果
function insertTranslation(selection, translation, originalWord) {
  if (!selection || selection.rangeCount === 0) {
    return;
  }
  
  try {
    const range = selection.getRangeAt(0);
    
    // 创建翻译元素
    const translationElement = document.createElement('code');
    translationElement.className = 'my-ai-translation';
    translationElement.textContent = `${translation}`; // 全角空格 + 翻译结果
    
    // 添加原始单词的元数据
    translationElement.setAttribute('data-original-word', originalWord.toLowerCase());
    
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
    
    console.log('翻译已插入:', translation, '原始单词:', originalWord);
    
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

// 生词收集功能
const vocabularyCollector = {
  /**
   * 添加生词到生词本
   * @param {string} word - 单词
   * @param {string} translation - 翻译
   * @param {string} context - 上下文作为例句
   * @returns {Promise<boolean>} - 是否添加成功
   */
  async addWord(word, translation, context = '') {
    try {
      // 检查是否开启了自动添加生词功能
      if (!config.autoAddToVocabulary) {
        console.log('自动添加生词功能已关闭');
        return false;
      }
      
      // 获取当前生词本
      const vocabulary = await this.getVocabulary();
      
      // 检查单词是否已存在
      const existingWordIndex = vocabulary.findIndex(item => item.word.toLowerCase() === word.toLowerCase());
      
      if (existingWordIndex !== -1) {
        // 如果单词已存在，更新使用次数
        vocabulary[existingWordIndex].useCount = (vocabulary[existingWordIndex].useCount || 0) + 1;
        vocabulary[existingWordIndex].translation = translation;
        if (context) {
          vocabulary[existingWordIndex].example = context;
        }
        console.log(`更新已有单词: ${word}, 使用次数: ${vocabulary[existingWordIndex].useCount}`);
      } else {
        // 添加新单词
        const newWord = {
          word,
          translation,
          example: context,
          addTime: new Date().toISOString(),
          useCount: 1
        };
        
        vocabulary.push(newWord);
        console.log(`添加新单词: ${word}`);
        
        // 检查生词本大小限制
        if (vocabulary.length > config.maxVocabularySize) {
          // 按使用次数和添加时间排序，删除最不常用的单词
          vocabulary.sort((a, b) => {
            if (a.useCount !== b.useCount) {
              return a.useCount - b.useCount;
            }
            return new Date(a.addTime) - new Date(b.addTime);
          });
          
          // 删除超出限制的单词
          vocabulary.splice(0, vocabulary.length - config.maxVocabularySize);
          console.log(`生词本已满，删除了最不常用的单词，当前大小: ${vocabulary.length}`);
        }
      }
      
      // 保存生词本
      await chrome.storage.sync.set({ vocabulary });
      return true;
    } catch (error) {
      console.error('添加生词失败:', error);
      return false;
    }
  },
  
  /**
   * 查询生词本中是否包含指定单词
   * @param {string} word - 要查询的单词
   * @returns {Promise<Object|null>} - 生词对象或null
   */
  async getWord(word) {
    try {
      const vocabulary = await this.getVocabulary();
      return vocabulary.find(item => item.word.toLowerCase() === word.toLowerCase()) || null;
    } catch (error) {
      console.error('查询生词失败:', error);
      return null;
    }
  },
  
  /**
   * 获取生词本列表
   * @returns {Promise<Array>} - 生词列表
   */
  async getVocabulary() {
    try {
      const result = await chrome.storage.sync.get('vocabulary');
      return result.vocabulary || [];
    } catch (error) {
      console.error('获取生词本失败:', error);
      return [];
    }
  }
};

// 处理选择变化事件
// 新功能：此函数现在会获取选中文本的上下文，并将其传递给翻译请求
async function handleSelectionChange() {
  // 检查功能是否启用（检查当前域名是否在白名单中）
  if (!config.whitelist || !config.whitelist.includes(currentDomain)) {
    return;
  }
  
  try {
    const selection = window.getSelection();
    const selectedData = getSelectedTextWithContext();
    
    if (!selectedData) {
      return;
    }
    
    const { text: selectedText, context } = selectedData;
    
    // 检查是否已存在翻译（传入单词参数）
    if (hasExistingTranslation(selection, selectedText)) {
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
      // 插入翻译结果（传入原始单词）
      insertTranslation(selection, response.translation, selectedText);
      
      // 自动添加生词到生词本
      try {
        await vocabularyCollector.addWord(selectedText, response.translation, context);
      } catch (error) {
        console.error('自动添加生词失败:', error);
      }
    } else {
      console.error('翻译失败:', response);
    }
    
  } catch (error) {
    console.error('翻译过程出错:', error);
  }
}

// 创建防抖版本的 handleSelectionChange（300ms 延迟，尾处理）
const debouncedHandleSelectionChange = debounce(handleSelectionChange, 500);

// 处理点击事件（用于删除翻译）
function handleClick(event) {
  // 检查点击的是否是翻译元素
  if (event.target.classList.contains('my-ai-translation')) {
    event.preventDefault();
    event.stopPropagation();
    removeTranslation(event.target);
  }
}

// 附加事件监听器
function attachEventListeners() {
  if (isListenersAttached) {
    console.log('事件监听器已附加，跳过');
    return;
  }
  
  document.addEventListener('selectionchange', debouncedHandleSelectionChange);
  document.addEventListener('click', handleClick, true);
  isListenersAttached = true;
  console.log('AI翻译事件监听器已附加');
}

// 移除事件监听器
function removeEventListeners() {
  if (!isListenersAttached) {
    console.log('事件监听器未附加，跳过');
    return;
  }
  
  document.removeEventListener('selectionchange', debouncedHandleSelectionChange);
  document.removeEventListener('click', handleClick, true);
  isListenersAttached = false;
  console.log('AI翻译事件监听器已移除');
  
  // 清理页面上所有的翻译标签
  const translations = document.querySelectorAll('.my-ai-translation');
  translations.forEach(element => element.remove());
  console.log('已清理所有翻译标签');
}

// 监听来自后台脚本的消息
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'configUpdated') {
    // 更新配置
    if (request.changes.aiBaseUrl) {
      config.aiBaseUrl = request.changes.aiBaseUrl.newValue;
    }
    if (request.changes.apiKey) {
      config.apiKey = request.changes.apiKey.newValue;
    }
    if (request.changes.aiModel) {
      config.aiModel = request.changes.aiModel.newValue;
    }
    if (request.changes.autoAddToVocabulary) {
      config.autoAddToVocabulary = request.changes.autoAddToVocabulary.newValue;
    }
    if (request.changes.maxVocabularySize) {
      config.maxVocabularySize = request.changes.maxVocabularySize.newValue;
    }
    
    console.log('配置已更新:', config);
    sendResponse({ success: true });
  } else if (request.action === 'whitelistUpdated') {
    // 白名单更新
    const isEnabled = request.isEnabled;
    const domain = request.domain;
    
    console.log(`白名单更新: ${domain} - ${isEnabled ? '已启用' : '已禁用'}`);
    
    if (domain === currentDomain) {
      // 重新加载配置并初始化
      initConfig().then(shouldEnable => {
        if (shouldEnable) {
          attachEventListeners();
        } else {
          removeEventListeners();
        }
      });
    }
    
    sendResponse({ success: true });
  }
});

// 初始化
async function init() {
  // 加载配置并检查是否启用
  const isEnabled = await initConfig();
  
  if (isEnabled) {
    // 如果当前域名在白名单中，绑定事件监听器
    attachEventListeners();
  } else {
    console.log(`当前域名 ${currentDomain} 不在白名单中，不启用AI翻译功能`);
  }
}

// 页面加载完成后初始化
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}