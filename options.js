// 配置页面逻辑 - 处理用户设置保存和加载

// DOM元素引用（将在DOM加载完成后初始化）
let elements = null;

// 默认配置
const defaultConfig = {
  isEnabled: true,
  aiBaseUrl: '',
  apiKey: '',
  aiModel: 'x-ai/grok-4-fast'
};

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
  
  // 3秒后自动隐藏
  setTimeout(() => {
    statusEl.classList.remove('show');
  }, 3000);
}

// 加载配置
async function loadConfig() {
  try {
    const config = await chrome.storage.sync.get(['isEnabled', 'aiBaseUrl', 'apiKey', 'aiModel']);
    
    // 检查元素是否已初始化
    if (!elements) {
      console.error('DOM元素未初始化');
      return;
    }
    
    // 设置表单值
    elements.isEnabled.checked = config.isEnabled !== undefined ? config.isEnabled : defaultConfig.isEnabled;
    elements.aiBaseUrl.value = config.aiBaseUrl || defaultConfig.aiBaseUrl;
    elements.apiKey.value = config.apiKey || defaultConfig.apiKey;
    elements.aiModel.value = config.aiModel || defaultConfig.aiModel;
    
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
      isEnabled: elements.isEnabled.checked,
      aiBaseUrl: elements.aiBaseUrl.value.trim(),
      apiKey: elements.apiKey.value.trim(),
      aiModel: elements.aiModel.value.trim() || defaultConfig.aiModel
    };
    
    // 验证配置
    if (newConfig.isEnabled && !newConfig.aiBaseUrl) {
      showStatusMessage('请填写AI Base URL', 'error');
      elements.aiBaseUrl.focus();
      return false;
    }
    
    if (newConfig.isEnabled && !newConfig.apiKey) {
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
    showStatusMessage('设置已保存成功！', 'success');
    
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
  // 检查基本配置
  if (!config.isEnabled) {
    showStatusMessage('请先启用AI翻译功能', 'error');
    return false;
  }
  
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
      isEnabled: elements.isEnabled.checked,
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
            isEnabled: { newValue: config.isEnabled },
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

// 重置配置
async function resetConfig() {
  if (confirm('确定要重置所有设置为默认值吗？')) {
    try {
      // 检查元素是否已初始化
      if (!elements) {
        throw new Error('DOM元素未初始化');
      }
      
      // 重置为默认值
      elements.isEnabled.checked = defaultConfig.isEnabled;
      elements.aiBaseUrl.value = defaultConfig.aiBaseUrl;
      elements.apiKey.value = defaultConfig.apiKey;
      elements.aiModel.value = defaultConfig.aiModel;
      
      // 保存重置后的配置
      await chrome.storage.sync.set(defaultConfig);
      
      // 通知内容脚本
      await notifyConfigUpdate(defaultConfig);
      
      showStatusMessage('设置已重置为默认值', 'success');
      console.log('配置已重置');
      
    } catch (error) {
      console.error('重置配置失败:', error);
      showStatusMessage('重置失败: ' + error.message, 'error');
    }
  }
}

// 表单提交处理
async function handleFormSubmit(event) {
  event.preventDefault();
  
  // 检查元素是否已初始化
  if (!elements || !elements.saveBtn) {
    console.error('保存按钮元素未初始化');
    return;
  }
  
  // 禁用保存按钮防止重复提交
  elements.saveBtn.disabled = true;
  elements.saveBtn.textContent = '保存中...';
  
  try {
    const success = await saveConfig();
    if (success) {
      // 保存成功，可以关闭页面或保持打开
      console.log('配置保存完成');
    }
  } finally {
    // 恢复按钮状态
    elements.saveBtn.disabled = false;
    elements.saveBtn.textContent = '保存设置';
  }
}

// 监听storage变化（其他页面修改配置时同步更新）
chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === 'sync') {
    // 如果有变化，重新加载配置
    if (changes.isEnabled || changes.aiBaseUrl || changes.apiKey || changes.aiModel) {
      loadConfig();
      console.log('检测到配置变化，已同步更新');
    }
  }
});

// 页面加载完成后初始化
document.addEventListener('DOMContentLoaded', () => {
  // 初始化DOM元素引用
  elements = {
    isEnabled: document.getElementById('isEnabled'),
    aiBaseUrl: document.getElementById('aiBaseUrl'),
    apiKey: document.getElementById('apiKey'),
    aiModel: document.getElementById('aiModel'),
    form: document.getElementById('optionsForm'),
    resetBtn: document.getElementById('resetBtn'),
    saveBtn: document.getElementById('saveBtn'),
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
  
  // 绑定事件监听器
  elements.form.addEventListener('submit', handleFormSubmit);
  elements.resetBtn.addEventListener('click', resetConfig);
  elements.testConnectionBtn.addEventListener('click', handleTestConnection);
  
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