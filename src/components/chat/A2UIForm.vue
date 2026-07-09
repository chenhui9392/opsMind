<!--
 * @Author: hui.chenn
 * @Description: A2UI 表单渲染组件
 * @Date: 2026-04-29 11:49:56
-->
<template>
  <div class="a2ui-form-container" style="position: relative;">
    <A2UIRoot
      ref="a2uiRootRef"
      @message="handleA2UIMessage"
      @complete="handleA2UIComplete"
    />
    <!-- 提交 loading 遮罩 -->
    <div v-if="isSubmitting" class="form-loading-overlay">
      <div class="form-loading-spinner"></div>
      <div class="form-loading-text">提交中...</div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, nextTick, watch } from 'vue'
import { A2UIRoot } from 'a2ui-vue-engine'
import { submitWorkOrder, updateOrder, updateFormOrder } from '../../api'
import chatMessageService from '../../services/chatMessageService'

// ============================================
// 常量定义
// ============================================

/** 可输入组件类型列表 */
const INPUT_COMPONENT_TYPES = [
  'DateTimeInput',
  'TextField',
  'SelectField',
  'ChoicePicker',
  'NumberField',
  'Checkbox',
  'RadioGroup',
  'Switch',
  'Slider',
  'Textarea',
  'TimePicker',
  'DatePicker'
]

// ============================================
// Props & Emits
// ============================================

const props = defineProps({
  formInfo: {
    type: [String, Array],
    default: null
  },
  hasFull: {
    type: Boolean,
    default: false
  },
  rawContent: {
    type: String,
    default: ''
  },
  disabled: {
    type: Boolean,
    default: false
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

const emit = defineEmits(['form-submit', 'submit-success', 'refresh-order', 'feedback-updated'])

// ============================================
// 响应式数据
// ============================================

const a2uiRootRef = ref(null)
const isSubmitting = ref(false)
const isSubmitted = ref(false)

// ============================================
// 工具方法
// ============================================

/**
 * 根据 path 从 formData 中提取值
 * @param {Object} formData - 表单数据对象
 * @param {string} path - 数据路径，如 '/form/applyDate'
 * @returns {*} - 对应的值
 */
const getFormDataValueByPath = (formData, path) => {
  if (!path || !formData) return undefined

  const pathParts = path.replace(/^\//, '').split('/')
  let current = formData

  for (const part of pathParts) {
    if (current === undefined || current === null) return undefined
    current = current[part]
  }

  return current
}

/**
 * 解析 JSON 字符串或返回原数组
 * @param {string|Array} data - 数据
 * @returns {Array|null} - 解析后的数组
 */
const parseNodeList = (data) => {
  if (!data) return null

  let nodeList = data
  if (typeof data === 'string') {
    try {
      nodeList = JSON.parse(data)
    } catch (e) {
      return null
    }
  }

  return Array.isArray(nodeList) ? nodeList : null
}

/**
 * 从 rawContent 中提取节点数组
 * @param {string} rawContent - 原始 JSON 字符串
 * @returns {Object} - { nodeList, parsedData } 或 null
 */
const extractNodeListFromRawContent = (rawContent) => {
  if (!rawContent) return null

  try {
    const parsedData = JSON.parse(rawContent)
    let nodeList = parsedData.formInfo || parsedData

    if (!Array.isArray(nodeList) && Array.isArray(parsedData)) {
      nodeList = parsedData
    }

    if (!Array.isArray(nodeList)) {
      return null
    }

    return { nodeList, parsedData }
  } catch (e) {
    return null
  }
}

/**
 * 更新节点列表的 value.default 值
 * @param {Array} nodeList - 节点数组
 * @param {Object} formData - 表单数据
 * @returns {Array} - 更新后的节点数组
 */
const updateNodeListDefaultValues = (nodeList, formData) => {
  return nodeList.map(node => {
    if (node.value && node.value.path) {
      const userValue = getFormDataValueByPath(formData, node.value.path)
      node.value.default = userValue !== undefined && userValue !== null ? userValue : ''
    }
    return node
  })
}

/**
 * 重建提交 JSON
 * @param {Object} parsedData - 解析后的数据
 * @param {Array} nodeList - 更新后的节点数组
 * @returns {string} - JSON 字符串
 */
const buildUpdatedSubmitJson = (parsedData, nodeList) => {
  if (parsedData.formInfo) {
    parsedData.formInfo = nodeList
    return JSON.stringify(parsedData)
  }
  return JSON.stringify(nodeList)
}

// ============================================
// 表单渲染方法
// ============================================

/**
 * 禁用节点列表中的可输入组件和按钮
 * @param {Array} nodeList - 节点数组
 * @param {boolean} disableAll - 是否禁用所有可输入组件
 * @returns {Array} - 更新后的节点数组
 */
const disableNodes = (nodeList, disableAll = false) => {
  return nodeList.map(node => {
    // 禁用提交按钮
    if (node.id === 'submit-btn') {
      return { ...node, disabled: true }
    }
    // 禁用所有可输入组件
    if (disableAll && INPUT_COMPONENT_TYPES.includes(node.component)) {
      return { ...node, disabled: true }
    }
    // 禁用按钮组件（有默认值的按钮除外）
    if (disableAll && node.component === 'Button') {
      // 如果按钮有默认值（value.default），则正常显示，不禁用
      if (node.value && node.value.default !== undefined && node.value.default !== null && node.value.default !== '') {
        return node
      }
      return { ...node, disabled: true }
    }
    return node
  })
}

/**
 * 重新渲染表单
 * @param {Array} nodeList - 节点数组
 */
const renderForm = (nodeList) => {
  if (a2uiRootRef.value && nodeList) {
    a2uiRootRef.value.processMessage({
      type: 'node',
      node: nodeList
    })
  }
}

/**
 * 禁用表单所有组件
 */
const disableAllFormComponents = () => {
  const nodeList = parseNodeList(props.formInfo)
  if (nodeList) {
    renderForm(disableNodes(nodeList, true))
  }
}

// ============================================
// 提交工单相关方法
// ============================================

/**
 * 获取当前表单数据
 * @returns {Object} - 表单数据
 */
const getCurrentFormData = () => {
  return a2uiRootRef.value?.getFormData?.() || {}
}

/**
 * 构建提交数据
 * @returns {string|null} - 更新后的 JSON 字符串
 */
const buildSubmitData = () => {
  const extracted = extractNodeListFromRawContent(props.rawContent)
  if (!extracted) return null

  const formData = getCurrentFormData()
  const updatedNodeList = updateNodeListDefaultValues(extracted.nodeList, formData)
  return buildUpdatedSubmitJson(extracted.parsedData, updatedNodeList)
}

/**
 * 处理提交响应
 * @param {Object} result - API 返回结果
 * @param {string} submitJson - 提交时使用的 JSON 字符串，用于保留用户填写的值
 */
const handleSubmitResponse = (result, submitJson) => {
  if (!result || result.code !== 200) return

  isSubmitted.value = true

  // 保存返回的工单ID，供后续反馈更新使用
  if (result.data?.id) {
    chatMessageService.saveOrderId(result.data.id)
  }

  // 解析返回的 content
  const responseContent = result.data?.message?.content
  let parsedContent = null

  if (responseContent) {
    try {
      parsedContent = JSON.parse(responseContent)
    } catch (e) {
    }
  }

  // 禁用所有表单组件（使用包含用户输入的数据，避免丢失已填写的值）
  const extracted = submitJson ? extractNodeListFromRawContent(submitJson) : null
  if (extracted) {
    renderForm(disableNodes(extracted.nodeList, true))
  } else {
    disableAllFormComponents()
  }

  // 根据返回内容触发相应事件
  if (parsedContent?.hasfull === false && parsedContent.tip) {
    emit('submit-success', { tip: parsedContent.tip })
  } else {
    emit('submit-success')
  }
}

/**
 * 从 rawContent 中兜底提取 conversationId
 * @returns {string|null}
 */
const extractConversationIdFromRawContent = () => {
  if (!props.rawContent) return null
  try {
    const parsed = JSON.parse(props.rawContent)
    const possibleKeys = ['conversationId', 'conversation_id', 'chatId', 'sessionId', 'id']
    for (const key of possibleKeys) {
      if (parsed[key]) {
        return String(parsed[key])
      }
    }
  } catch (e) {
  }
  return null
}

/**
 * 获取有效的会话ID
 * 优先使用 prop 传入的值，其次使用 chatMessageService 单例中的值，最后从 rawContent 兜底提取
 */
const getValidConversationId = () => {
  return props.conversationId || chatMessageService.getCurrentConversationId() || extractConversationIdFromRawContent()
}

/**
 * 执行提交工单
 */
const executeSubmitWorkOrder = async () => {
  const submitJson = buildSubmitData()
  if (!submitJson) {
    return
  }

  const currentConversationId = getValidConversationId()
  console.log('[DEBUG] A2UIForm executeSubmitWorkOrder - conversationId:', currentConversationId)

  if (!currentConversationId) {
    ElMessage.warning('当前会话 ID 为空，请重新选择工单后再试')
    return
  }

  const result = await submitWorkOrder({
    submitJson,
    conversationId: currentConversationId,
    systemName: chatMessageService.getCurrentSystemName(),
    userName: chatMessageService.getCurrentUserName()
  })

  handleSubmitResponse(result, submitJson)
}

/**
 * 执行更新表单
 * 调用 updateFormOrder 接口，传入 JSON 与会话ID
 */
const executeUpdateForm = async () => {
  const submitJson = buildSubmitData()
  if (!submitJson) {
    return
  }

  const currentConversationId = getValidConversationId()
  const currentOrderId = props.orderId || chatMessageService.getCurrentOrderId()
  console.log('[DEBUG] A2UIForm executeUpdateForm - conversationId:', currentConversationId)

  if (!currentConversationId) {
    ElMessage.warning('当前会话 ID 为空，请重新选择工单后再试')
    return
  }

  try {
    const result = await updateFormOrder({
      unresolvedInquiry: submitJson,
      conversationId: currentConversationId,
      id: currentOrderId
    })

    if (result && result.code === 200) {
      isSubmitted.value = true
      // 使用包含用户输入的数据重新渲染并禁用表单，避免丢失已填写的值
      const extracted = extractNodeListFromRawContent(submitJson)
      if (extracted) {
        renderForm(disableNodes(extracted.nodeList, true))
      }
      // 通知父组件禁用所有表单及输入框
      emit('submit-success')
      // 通知父组件刷新历史会话
      emit('refresh-order')
    }
  } catch (error) {
    console.error('更新表单失败:', error)
  }
}

/**
 * 执行反馈更新
 * 1. 在被点击的按钮节点上添加 value 属性
 * 2. 删除对侧反馈按钮节点
 * 3. 调用 updateOrder 接口
 * @param {string} eventName - 事件名称 feedbackResolved 或 feedbackUnresolved
 */
const executeFeedbackUpdate = async (eventName) => {
  const extracted = extractNodeListFromRawContent(props.rawContent)
  if (!extracted) return

  const { nodeList, parsedData } = extracted
  const feedbackValue = eventName === 'feedbackResolved' ? 'RESOLVED' : 'UNRESOLVED'

  // 1. 找到被点击的按钮节点，添加 value 属性
  const targetNode = nodeList.find(node => node.action?.event?.name === eventName)
  if (targetNode) {
    targetNode.value = {
      path: '/form/feedback',
      default: feedbackValue
    }
  }

  // 2. 保留所有节点，仅更新被点击按钮的 value

  // 3. 构建更新后的 JSON
  const isSolvedJson = buildUpdatedSubmitJson(parsedData, nodeList)

  // 4. 调用 updateOrder 接口
  try {
    const currentOrderId = props.orderId || chatMessageService.getCurrentOrderId()
    const currentConversationId = getValidConversationId()

    if (!currentConversationId) {
      ElMessage.warning('当前会话 ID 为空，请重新选择工单后再试')
      return
    }

    const result = await updateOrder({
      id: currentOrderId,
      conversationId: currentConversationId,
      feedbackRecord: feedbackValue,
      isSolvedJson
    })

    if (result && result.code === 200) {
      // 通知父组件更新历史会话
      emit('refresh-order')
      // 更新成功，处理反馈按钮状态
      nodeList.forEach(node => {
        const nodeEventName = node.action?.event?.name
        const isFeedbackBtn = nodeEventName === 'feedbackResolved' || nodeEventName === 'feedbackUnresolved'
        if (isFeedbackBtn) {
          // 移除 action，防止再次触发点击事件
          delete node.action
          // 没有默认值的按钮显示禁用状态（灰色）
          if (!node.value?.default) {
            node.disabled = true
          }
        }
      })
      // 刷新表单显示
      renderForm(nodeList)
      // 通知父组件 feedbackRecord 已更新，触发满意度卡片显示
      emit('feedback-updated', { feedbackRecord: feedbackValue })
    }
  } catch (error) {
    console.error('反馈提交失败:', error)
  }
}

/**
 * 安装软件
 * 从表单数据中获取选中的软件下载地址并发起安装请求
 * @param {string} eventName - 事件名称
 */
const installSoftHandler = async (eventName) => {
  try {
    // 获取当前表单数据
    const formData = getCurrentFormData()
    if (!formData) {
      console.warn('表单数据为空')
      return
    }

    // 从 rawContent 解析节点列表，查找 ChoicePicker 的路径
    const extracted = extractNodeListFromRawContent(props.rawContent)
    if (!extracted) return

    let choicePath = null
    const findChoicePickerPath = (nodes) => {
      for (const node of nodes) {
        if (node.component === 'ChoicePicker' && node.value && node.value.path) {
          choicePath = node.value.path
          return
        }
        if (node.children && node.children.length) {
          findChoicePickerPath(node.children)
        }
      }
    }
    findChoicePickerPath(extracted.nodeList)

    if (!choicePath) {
      console.warn('未找到软件选择组件')
      return
    }

    // 根据 path 获取选中的下载地址
    const downloadUrl = getFormDataValueByPath(formData, choicePath)
    if (!downloadUrl) {
      console.warn('未选择需要安装的软件')
      return
    }

    // 发起安装请求
    const token = localStorage.getItem('token')
    const response = await fetch(downloadUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      }
    })

    if (response.status === 403) {
      throw new Error('Token expired')
    }

    const result = await response.json()

    // 判断安装是否成功（支持 code=200 或 success=true）
    const isSuccess = result.code === 200 || result.success === true
    if (isSuccess) {
      const resultData = result.data || {}

      // 调用提交工单接口（先提交，成功后再触发 submit-success 刷新历史工单）
      await executeSubmitWorkOrder()

      if (resultData.is_unmanaged === true) {
        // 非管软件：调用 openexp 命令安装
        const installCommand = resultData.install_command
        if (installCommand) {
          window.open(installCommand, '_self')
        }
        // 显示提示消息
        const installMessage = result.message || '请在弹出的窗口中安装'
        emit('submit-success', { tip: installMessage })
      } else {
        // 管软件：保持原样
        const installMessage = result.message ? result.message : '安装任务已提交，正在后台执行...'
        emit('submit-success', { tip: installMessage })
      }
    } else {
      console.error('安装请求失败:', result.msg || result.message || '未知错误')
    }
  } catch (error) {
    console.error('安装软件失败:', error)
  }
}

// ============================================
// 事件处理方法
// ============================================

/**
 * 处理 A2UI 消息
 */
const handleA2UIMessage = async (payload) => {
  if (payload.type !== 'action') return

  const eventName = payload.payload.eventName
  emit('form-submit', eventName)

  // 处理 feedbackResolved 和 feedbackUnresolved 事件
  if (eventName === 'feedbackResolved' || eventName === 'feedbackUnresolved') {
    await executeFeedbackUpdate(eventName)
    return
  }

  // 处理安装事件
  if (eventName === 'installHandler') {
    await installSoftHandler(eventName)
    return
  }

  // 处理更新表单事件
  if (eventName === 'onUpdateForm') {
    await executeUpdateForm()
    return
  }

  if (eventName !== 'submitWorkOrder' || isSubmitted.value) return

  try {
    isSubmitting.value = true
    chatMessageService.setFormSubmitting(true)
    await executeSubmitWorkOrder()
  } catch (error) {
  } finally {
    isSubmitting.value = false
    chatMessageService.setFormSubmitting(false)
  }
}

/**
 * 处理 A2UI 完成事件
 */
const handleA2UIComplete = () => {
}

/**
 * 处理 formInfo 渲染
 */
const processFormInfo = () => {
  if (!props.hasFull || !props.formInfo || !a2uiRootRef.value) return

  const nodeList = parseNodeList(props.formInfo)
  if (!nodeList) return

  // 处理反馈按钮：如果 JSON 中已有默认值，移除 action 使其不可点击，但保持正常样式
  nodeList.forEach(node => {
    const nodeEventName = node.action?.event?.name
    const isFeedbackBtn = nodeEventName === 'feedbackResolved' || nodeEventName === 'feedbackUnresolved'
    if (isFeedbackBtn && node.value?.default) {
      delete node.action
    }
  })

  renderForm(props.disabled ? disableNodes(nodeList, true) : nodeList)
}

// ============================================
// 生命周期
// ============================================

watch(() => props.formInfo, (newVal, oldVal) => {
  if (newVal !== oldVal) {
    nextTick(() => processFormInfo())
  }
})

watch(() => props.disabled, (newVal) => {
  nextTick(() => processFormInfo())
  if (!newVal) {
    isSubmitted.value = false
  }
})

onMounted(() => {
  nextTick(() => processFormInfo())
})
</script>

<style scoped>
/* 表单容器样式 */
.a2ui-form-container {
  padding: 16px;
  border-radius: 18px;
  margin-bottom: 8px;
  background-color: #F8FAFC;
  border: 1px solid #e0e0e0;
  border-bottom-left-radius: 4px;
  max-width: 100%;
  min-width: 300px;
}

/* 修复 a2ui 组件图标样式 */
.a2ui-form-container ::v-deep(.card-header-box) {
  box-sizing: content-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.a2ui-form-container ::v-deep(.card-header-icon) {
  display: block;
  max-width: none;
  max-height: none;
}

/* 提交 loading 遮罩 */
.form-loading-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(255, 255, 255, 0.85);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  z-index: 10;
  border-radius: 18px;
  gap: 12px;
}

.form-loading-spinner {
  width: 32px;
  height: 32px;
  border: 3px solid #f0f0f0;
  border-top-color: #6366f1;
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

.form-loading-text {
  font-size: 14px;
  color: #666;
  font-weight: 500;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
