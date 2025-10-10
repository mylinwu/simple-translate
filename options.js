// 配置页面逻辑 - 处理用户设置保存和加载

// DOM元素引用（将在DOM加载完成后初始化）
let elements = null;

// 当前活动标签页的域名
let currentDomain = '';

// 默认配置
const defaultConfig = {
  whitelist: [], // 白名单域名列表
  aiBaseUrl: '',
  apiKey: '',
  aiModel: 'qwen-turbo',
  // 生词本设置
  autoAddToVocabulary: true,
  maxVocabularySize: 100,
  vocabularySortOrder: 'recent' // recent, alphabetical, frequency
};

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

// 获取当前活动标签页的域名
async function getCurrentTabDomain() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url) {
      return extractDomain(tab.url);
    }
    return '';
  } catch (error) {
    console.error('获取当前标签页域名失败:', error);
    return '';
  }
}

// 生词本数据管理
const vocabularyManager = {
  /**
   * 添加生词到生词本
   * @param {string} word - 单词
   * @param {string} translation - 翻译
   * @param {string} example - 例句
   * @returns {Promise<boolean>} - 是否添加成功
   */
  async addWord(word, translation, example = '') {
    try {
      // 获取当前生词本
      const vocabulary = await this.getVocabulary();
      
      // 检查单词是否已存在
      const existingWordIndex = vocabulary.findIndex(item => item.word.toLowerCase() === word.toLowerCase());
      
      if (existingWordIndex !== -1) {
        // 如果单词已存在，更新使用次数
        vocabulary[existingWordIndex].useCount = (vocabulary[existingWordIndex].useCount || 0) + 1;
        vocabulary[existingWordIndex].translation = translation;
        if (example) {
          vocabulary[existingWordIndex].example = example;
        }
      } else {
        // 添加新单词
        const newWord = {
          word,
          translation,
          example,
          addTime: new Date().toISOString(),
          useCount: 1
        };
        
        vocabulary.push(newWord);
        
        // 检查生词本大小限制
        const config = await this.getConfig();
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
   * 删除生词
   * @param {string} word - 要删除的单词
   * @returns {Promise<boolean>} - 是否删除成功
   */
  async deleteWord(word) {
    try {
      const vocabulary = await this.getVocabulary();
      const index = vocabulary.findIndex(item => item.word.toLowerCase() === word.toLowerCase());
      
      if (index !== -1) {
        vocabulary.splice(index, 1);
        await chrome.storage.sync.set({ vocabulary });
        return true;
      }
      
      return false;
    } catch (error) {
      console.error('删除生词失败:', error);
      return false;
    }
  },
  
  /**
   * 清空生词本
   * @returns {Promise<boolean>} - 是否清空成功
   */
  async clearVocabulary() {
    try {
      await chrome.storage.sync.set({ vocabulary: [] });
      return true;
    } catch (error) {
      console.error('清空生词本失败:', error);
      return false;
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
  },
  
  /**
   * 获取排序后的生词本列表
   * @returns {Promise<Array>} - 排序后的生词列表
   */
  async getSortedVocabulary() {
    try {
      const vocabulary = await this.getVocabulary();
      const config = await this.getConfig();
      
      // 根据设置排序
      switch (config.vocabularySortOrder) {
        case 'alphabetical':
          return vocabulary.sort((a, b) => a.word.localeCompare(b.word));
        case 'frequency':
          return vocabulary.sort((a, b) => b.useCount - a.useCount);
        case 'recent':
        default:
          return vocabulary.sort((a, b) => new Date(b.addTime) - new Date(a.addTime));
      }
    } catch (error) {
      console.error('获取排序后的生词本失败:', error);
      return [];
    }
  },
  
  /**
   * 获取配置
   * @returns {Promise<Object>} - 配置对象
   */
  async getConfig() {
    try {
      const config = await chrome.storage.sync.get(Object.keys(defaultConfig));
      return { ...defaultConfig, ...config };
    } catch (error) {
      console.error('获取配置失败:', error);
      return defaultConfig;
    }
  }
};

// 处理功能开关按钮点击
async function handleToggleButton() {
  if (!elements || !elements.toggleButton) {
    console.error('按钮元素未初始化');
    return;
  }
  
  if (!currentDomain) {
    showStatusMessage('无法获取当前域名', 'error');
    return;
  }
  
  // 获取当前白名单
  const config = await chrome.storage.sync.get(['whitelist']);
  const whitelist = config.whitelist || [];
  
  // 检查当前域名是否在白名单中
  const index = whitelist.indexOf(currentDomain);
  const isEnabled = index !== -1;
  
  // 切换状态
  if (isEnabled) {
    // 从白名单移除
    whitelist.splice(index, 1);
    showStatusMessage(`已禁用 ${currentDomain}`, 'success');
  } else {
    // 添加到白名单
    whitelist.push(currentDomain);
    showStatusMessage(`已启用 ${currentDomain}`, 'success');
  }
  
  // 保存白名单
  await chrome.storage.sync.set({ whitelist });
  
  // 更新按钮显示
  updateToggleButton(!isEnabled);
  
  // 通知当前标签页配置已更新
  await notifyCurrentTabConfigUpdate(!isEnabled);
}

// 更新功能开关按钮的显示
function updateToggleButton(isEnabled) {
  if (!elements || !elements.toggleButton) {
    return;
  }
  
  const button = elements.toggleButton;
  const icon = button.querySelector('.status-icon');
  const text = button.querySelector('.status-text');
  
  if (isEnabled) {
    button.className = 'toggle-button enabled';
    icon.textContent = '✓';
    text.textContent = `${currentDomain} 已启用`;
  } else {
    button.className = 'toggle-button disabled';
    icon.textContent = '✕';
    text.textContent = `${currentDomain} 未启用`;
  }
}

// 初始化手风琴效果
function initAccordions() {
  // AI服务配置手风琴
  const aiConfigHeader = document.getElementById('aiConfigHeader');
  const aiConfigContent = document.getElementById('aiConfigContent');
  const aiConfigIcon = aiConfigHeader?.querySelector('.accordion-icon');
  
  if (aiConfigHeader && aiConfigContent && aiConfigIcon) {
    aiConfigHeader.addEventListener('click', () => {
      const isExpanded = aiConfigContent.classList.contains('expanded');
      
      if (isExpanded) {
        aiConfigContent.classList.remove('expanded');
        aiConfigIcon.classList.remove('expanded');
      } else {
        aiConfigContent.classList.add('expanded');
        aiConfigIcon.classList.add('expanded');
      }
    });
  }
  
  // 生词本设置手风琴
  const vocabSettingsHeader = document.getElementById('vocabSettingsHeader');
  const vocabSettingsContent = document.getElementById('vocabSettingsContent');
  const vocabSettingsIcon = vocabSettingsHeader?.querySelector('.accordion-icon');
  
  if (vocabSettingsHeader && vocabSettingsContent && vocabSettingsIcon) {
    vocabSettingsHeader.addEventListener('click', () => {
      const isExpanded = vocabSettingsContent.classList.contains('expanded');
      
      if (isExpanded) {
        vocabSettingsContent.classList.remove('expanded');
        vocabSettingsIcon.classList.remove('expanded');
      } else {
        vocabSettingsContent.classList.add('expanded');
        vocabSettingsIcon.classList.add('expanded');
      }
    });
  }
}

// 显示状态消息
function showStatusMessage(message, type = 'success') {
  // 检查元素是否已初始化
  if (!elements || !elements.statusMessage) {
    console.error('状态消息元素未初始化:', message);
    return;
  }
  
  const statusEl = elements.statusMessage;
  statusEl.textContent = message;
  statusEl.className = `status-message ${type}`;
  statusEl.classList.add('show');
  
  // 2秒后自动隐藏（即时保存时缩短提示时间）
  setTimeout(() => {
    statusEl.classList.remove('show');
  }, 2000);
}

// 加载配置
async function loadConfig() {
  try {
    const config = await chrome.storage.sync.get(['whitelist', 'aiBaseUrl', 'apiKey', 'aiModel', 'autoAddToVocabulary', 'maxVocabularySize', 'vocabularySortOrder']);
    
    // 检查元素是否已初始化
    if (!elements) {
      console.error('DOM元素未初始化');
      return;
    }
    
    // 获取当前域名
    currentDomain = await getCurrentTabDomain();
    console.log('当前域名:', currentDomain);
    
    // 检查当前域名是否在白名单中
    const whitelist = config.whitelist || [];
    const isEnabled = whitelist.includes(currentDomain);
    
    // 更新功能开关按钮显示
    updateToggleButton(isEnabled);
    
    elements.aiBaseUrl.value = config.aiBaseUrl || defaultConfig.aiBaseUrl;
    elements.apiKey.value = config.apiKey || defaultConfig.apiKey;
    elements.aiModel.value = config.aiModel || defaultConfig.aiModel;
    
    // 设置生词本配置
    if (elements.autoAddToVocabulary) {
      elements.autoAddToVocabulary.checked = config.autoAddToVocabulary !== undefined ? config.autoAddToVocabulary : defaultConfig.autoAddToVocabulary;
    }
    if (elements.maxVocabularySize) {
      elements.maxVocabularySize.value = config.maxVocabularySize !== undefined ? config.maxVocabularySize : defaultConfig.maxVocabularySize;
    }
    if (elements.vocabularySortOrder) {
      elements.vocabularySortOrder.value = config.vocabularySortOrder !== undefined ? config.vocabularySortOrder : defaultConfig.vocabularySortOrder;
    }
    
    // 加载生词本数据
    await loadVocabularyTable();
    
    console.log('配置加载成功');
  } catch (error) {
    console.error('加载配置失败:', error);
    showStatusMessage('配置加载失败: ' + error.message, 'error');
  }
}

// 保存配置
async function saveConfig() {
  try {
    // 检查元素是否已初始化
    if (!elements) {
      throw new Error('DOM元素未初始化');
    }
    
    // 获取表单数据
    const newConfig = {
      aiBaseUrl: elements.aiBaseUrl.value.trim(),
      apiKey: elements.apiKey.value.trim(),
      aiModel: elements.aiModel.value.trim() || defaultConfig.aiModel
    };
    
    // 获取生词本设置
    if (elements.autoAddToVocabulary) {
      newConfig.autoAddToVocabulary = elements.autoAddToVocabulary.checked;
    }
    if (elements.maxVocabularySize) {
      const maxSize = parseInt(elements.maxVocabularySize.value, 10);
      if (!isNaN(maxSize) && maxSize >= 10 && maxSize <= 1000) {
        newConfig.maxVocabularySize = maxSize;
      } else {
        showStatusMessage('最大生词数量必须在10-1000之间', 'error');
        elements.maxVocabularySize.focus();
        return false;
      }
    }
    if (elements.vocabularySortOrder) {
      newConfig.vocabularySortOrder = elements.vocabularySortOrder.value;
    }
    
    // 验证配置（如果当前域名已启用，则需要验证API配置）
    const config = await chrome.storage.sync.get(['whitelist']);
    const whitelist = config.whitelist || [];
    const isCurrentDomainEnabled = whitelist.includes(currentDomain);
    
    if (isCurrentDomainEnabled && !newConfig.aiBaseUrl) {
      showStatusMessage('请填写AI Base URL', 'error');
      elements.aiBaseUrl.focus();
      return false;
    }
    
    if (isCurrentDomainEnabled && !newConfig.apiKey) {
      showStatusMessage('请填写API Key', 'error');
      elements.apiKey.focus();
      return false;
    }
    
    // 验证URL格式
    if (newConfig.aiBaseUrl) {
      try {
        new URL(newConfig.aiBaseUrl);
      } catch (error) {
        showStatusMessage('AI Base URL格式不正确', 'error');
        elements.aiBaseUrl.focus();
        return false;
      }
    }
    
    // 保存到chrome.storage
    await chrome.storage.sync.set(newConfig);
    
    console.log('配置保存成功:', newConfig);
    showStatusMessage('设置已自动保存', 'success');
    
    // 通知所有内容脚本配置已更新
    await notifyConfigUpdate(newConfig);
    
    // 测试API连接（异步进行，不影响保存）
    testApiConnection(newConfig);
    
    return true;
    
  } catch (error) {
    console.error('保存配置失败:', error);
    showStatusMessage('保存失败: ' + error.message, 'error');
    return false;
  }
}

// 测试API连接
async function testApiConnection(config) {
  // 检查基本配置（不再需要检查 isEnabled）
  
  if (!config.aiBaseUrl) {
    showStatusMessage('请填写AI Base URL', 'error');
    return false;
  }
  
  if (!config.apiKey) {
    showStatusMessage('请填写API Key', 'error');
    return false;
  }
  
  try {
    console.log('正在测试API连接...');
    showStatusMessage('正在测试连接...', 'success');
    
    // 验证URL格式
    let baseUrl;
    try {
      baseUrl = new URL(config.aiBaseUrl);
      // 移除末尾的斜杠
      baseUrl = baseUrl.toString();
      if (baseUrl.endsWith('/')) {
        baseUrl = baseUrl.slice(0, -1);
      }
    } catch (urlError) {
      showStatusMessage('AI Base URL格式不正确，请输入完整的URL（如：https://api.example.com）', 'error');
      return false;
    }
    
    const apiUrl = `${baseUrl}/chat/completions`;
    
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${config.apiKey}`
      },
      body: JSON.stringify({
        model: config.aiModel || defaultConfig.aiModel,
        messages: [{ role: 'user', content: 'test' }],
        max_tokens: 1
      })
    });
    
    if (response.ok) {
      console.log('API连接测试成功');
      showStatusMessage('连接测试成功！API服务正常', 'success');
      return true;
    } else {
      let errorMessage = '';
      
      // 根据HTTP状态码提供更友好的错误信息
      switch (response.status) {
        case 400:
          errorMessage = '请求参数错误：请检查API Key和模型名称是否正确';
          break;
        case 401:
          errorMessage = '身份验证失败：请检查API Key是否正确';
          break;
        case 403:
          errorMessage = '访问被拒绝：API Key可能没有权限或已过期';
          break;
        case 404:
          errorMessage = 'API地址不存在：请检查AI Base URL是否正确';
          break;
        case 429:
          errorMessage = '请求过于频繁：API调用频率超限，请稍后再试';
          break;
        case 500:
        case 502:
        case 503:
        case 504:
          errorMessage = '服务器错误：AI服务暂时不可用，请稍后再试';
          break;
        default:
          errorMessage = `连接测试失败 (HTTP ${response.status})`;
      }
      
      // 尝试获取更详细的错误信息
      try {
        const errorData = await response.json();
        if (errorData.error && errorData.error.message) {
          // 如果错误信息太长，只显示前100个字符
          const detailedError = errorData.error.message;
          if (detailedError.length > 100) {
            errorMessage += ` - ${detailedError.substring(0, 100)}...`;
          } else {
            errorMessage += ` - ${detailedError}`;
          }
        }
      } catch (e) {
        // 如果无法解析错误响应，使用状态码对应的错误信息
      }
      
      console.warn('API连接测试失败:', response.status, errorMessage);
      showStatusMessage(errorMessage, 'error');
      return false;
    }
  } catch (error) {
    let errorMessage = '';
    
    // 根据错误类型提供更友好的错误信息
    if (error.name === 'TypeError' && error.message.includes('Failed to fetch')) {
      errorMessage = '网络连接失败：请检查网络连接或AI Base URL是否可访问';
    } else if (error.name === 'AbortError') {
      errorMessage = '请求超时：AI服务响应时间过长，请稍后再试';
    } else if (error.name === 'TypeError' && error.message.includes('NetworkError')) {
      errorMessage = '网络错误：无法连接到AI服务，请检查URL是否正确';
    } else {
      errorMessage = `连接测试错误: ${error.message}`;
    }
    
    console.warn('API连接测试错误:', error);
    showStatusMessage(errorMessage, 'error');
    return false;
  }
}

// 手动测试连接按钮处理函数
async function handleTestConnection() {
  // 检查元素是否已初始化
  if (!elements || !elements.testConnectionBtn) {
    console.error('测试连接按钮元素未初始化');
    return;
  }
  
  // 禁用按钮防止重复点击
  elements.testConnectionBtn.disabled = true;
  elements.testConnectionBtn.textContent = '测试中...';
  
  try {
    // 获取当前表单配置
    const config = {
      aiBaseUrl: elements.aiBaseUrl.value.trim(),
      apiKey: elements.apiKey.value.trim(),
      aiModel: elements.aiModel.value.trim() || defaultConfig.aiModel
    };
    
    // 执行连接测试
    await testApiConnection(config);
  } finally {
    // 恢复按钮状态
    elements.testConnectionBtn.disabled = false;
    elements.testConnectionBtn.textContent = '测试连接';
  }
}

// 通知所有内容脚本配置更新
async function notifyConfigUpdate(config) {
  try {
    const tabs = await chrome.tabs.query({});
    
    // 向所有标签页发送配置更新消息
    const promises = tabs.map(tab => {
      if (tab.id) {
        return chrome.tabs.sendMessage(tab.id, {
          action: 'configUpdated',
          changes: {
            aiBaseUrl: { newValue: config.aiBaseUrl },
            apiKey: { newValue: config.apiKey },
            aiModel: { newValue: config.aiModel }
          }
        }).catch(() => {
          // 忽略无法发送消息的标签页（如chrome://页面）
          return null;
        });
      }
    });
    
    await Promise.all(promises);
    console.log('配置更新通知已发送');
    
  } catch (error) {
    console.error('发送配置更新通知失败:', error);
    // 不显示错误，因为某些页面可能无法接收消息
  }
}

// 通知当前标签页配置更新
async function notifyCurrentTabConfigUpdate(isEnabled) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.id) {
      await chrome.tabs.sendMessage(tab.id, {
        action: 'whitelistUpdated',
        isEnabled: isEnabled,
        domain: currentDomain
      }).catch(() => {
        console.log('无法通知当前标签页');
      });
    }
  } catch (error) {
    console.error('通知当前标签页失败:', error);
  }
}


// 处理配置变更（即时保存）
async function handleConfigChange() {
  // 防抖处理，避免频繁保存
  if (handleConfigChange.timeout) {
    clearTimeout(handleConfigChange.timeout);
  }
  
  handleConfigChange.timeout = setTimeout(async () => {
    await saveConfig();
  }, 500); // 500ms 防抖
}

// 当前排序状态
let currentSortField = 'addTime';
let currentSortOrder = 'desc'; // 'asc' 或 'desc'

// 获取排序图标
function getSortIcon(field) {
  if (currentSortField === field) {
    return currentSortOrder === 'asc' ? '↑' : '↓';
  }
  return '';
}

// 处理排序
async function handleSort(field) {
  // 如果点击的是当前排序字段，则切换排序顺序
  if (currentSortField === field) {
    currentSortOrder = currentSortOrder === 'asc' ? 'desc' : 'asc';
  } else {
    // 否则，设置新的排序字段，默认为降序
    currentSortField = field;
    currentSortOrder = 'desc';
  }
  
  // 更新vocabularyManager的排序配置
  let configSortOrder;
  if (field === 'word') {
    configSortOrder = 'alphabetical';
  } else if (field === 'useCount') {
    configSortOrder = 'frequency';
  } else {
    configSortOrder = 'recent';
  }
  
  // 更新排序选择器
  if (elements.vocabularySortOrder) {
    elements.vocabularySortOrder.value = configSortOrder;
  }
  
  // 保存配置
  await saveConfig();
  
  // 重新加载表格
  await loadVocabularyTable();
}

// 显示单词详情
function showWordDetail(wordData) {
  const addDate = new Date(wordData.addTime);
  const formattedDate = `${addDate.getFullYear()}-${String(addDate.getMonth() + 1).padStart(2, '0')}-${String(addDate.getDate()).padStart(2, '0')} ${String(addDate.getHours()).padStart(2, '0')}:${String(addDate.getMinutes()).padStart(2, '0')}`;
  
  const detailHtml = `
    <div class="word-detail">
      <h3>${wordData.word}</h3>
      <p><strong>翻译：</strong>${wordData.translation}</p>
      <p><strong>例句：</strong>${wordData.example || '无'}</p>
    </div>
  `;
  
  // 创建模态框显示详情
  const modal = document.createElement('div');
  modal.className = 'word-detail-modal';
  modal.innerHTML = `
    <div class="modal-content">
      <span class="close-modal">&times;</span>
      ${detailHtml}
    </div>
  `;
  
  document.body.appendChild(modal);
  
  // 添加关闭事件
  const closeModal = modal.querySelector('.close-modal');
  closeModal.addEventListener('click', function() {
    document.body.removeChild(modal);
  });
  
  // 点击模态框外部关闭
  modal.addEventListener('click', function(e) {
    if (e.target === modal) {
      document.body.removeChild(modal);
    }
  });
}

// 加载生词本表格
async function loadVocabularyTable() {
  try {
    // 检查元素是否已初始化
    if (!elements) {
      console.error('DOM元素未初始化');
      return;
    }
    
    // 获取生词本表格容器
    const tableContainer = document.querySelector('.vocabulary-table-container');
    if (!tableContainer) {
      console.error('生词本表格容器未找到');
      return;
    }
    
    // 获取排序后的生词列表
    const vocabulary = await vocabularyManager.getSortedVocabulary();
    
    // 清空表格
    tableContainer.innerHTML = '';
    
    if (vocabulary.length === 0) {
      // 生词本为空，显示提示信息
      tableContainer.innerHTML = '<div class="empty-vocabulary">生词本为空，开始添加生词吧！</div>';
      return;
    }
    
    // 创建表格
    const table = document.createElement('table');
    table.className = 'vocabulary-table';
    
    // 创建表头
    const thead = document.createElement('thead');
    thead.innerHTML = `
      <tr>
        <th>单词</th>
        <th>翻译</th>
        <th>例句</th>
        <th>操作</th>
      </tr>
    `;
    table.appendChild(thead);
    
    // 创建表体
    const tbody = document.createElement('tbody');
    vocabulary.forEach(item => {
      const row = document.createElement('tr');
      
      // 格式化日期
      const addDate = new Date(item.addTime);
      const formattedDate = `${addDate.getFullYear()}-${String(addDate.getMonth() + 1).padStart(2, '0')}-${String(addDate.getDate()).padStart(2, '0')}`;
      
      row.innerHTML = `
        <td class="word-cell">${item.word}</td>
        <td class="translation-cell">${item.translation}</td>
        <td class="example-cell"><span title="${item.example}">${item.example || '-'}</span></td>
        <td class="action-cell">
          <button class="btn-delete" data-word="${item.word}">删除</button>
        </td>
      `;
      
      tbody.appendChild(row);
    });
    
    table.appendChild(tbody);
    tableContainer.appendChild(table);
    
    // 绑定删除按钮事件
    const deleteButtons = tableContainer.querySelectorAll('.btn-delete');
    deleteButtons.forEach(button => {
      button.addEventListener('click', handleDeleteWord);
    });
    
    console.log('生词本表格加载完成');
  } catch (error) {
    console.error('加载生词本表格失败:', error);
    showStatusMessage('加载生词本失败: ' + error.message, 'error');
  }
}

// 处理删除生词
async function handleDeleteWord(event) {
  try {
    const word = event.target.dataset.word;
    if (!word) {
      console.error('未找到要删除的单词');
      return;
    }
    
    if (confirm(`确定要删除单词 "${word}" 吗？`)) {
      const success = await vocabularyManager.deleteWord(word);
      if (success) {
        showStatusMessage(`单词 "${word}" 已删除`, 'success');
        // 重新加载生词本表格
        await loadVocabularyTable();
      } else {
        showStatusMessage(`删除单词 "${word}" 失败`, 'error');
      }
    }
  } catch (error) {
    console.error('删除生词失败:', error);
    showStatusMessage('删除生词失败: ' + error.message, 'error');
  }
}

// 处理清空生词本
async function handleClearVocabulary() {
  try {
    const vocabulary = await vocabularyManager.getVocabulary();
    
    if (vocabulary.length === 0) {
      showStatusMessage('生词本已经为空', 'error');
      return;
    }
    
    if (confirm(`确定要清空生词本吗？此操作将删除所有 ${vocabulary.length} 个生词，且无法恢复。`)) {
      const success = await vocabularyManager.clearVocabulary();
      if (success) {
        showStatusMessage('生词本已清空', 'success');
        // 重新加载生词本表格
        await loadVocabularyTable();
      } else {
        showStatusMessage('清空生词本失败', 'error');
      }
    }
  } catch (error) {
    console.error('清空生词本失败:', error);
    showStatusMessage('清空生词本失败: ' + error.message, 'error');
  }
}

// 监听storage变化（其他页面修改配置时同步更新）
chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === 'sync') {
    // 如果有变化，重新加载配置
    if (changes.whitelist || changes.aiBaseUrl || changes.apiKey || changes.aiModel) {
      loadConfig();
      console.log('检测到配置变化，已同步更新');
    }
  }
});

// 页面加载完成后初始化
document.addEventListener('DOMContentLoaded', () => {
  // 初始化DOM元素引用
  elements = {
    toggleButton: document.getElementById('toggleButton'),
    aiBaseUrl: document.getElementById('aiBaseUrl'),
    apiKey: document.getElementById('apiKey'),
    aiModel: document.getElementById('aiModel'),
    autoAddToVocabulary: document.getElementById('autoAddToVocabulary'),
    maxVocabularySize: document.getElementById('maxVocabularySize'),
    vocabularySortOrder: document.getElementById('vocabularySortOrder'),
    form: document.getElementById('optionsForm'),
    testConnectionBtn: document.getElementById('testConnectionBtn'),
    statusMessage: document.getElementById('statusMessage')
  };
  
  // 验证所有元素是否找到
  const missingElements = Object.keys(elements).filter(key => !elements[key]);
  if (missingElements.length > 0) {
    console.error('以下DOM元素未找到:', missingElements);
    showStatusMessage('页面初始化失败，缺少必要的DOM元素', 'error');
    return;
  }
  
  // 加载现有配置
  loadConfig();
  
  // 绑定事件监听器 - 即时保存
  elements.form.addEventListener('submit', (e) => e.preventDefault()); // 阻止表单提交
  elements.testConnectionBtn.addEventListener('click', handleTestConnection);
  
  // 绑定功能开关按钮事件
  if (elements.toggleButton) {
    elements.toggleButton.addEventListener('click', handleToggleButton);
  }
  
  // 初始化手风琴效果
  initAccordions();
  
  // 为所有配置项添加即时保存监听器
  elements.aiBaseUrl.addEventListener('input', handleConfigChange);
  elements.apiKey.addEventListener('input', handleConfigChange);
  elements.aiModel.addEventListener('input', handleConfigChange);
  elements.autoAddToVocabulary.addEventListener('change', handleConfigChange);
  elements.maxVocabularySize.addEventListener('input', handleConfigChange);
  elements.vocabularySortOrder.addEventListener('change', handleConfigChange);
  
  // 绑定生词本管理按钮事件
  const clearVocabularyBtn = document.getElementById('clearVocabularyBtn');
  if (clearVocabularyBtn) {
    clearVocabularyBtn.addEventListener('click', handleClearVocabulary);
  }
  
  // 输入框实时验证
  elements.aiBaseUrl.addEventListener('input', () => {
    const url = elements.aiBaseUrl.value.trim();
    if (url && !url.startsWith('http://') && !url.startsWith('https://')) {
      elements.aiBaseUrl.style.borderColor = '#f44336';
    } else {
      elements.aiBaseUrl.style.borderColor = '#ddd';
    }
  });
  
  console.log('配置页面已初始化');
});

// 页面卸载时的清理
window.addEventListener('beforeunload', () => {
  // 可以在这里添加清理逻辑
  console.log('配置页面即将卸载');
});