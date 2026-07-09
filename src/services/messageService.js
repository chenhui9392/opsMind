/**
 * 消息管理服务 - 负责工单导航和会话管理
 * 聊天消息相关功能已迁移到 chatMessageService
 */
import { getHistoryOrderDetail } from '../api'
import { createMessageObject, convertHistoryToMessages } from '../utils/messageUtils'
import chatMessageService from './chatMessageService'

class MessageService {
  constructor() {
    // 委托给 chatMessageService 的状态
    this.chatService = chatMessageService
    // 本地缓存用户提交的反馈状态（解决切换会话后状态回退的问题）
    this.feedbackRecordCache = {}
    // 本地缓存用户提交的满意度评价（解决切换会话后状态回退的问题）
    this.customerSatisfactionCache = {}
  }

  /**
   * 缓存反馈状态
   * @param {string} orderId - 工单ID
   * @param {string} feedbackRecord - 反馈状态
   */
  cacheFeedbackRecord(orderId, feedbackRecord) {
    if (orderId) {
      this.feedbackRecordCache[orderId] = feedbackRecord
    }
  }

  /**
   * 缓存满意度评价
   * @param {string} orderId - 工单ID
   * @param {string} customerSatisfaction - 满意度评价
   */
  cacheCustomerSatisfaction(orderId, customerSatisfaction) {
    if (orderId) {
      this.customerSatisfactionCache[orderId] = customerSatisfaction
    }
  }

  /**
   * 初始化消息服务
   * @param {Array} initialMessages - 初始消息
   */
  init(initialMessages) {
    this.chatService.init(initialMessages)
  }

  /**
   * 选择工单
   * @param {Object} order - 工单对象
   * @returns {Promise<Array>} - 消息列表
   */
  async selectOrder(order) {
    this.chatService.currentChatSession = 0
    this.chatService.isNewSession = false

    if (!order?.conversationId) {
      console.warn('[messageService] selectOrder: order.conversationId 为空', order)
    }

    // 使用规范化方法写入，确保空值统一处理并同步到 sessionConfigStore
    this.chatService.saveConversationId(order?.conversationId)
    this.chatService.saveOrderId(order?.id)

    // 保存到 sessionConfigStore，方便 backToCurrentChat 恢复
    if (!this.chatService.sessionConfigStore[0]) {
      this.chatService.sessionConfigStore[0] = {}
    }
    this.chatService.sessionConfigStore[0].conversationId = order?.conversationId || null
    this.chatService.sessionConfigStore[0].orderId = order?.id || null

    // 获取工单详情
    try {
      const response = await getHistoryOrderDetail(order.conversationId)
      if (response) {
        // 将详情数据转换为消息格式
        const messages = convertHistoryToMessages(response)
        // 保存到消息存储
        this.chatService.messageStore[order.id] = [...messages]
        return messages
      } else {
        // 如果获取失败，显示默认消息
        const messages = [
          {
            sender: 'bot',
            text: `无法加载工单"${order.orderTitle}"的历史记录。`,
            time: new Date().toLocaleString('zh-CN'),
            images: []
          }
        ]
        this.chatService.messageStore[order.id] = [...messages]
        return messages
      }
    } catch (error) {
      const messages = [
        {
          sender: 'bot',
          text: `加载工单"${order.orderTitle}"失败，请稍后重试。`,
          time: new Date().toLocaleString('zh-CN'),
          images: []
        }
      ]
      this.chatService.messageStore[order.id] = [...messages]
      return messages
    }
  }

  /**
   * 回到当前聊天会话
   * @param {Array} initialMessages - 初始消息
   * @returns {Object} - 包含消息和会话信息的对象
   */
  backToCurrentChat(initialMessages) {
    // 使用 activeChatSession 而不是 currentChatSession，因为后者在查看历史工单时会被改变
    const targetSessionId = this.chatService.activeChatSession

    if (this.chatService.messageStore[targetSessionId]) {
      // 从缓存中获取当前会话的消息
      this.chatService.isNewSession = this.chatService.messageStore[targetSessionId].length === 1
      // 恢复当前会话ID
      this.chatService.currentChatSession = targetSessionId
      // 恢复会话配置（业务类型、系统、模块等）
      const config = this.chatService.sessionConfigStore[targetSessionId] || {}
      this.chatService.currentBusinessType = config.businessType || ''
      this.chatService.currentSystemName = config.systemName || ''
      this.chatService.currentModuleName = config.moduleName || ''
      // 恢复 conversationId 和 orderId
      this.chatService.currentConversationId = config.conversationId || null
      this.chatService.currentOrderId = config.orderId || null
      return {
        messages: [...this.chatService.messageStore[targetSessionId]],
        selectedContact: targetSessionId,
        showInput: true,
        isNewSession: this.chatService.messageStore[targetSessionId].length === 1,
        businessType: this.chatService.currentBusinessType,
        systemName: this.chatService.currentSystemName,
        moduleName: this.chatService.currentModuleName,
        conversationId: this.chatService.currentConversationId,
        orderId: this.chatService.currentOrderId
      }
    } else {
      // 如果没有当前聊天会话，使用默认会话 (ID 为 0)
      if (!this.chatService.messageStore[0]) {
        this.chatService.messageStore[0] = initialMessages
        this.chatService.isNewSession = true
      }

      this.chatService.currentChatSession = 0
      this.chatService.activeChatSession = 0
      // 恢复会话 0 的配置
      const config = this.chatService.sessionConfigStore[0] || {}
      this.chatService.currentBusinessType = config.businessType || ''
      this.chatService.currentSystemName = config.systemName || ''
      this.chatService.currentModuleName = config.moduleName || ''
      // 恢复 conversationId 和 orderId
      this.chatService.currentConversationId = config.conversationId || null
      this.chatService.currentOrderId = config.orderId || null

      return {
        messages: this.chatService.messageStore[0],
        selectedContact: 0,
        showInput: true,
        isNewSession: this.chatService.isNewSession,
        businessType: this.chatService.currentBusinessType,
        systemName: this.chatService.currentSystemName,
        moduleName: this.chatService.currentModuleName,
        conversationId: this.chatService.currentConversationId,
        orderId: this.chatService.currentOrderId
      }
    }
  }

  /**
   * 处理导航到会话
   * @param {number} sessionId - 会话 ID
   * @param {Array} historyOrders - 历史工单列表
   * @returns {Promise<Array>} - 消息列表
   */
  async handleNavigateToSession(sessionId, historyOrders) {
    // 选择对应的会话
    let order = historyOrders.find(contact => contact.id === sessionId)
    if (!order) {
      return []
    }
    return this.selectOrder(order)
  }

  /**
   * 获取当前是否为新会话状态 - 委托给 chatMessageService
   * @returns {boolean} - 是否为新会话
   */
  getIsNewSession() {
    return this.chatService.getIsNewSession()
  }
}

// 导出单例
const messageService = new MessageService()
export default messageService
