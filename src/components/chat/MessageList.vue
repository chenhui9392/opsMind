<template>
  <div class="message-list">
    <!-- 空状态提示 -->
    <div class="empty-state" v-if="messages.length === 0">
      <div class="empty-icon">
        <SvgIcon name="inbox" width="64" height="64" />
      </div>
      <div class="empty-text">暂无消息记录</div>
      <div class="empty-subtext">工单详情将在这里展示</div>
    </div>

    <!-- 消息列表 -->
    <div v-else class="messages-container">
      <MessageItem
        v-for="(message, index) in messages"
        :key="index"
        :message="message"
        :conversation-id="conversationId"
        :order-id="orderId"
        :all-forms-disabled="allFormsDisabled"
        :force-form-enabled="isLastFormEnabled(index)"
        @image-click="handleImageClick"
        @file-click="handleFileClick"
        @form-submit="handleFormSubmit"
        @submit-success="handleSubmitSuccess"
        @feedback-updated="handleFeedbackUpdated"
        @refresh-order="handleRefreshOrder"
      />
    </div>

    <!-- 图片预览 -->
    <ImagePreview
      v-if="imagePreview.show"
      :show="imagePreview.show"
      :images="imagePreview.images"
      :current-index="imagePreview.currentIndex"
      @close="closeImagePreview"
      @navigate="handleNavigateImage"
    />
  </div>
</template>

<script setup>
import { reactive } from 'vue'
import SvgIcon from '../../assets/svg/SvgIcon.vue'
import MessageItem from './MessageItem.vue'
import ImagePreview from '../common/ImagePreview.vue'

// Props
const props = defineProps({
  messages: {
    type: Array,
    default: () => []
  },
  conversationId: {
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
  orderUnresolvedInquiry: {
    type: String,
    default: ''
  },
  orderId: {
    type: String,
    default: ''
  }
})

// Emits
const emit = defineEmits(['image-click', 'file-click', 'form-submit', 'submit-success', 'refresh-order', 'feedback-updated'])

// 响应式数据
const imagePreview = reactive({
  show: false,
  images: [],
  currentIndex: 0
})

/**
 * 判断最后一条消息的表单是否需要强制启用
 * 当工单反馈为「未解决」且未填写未解决原因时，最后一条消息卡片保持可编辑
 */
const isLastFormEnabled = (index) => {
  const isLast = index === props.messages.length - 1
  return isLast && props.orderFeedbackRecord === 'UNRESOLVED' && !props.orderUnresolvedInquiry
}

/**
 * 处理图片点击
 * @param {string} image - 当前图片
 * @param {Array} images - 图片数组
 * @param {number} index - 当前索引
 */
const handleImageClick = (image, images, index) => {
  imagePreview.show = true
  imagePreview.images = images
  imagePreview.currentIndex = index
}

/**
 * 关闭图片预览
 */
const closeImagePreview = () => {
  imagePreview.show = false
}

/**
 * 导航图片（Element Plus Image Viewer 使用）
 * @param {number} index - 图片索引
 */
const handleNavigateImage = (index) => {
  imagePreview.currentIndex = index
}

/**
 * 处理文件点击
 * @param {Object} file - 文件对象
 */
const handleFileClick = (file) => {
  emit('file-click', file)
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

const handleRefreshOrder=()=> {
  emit('refresh-order')
}

const handleFeedbackUpdated = (payload) => {
  emit('feedback-updated', payload)
}
</script>

<style scoped>
.message-list {
  flex: 1;
  padding: 20px;
  overflow-y: auto;
  background-color: #ffffff;
  padding-bottom: 100px;
}

.messages-container {
  display: flex;
  flex-direction: column;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 60px 20px;
  gap: 16px;
  margin-top: 100px;
}

.empty-icon {
  color: #d1c4e9;
  opacity: 0.5;
}

.empty-text {
  font-size: 16px;
  color: #999;
  font-weight: 500;
}

.empty-subtext {
  font-size: 13px;
  color: #bbb;
}
</style>
