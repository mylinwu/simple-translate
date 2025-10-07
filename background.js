// 后台服务工作者 - 处理AI API调用和配置管理

// 监听来自内容脚本的消息
// 新功能：现在消息监听器可以处理包含上下文信息的翻译请求
// 当用户选择文本时，content.js会发送包含text和context的消息
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'translate') {
    // 异步处理翻译请求
    // 新功能：现在handleTranslation函数接收两个参数：text（选中的文本）和context（上下文）
    handleTranslation(request.text, request.context)
      .then(translation => {
        sendResponse({ success: true, translation: translation });
      })
      .catch(error => {
        sendResponse({ success: false, error: error });
      });
    
    // 返回true表示异步响应
    return true;
  }
});

// 处理翻译逻辑
// 新功能：现在函数接收context参数，用于提供翻译上下文
async function handleTranslation(text, context = '') {
  try {
    // 获取用户配置
    const config = await chrome.storage.sync.get(['isEnabled', 'aiBaseUrl', 'apiKey', 'aiModel']);
    
    // 检查功能是否启用
    if (!config.isEnabled) {
      throw new Error('翻译功能已禁用');
    }
    
    // 验证配置
    if (!config.aiBaseUrl || !config.apiKey) {
      throw new Error('AI配置不完整，请先设置API配置');
    }
    
    // 验证URL格式
    try {
      new URL(config.aiBaseUrl);
    } catch (error) {
      throw new Error('AI Base URL格式不正确');
    }
    
    // 使用配置的模型或默认值
    const model = config.aiModel || 'x-ai/grok-4-fast';
    
    // 构建提示词
    // 新功能：根据是否有上下文信息，使用不同的提示词格式
    // 如果有上下文，使用新的格式："请翻译单词 ${text} 在句子 "${context}" 中的中文意思，仅返回"单词"的翻译结果，不要有任何其他内容"
    // 如果没有上下文，使用原来的格式
    let prompt;
    if (context && context.trim()) {
      // 如果有上下文，使用新的提示词格式
      // 这种格式有助于AI理解单词在特定上下文中的含义，提高翻译准确性
      prompt = `请翻译单词 ${text} 在句子 "${context}" 中的中文意思，仅返回"${text}"的翻译结果，不要有任何其他内容！！！`;
    } else {
      // 如果没有上下文，使用原来的提示词格式
      prompt = `请将以下英文单词或短语翻译成中文，仅返回翻译结果，不要有任何其他内容：${text}`;
    }
    console.log(prompt);
    
    // 构建API请求
    const requestBody = {
      model: model,
      messages: [
        {
          role: 'user',
          content: prompt
        }
      ],
      max_tokens: 100,
      temperature: 0.3
    };
    
    console.log('发送翻译请求:', { url: config.aiBaseUrl, model, text });
    
    const response = await fetch(`${config.aiBaseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${config.apiKey}`
      },
      body: JSON.stringify(requestBody)
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      console.error('API响应错误:', response.status, errorText);
      throw new Error(`API请求失败: ${response.status} - ${response.statusText}`);
    }
    
    const data = await response.json();
    console.log('API响应数据:', data);
    
    // 提取翻译结果
    if (data.choices && data.choices[0] && data.choices[0].message) {
      const translation = data.choices[0].message.content.trim();
      if (!translation) {
        throw new Error('翻译结果为空');
      }
      return translation;
    } else {
      console.error('无法解析的API响应结构:', data);
      throw new Error('无法解析API响应：响应格式不正确');
    }
    
  } catch (error) {
    console.error('翻译处理错误:', error);
    throw error;
  }
}

// 监听配置变化，通知所有标签页
chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === 'sync' && (changes.isEnabled || changes.aiBaseUrl || changes.apiKey)) {
    // 通知所有内容脚本配置已更新
    chrome.tabs.query({}, (tabs) => {
      tabs.forEach(tab => {
        if (tab.id) {
          chrome.tabs.sendMessage(tab.id, {
            action: 'configUpdated',
            changes: changes
          }).catch(() => {
            // 忽略无法发送消息的标签页错误
          });
        }
      });
    });
  }
});

// 服务工作者启动时的初始化
chrome.runtime.onStartup.addListener(() => {
  console.log('AI翻译插件服务工作者已启动');
});

chrome.runtime.onInstalled.addListener(() => {
  console.log('AI翻译插件已安装');
  
  // 设置默认配置
  chrome.storage.sync.get(['isEnabled'], (result) => {
    if (result.isEnabled === undefined) {
      chrome.storage.sync.set({
        isEnabled: true,
        aiBaseUrl: '',
        apiKey: '',
        aiModel: 'glm-4.5-air'
      });
    }
  });
});