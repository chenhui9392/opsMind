/**
 * 消息相关的工具方法
 */

/**
 * 判断 URL 是否为图片地址
 * @param {string} url - 文件URL
 * @returns {boolean} - 是否为图片
 */
export function isImageUrl(url) {
  if (!url || typeof url !== 'string') return false
  const imageExtensions = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg']
  const extension = url.split('?')[0].split('.').pop().toLowerCase()
  return imageExtensions.includes(extension)
}

/**
 * 从 URL 中提取文件名
 * @param {string} url - 文件URL
 * @returns {string} - 文件名
 */
export function getFileNameFromUrl(url) {
  if (!url || typeof url !== 'string') return '未知文件'
  const path = url.split('?')[0]
  return decodeURIComponent(path.split('/').pop()) || '未知文件'
}

/**
 * 将 pictureUrl 数组分类为图片和文件
 * @param {Array} pictureUrl - 附件URL数组
 * @returns {Object} - { images: string[], files: Array<{name: string, url: string}> }
 */
export function classifyPictureUrls(pictureUrl) {
  if (!Array.isArray(pictureUrl) || pictureUrl.length === 0) {
    return { images: [], files: [] }
  }

  const images = []
  const files = []

  pictureUrl.forEach(item => {
    const url = typeof item === 'string' ? item : (item?.url || '')
    if (!url) return

    if (isImageUrl(url)) {
      images.push(url)
    } else {
      files.push({
        name: typeof item === 'string' ? getFileNameFromUrl(url) : (item?.name || getFileNameFromUrl(url)),
        url: url
      })
    }
  })

  return { images, files }
}

/**
 * 解析 content 内容（与 chatMessageService.parseContent 逻辑一致）
 * @param {string} content - 原始 content 字符串
 * @returns {Object} - 包含 text、hasFull、formInfo、images、files 的对象
 */
export function parseMessageContent(content) {
  const result = {
    text: content || '稍后再试，系统正在全力维修中....',
    hasFull: false,
    formInfo: null,
    rawContent: content, // 保存原始 content 字符串
    images: [],
    files: []
  }

  // content 为空时返回默认提示
  if (!content || content.trim() === '') {
    return result
  }

  // 尝试解析 JSON
  let parsed = null
  try {
    parsed = JSON.parse(content)
  } catch (parseError) {
    // 解析失败，content 不是 JSON，直接显示原始内容
    return result
  }

  // JSON 解析成功，按优先级处理

  // 1. 判断是否有 hasfull 字段
  if (parsed.hasfull !== undefined) {
    // a. hasfull=false 时，显示 tip 内容
    if (parsed.hasfull === false && parsed.tip) {
      result.text = parsed.tip
      return result
    }
    // b. hasfull=true 时，用 formInfo 渲染 a2ui 组件
    if (parsed.hasfull === true && parsed.formInfo) {
      result.hasFull = true
      result.formInfo = parsed.formInfo
      result.text = parsed.input || parsed.message || ''
      return result
    }
  }

  // 2. 判断是否有 question 字段（详情接口历史消息格式）
  if (parsed.question) {
    result.text = parsed.question
    // 处理 pictureUrl 附件字段，区分图片和文件
    if (parsed.pictureUrl && Array.isArray(parsed.pictureUrl) && parsed.pictureUrl.length > 0) {
      const classified = classifyPictureUrls(parsed.pictureUrl)
      result.images = classified.images
      result.files = classified.files
    }
    return result
  }

  // 3. 判断是否有 input 字段
  if (parsed.input) {
    result.text = parsed.input
    return result
  }

  // 4. 判断是否有 message 字段
  if (parsed.message) {
    result.text = parsed.message
    return result
  }

  // 5. 其他情况，尝试使用 tip 字段（兜底）
  if (parsed.tip) {
    result.text = parsed.tip
  }

  return result
}

/**
 * 创建用户消息对象
 * @param {string} text - 消息内容
 * @param {Array} images - 图片URL数组
 * @param {Array} files - 文件数组
 * @returns {Object} - 消息对象
 */
export function createMessage(text, images, files = []) {
  return {
    sender: 'user',
    text: text,
    time: new Date().toLocaleString('zh-CN'),
    images: images,
    files: files
  }
}

/**
 * 创建消息对象
 * @param {string} text - 消息内容
 * @param {string} sender - 发送者
 * @param {Array} images - 图片数组
 * @returns {Object} - 消息对象
 */
export function createMessageObject(text, sender = 'bot', images = []) {
  return {
    sender: sender,
    text: text,
    time: new Date().toLocaleString('zh-CN'),
    images: images
  }
}

/**
 * 将历史记录转换为消息格式
 * @param {Array} historyData - 历史记录数据
 * @returns {Array} - 消息数组
 */
export function convertHistoryToMessages(historyData) {
  if (!Array.isArray(historyData)) {
    return []
  }

  const messages = historyData.map(item => {
    // 使用统一的解析逻辑处理 content
    const parsedResult = parseMessageContent(item.content)

    return {
      id: item.id,
      sender: item.messageType === 'user' ? 'user' : 'bot',
      text: parsedResult.text,
      time: item.createTime || new Date().toLocaleString('zh-CN'),
      images: parsedResult.images || [],
      files: parsedResult.files || [],
      // 新增：表单信息字段
      hasFull: parsedResult.hasFull,
      formInfo: parsedResult.formInfo,
      // 新增：原始 content 字段，用于提交表单时更新数据
      rawContent: parsedResult.rawContent,
      // 新增：后端返回的禁用状态字段
      disabledStatus: item.disabledStatus,
      // 新增：反馈记录和满意度字段
      feedbackRecord: item.feedbackRecord,
      customerSatisfaction: item.customerSatisfaction
    }
  })

  return messages
}

/**
 * 格式化时间
 * @param {Date|string} date - 日期对象或字符串
 * @returns {string} - 格式化后的时间字符串
 */
export function formatTime(date) {
  if (!date) return ''
  const dateObj = typeof date === 'string' ? new Date(date) : date
  return dateObj.toLocaleString('zh-CN')
}
