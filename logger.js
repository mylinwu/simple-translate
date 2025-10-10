// 日志工具 - 封装console.log并提供开关控制

// 日志开关常量 - 设置为false可以关闭所有日志输出
const ENABLE_LOGGING = false;

/**
 * 日志工具对象
 */
const Logger = {
  /**
   * 普通日志
   * @param {...any} args - 日志参数
   */
  log(...args) {
    if (ENABLE_LOGGING) {
      console.log(...args);
    }
  },

  /**
   * 错误日志
   * @param {...any} args - 日志参数
   */
  error(...args) {
    if (ENABLE_LOGGING) {
      console.error(...args);
    }
  },

  /**
   * 警告日志
   * @param {...any} args - 日志参数
   */
  warn(...args) {
    if (ENABLE_LOGGING) {
      console.warn(...args);
    }
  },

  /**
   * 信息日志
   * @param {...any} args - 日志参数
   */
  info(...args) {
    if (ENABLE_LOGGING) {
      console.info(...args);
    }
  },

  /**
   * 调试日志
   * @param {...any} args - 日志参数
   */
  debug(...args) {
    if (ENABLE_LOGGING) {
      console.debug(...args);
    }
  }
};
