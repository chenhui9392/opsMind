<template>
  <div class="chat-content">
    <MessageList
      ref="messageList"
      :messages="messages"
      :conversation-id="conversationId"
      :order-id="orderId"
      :all-forms-disabled="allFormsDisabled"
      :order-feedback-record="orderFeedbackRecord"
      :order-unresolved-inquiry="orderUnresolvedInquiry"
      @file-click="downloadFile"
      @form-submit="handleFormSubmit"
      @submit-success="handleSubmitSuccess"
      @feedback-updated="handleFeedbackUpdated"
      @refresh-order="handleSatisfactionSuccess"
    />

    <!-- 满意度评价卡片 -->
    <SatisfactionCard
      v-if="shouldShowSatisfaction"
      :order-id="orderId"
      :conversation-id="conversationId"
      :disabled="satisfactionDisabled"
      :customer-satisfaction="satisfactionValue"
      @submit-success="handleSatisfactionSuccess"
    />

    <!-- 消息发送区 -->
    <ChatInput
      ref="chatInputRef"
      v-if="showInput"
      @send="handleSend"
      @stop="handleStop"
      @show-error="handleShowError"
      :isSending="isSendingLocal"
      :isNewSession="isNewSession"
      :systemName="systemName"
      :moduleName="moduleName"
      :isInputDisabled="isInputDisabled"
    />


  </div>
</template>

<script setup>
import { ref, watch, onMounted, nextTick, computed } from 'vue'
import ChatInput from './ChatInput.vue'
import MessageList from './MessageList.vue'
import SatisfactionCard from '../common/SatisfactionCard.vue'
import chatMessageService from '../../services/chatMessageService'

// Props
const props = defineProps({
  messages: {
    type: Array,
    default: () => []
  },
  showInput: {
    type: Boolean,
    default: true
  },
  isSending: {
    type: Boolean,
    default: false
  },
  isNewSession: {
    type: Boolean,
    default: false
  },
  isInputDisabled: {
    type: Boolean,
    default: false
  },
  systemName: {
    type: String,
    default: ''
  },
  moduleName: {
    type: String,
    default: ''
  },
  allFormsDisabled: {
    type: Boolean,
    default: false
  },
  orderFeedbackRecord: {
    type: String,
    default: ''
  },
  orderCustomerSatisfaction: {
    type: String,
    default: ''
  },
  orderUnresolvedInquiry: {
    type: String,
    default: ''
  },
  conversationId: {
    type: String,
    default: ''
  },
  orderId: {
    type: String,
    default: ''
  }
})


// Emits
const emit = defineEmits(['update:messages', 'update:isSending', 'update:conversationId', 'stop', 'form-submit', 'submit-success', 'refresh-orders', 'feedback-updated'])

// 响应式数据
const isLoading = ref(false)
const loadingMessageId = ref(null)
const isSendingLocal = ref(false)


// 是否显示满意度评价卡片（优先使用订单对象的值，其次检查消息）
const shouldShowSatisfaction = computed(() => {
  if (props.orderFeedbackRecord === 'RESOLVED') return true
  return props.messages.some(msg => msg.feedbackRecord === 'RESOLVED')
})

// 满意度是否已提交（不可编辑）（优先使用订单对象的值，其次检查消息）
const satisfactionDisabled = computed(() => {
  if (props.orderCustomerSatisfaction) return true
  const msg = props.messages.find(msg => msg.feedbackRecord === 'RESOLVED')
  return !!msg?.customerSatisfaction
})

// 满意度值（优先使用订单对象的值，其次检查消息）
const satisfactionValue = computed(() => {
  if (props.orderCustomerSatisfaction) return props.orderCustomerSatisfaction
  const msg = props.messages.find(msg => msg.feedbackRecord === 'RESOLVED')
  return msg?.customerSatisfaction || ''
})

// 监听会话ID变化，切换会话时清除输入框内容
watch(() => props.conversationId, (newVal, oldVal) => {
  if (newVal && newVal !== oldVal && chatInputRef.value?.clearInput) {
    chatInputRef.value.clearInput()
  }
})

// 模板引用
const messageList = ref(null)
const chatInputRef = ref(null)

/**
 * 处理显示错误提示
 * @param {string} message - 错误消息
 */
const handleShowError = (message) => {
  ElMessage.error(message)
}

/**
 * 处理发送消息
 * @param {Object} data - 消息数据
 */
const handleSend = async (data) => {
  const { text, images, files, businessType, systemName, moduleName } = data

  if (!text && images.length === 0 && files.length === 0) return

  // 记录当前是否为新会话，用于发送成功后判断是否需要刷新历史列表
  const wasNewSession = props.isNewSession

  isSendingLocal.value = true
  emit('update:isSending', true)

  const message = {
    sender: 'user',
    text: text,
    time: new Date().toLocaleString('zh-CN'),
    images: images,
    files: files
  }
  let updatedMessages = [...props.messages, message]

  const loadingMessage = {
    sender: 'bot',
    text: '正在尝试思考您的问题...',
    time: new Date().toLocaleString('zh-CN'),
    images: [],
    isLoading: true
  }
  updatedMessages.push(loadingMessage)
  const loadingMessageId = updatedMessages.length - 1

  emit('update:messages', updatedMessages)
  const currentSessionId = chatMessageService.getCurrentChatSession() || 0
  chatMessageService.saveMessages(currentSessionId, updatedMessages)

  scrollToBottom()

  try {
    const responseMessage = await chatMessageService.handleSendMessage(data)

    updatedMessages = [...props.messages]
    updatedMessages.splice(loadingMessageId, 1, responseMessage)

    emit('update:messages', updatedMessages)

    // 同步服务端返回的 conversationId 到父组件，供表单提交使用
    const serverConversationId = chatMessageService.getCurrentConversationId()
    if (serverConversationId) {
      emit('update:conversationId', serverConversationId)
    }

    // 如果是新会话的首次发送成功，无感知刷新历史会话列表
    if (wasNewSession) {
      emit('refresh-orders', true)
    }
  } catch (error) {
    updatedMessages = [...props.messages]
    updatedMessages.splice(loadingMessageId, 1)

    emit('update:messages', updatedMessages)
  } finally {
    isSendingLocal.value = false
    emit('update:isSending', false)
    const finalSessionId = chatMessageService.getCurrentChatSession() || 0
    chatMessageService.saveMessages(finalSessionId, updatedMessages)
  }
}

/**
 * 滚动到底部
 */
const scrollToBottom = () => {
  nextTick(() => {
    const messageListEl = messageList.value
    if (messageListEl && messageListEl.$el) {
      const container = messageListEl.$el
      container.scrollTop = container.scrollHeight
    }
  })
}

/**
 * 处理中断请求
 */
const handleStop = () => {
  isSendingLocal.value = false
  emit('update:isSending', false)
  emit('stop')
}

/**
 * 下载文件
 * @param {Object} file - 文件对象
 */
const downloadFile = (file) => {
  try {
    if (file.url) {
      const link = document.createElement('a')
      link.href = file.url
      link.download = file.name || 'download'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
    } else {
    }
  } catch (error) {
  }
}

// 监听消息变化
watch(() => props.messages, () => {
  scrollToBottom()
})

// 生命周期钩子
onMounted(() => {
  scrollToBottom()
})

/**
 * 重置级联选择器
 */
const resetCascader = () => {
  if (chatInputRef.value && chatInputRef.value.resetCascader) {
    chatInputRef.value.resetCascader()
  }
}

/**
 * 处理表单提交事件
 * @param {string} eventName - 事件名称
 */
const handleFormSubmit = (eventName) => {
  emit('form-submit', eventName)
}

/**
 * 处理提交成功事件
 * @param {Object} payload - 提交结果数据，可能包含 tip
 */
const handleSubmitSuccess = (payload) => {
  emit('submit-success', payload)
}

/**
 * 处理满意度提交成功
 * 刷新历史会话列表以同步最新评价状态
 */
const handleSatisfactionSuccess = () => {
  emit('refresh-orders')
}

/**
 * 处理反馈更新事件
 * 当用户选择已解决时，禁用输入框
 * @param {Object} payload - 反馈数据
 */
const handleFeedbackUpdated = (payload) => {
  emit('feedback-updated', payload)
}

// 暴露方法给父组件
defineExpose({
  resetCascader,
  scrollToBottom
})
</script>

<style scoped>
.chat-content {
  display: flex;
  flex-direction: column;
  background-color: #ffffff;
  height: 100%;
  position: relative;
}


</style>
