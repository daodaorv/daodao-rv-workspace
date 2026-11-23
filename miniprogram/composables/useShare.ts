/**
 * 分享功能组合式函数
 * @description 基于 uView Plus 组件库封装的分享逻辑
 */

import { ref } from 'vue'
import type { ShareConfig } from '../types/share.ts'
import { ShareScene } from '../types/share.ts'
import { generateShareContent, checkShareLimit, shareManager } from '../utils/share.ts'
import { savePosterToAlbum } from '../utils/poster.ts'
import { shareApi } from '../api/share.ts'
import { logger } from '../utils/logger.ts'
import { isLoggedIn, requireLogin, buildRedirectUrl } from '../utils/auth'

/**
 * 分享功能组合式函数
 * @param config 分享配置
 */
export function useShare(source: ShareConfig | (() => ShareConfig)) {
  const current = () => typeof source === 'function' ? source() : source
  const available = ref({ poster: false, link: false })
  // 状态
  const showShareSheet = ref(false)
  const showPosterPopup = ref(false)
  const posterImage = ref('')
  const isGeneratingPoster = ref(false)

  /**
   * 打开分享面板
   */
  const openShareSheet = async () => {
    const config = current()
    if (!config.businessId) { uni.showToast({ title: '内容暂不可分享', icon: 'none' }); return }
    // 检查分享频次限制
    const limitCheck = checkShareLimit(config.businessId)
    if (!limitCheck.allowed) {
      uni.showToast({
        title: limitCheck.message || '分享失败',
        icon: 'none',
        duration: 2000
      })
      return
    }

    showShareSheet.value = true
    // #ifdef MP-WEIXIN
    try { available.value = (await shareApi.capabilities()).data } catch { available.value = { poster: false, link: false } }
    // #endif
  }

  /**
   * 关闭分享面板
   */
  const closeShareSheet = () => {
    showShareSheet.value = false
  }

  /**
   * 处理分享选项选择
   * @param index 选项索引
   */
  const handleShareSelect = async (index: number) => {
    logger.info('分享选项被选择', { index })
    closeShareSheet()

    try {
      switch (index) {
        case 0:
          // 生成海报
          await handlePosterShare()
          break
        case 1:
          // 复制链接
          await handleCopyLink()
          break
        default:
          logger.warn('未知的分享选项', { index })
      }
    } catch (error) {
      logger.error('分享操作失败', { index, error })
      uni.showToast({
        title: '操作失败',
        icon: 'none'
      })
    }
  }

  /**
   * 注意：微信小程序的分享功能
   *
   * 微信小程序限制，无法通过 JS 直接触发分享对话框。
   * 分享功能只能通过以下两种方式实现：
   * 1. 用户点击右上角菜单的"转发"按钮
   * 2. 使用 button 组件的 open-type="share" 属性
   *
   * 因此，我们提供以下分享方式：
   * - 生成海报：用户可以保存海报图片，分享到朋友圈或其他平台
   * - 复制链接：用户可以复制小程序路径，手动分享
   * - 右上角分享：通过 onShareAppMessage 配置分享内容
   */

  /**
   * 处理海报分享
   */
  const handlePosterShare = async () => {
    const config = current()
    const redirectUrl = buildRedirectUrl(config.path, config.query)
    if (!requireLogin(redirectUrl)) return

    try {
      isGeneratingPoster.value = true

      logger.info('开始生成分享海报', { scene: config.scene, businessId: config.businessId })

      const posterResponse = await shareApi.generatePoster({
        scene: config.scene,
        businessId: config.businessId,
        page: config.path,
        title: config.title,
        subtitle: config.desc,
        imageUrl: config.imageUrl,
        width: 750
      })

      const posterUrl = posterResponse.data.url.trim()
      if (!posterUrl) {
        throw new Error('后端未返回海报图片')
      }

      shareManager.noteShare(config.businessId)
      posterImage.value = posterUrl

      // 显示海报预览
      showPosterPopup.value = true


      isGeneratingPoster.value = false

      uni.showToast({
        title: '海报已生成',
        icon: 'success',
        duration: 1500
      })
    } catch (error) {
      isGeneratingPoster.value = false
      const authError = error as { statusCode?: number; code?: number }
      if (authError?.statusCode === 401 || authError?.code === 401) {
        // 请求层已清理过期会话，此处引导重新登录并保留详情参数。
        requireLogin(redirectUrl)
        return
      }
      logger.error('海报生成失败', error)
      uni.showToast({
        title: '海报生成失败',
        icon: 'none'
      })
    }
  }

  /**
   * 保存海报到相册
   */
  const savePoster = async () => {
    try {
      await savePosterToAlbum(posterImage.value)
      closePosterPopup()
    } catch (error) {
      logger.error('保存海报失败', error)
    }
  }

  /**
   * 关闭海报预览
   */
  const closePosterPopup = () => {
    showPosterPopup.value = false
    posterImage.value = ''
  }

  /**
   * 处理复制链接
   */
  const handleCopyLink = async () => {
    try {
      const config = current()
      if (!requireLogin(buildRedirectUrl(config.path, config.query))) return
      const { data } = await shareApi.generateLink({ scene: config.scene, businessId: config.businessId })
      const shareUrl = data.url

      // 复制到剪贴板
      await uni.setClipboardData({
        data: shareUrl
      })

      shareManager.noteShare(config.businessId)
      uni.showToast({
        title: '链接已复制',
        icon: 'success'
      })


    } catch (error) {
      logger.error('复制链接失败', error)
      uni.showToast({
        title: '复制失败',
        icon: 'none'
      })
    }
  }

  /**
   * 获取微信分享内容（用于 onShareAppMessage）
   */
  const getShareContent = () => {
    const config = current()
    if (!config.businessId) return { title: '叨叨房车', path: '/pages/index/index' }
    const card = generateShareContent(config)
    if (!isLoggedIn()) return card
    const promise = shareApi.recordShare({ scene: config.scene, businessId: config.businessId, method: 'mini_program', shareTime: new Date().toISOString() })
      .then(({ data }) => {
        shareManager.noteShare(config.businessId)
        return { ...card, path: config.path + '?ticket=' + encodeURIComponent(data.id) }
      })
      .catch(() => card)
    return { ...card, promise }
  }

  return {
    // 状态
    showShareSheet,
    showPosterPopup,
    posterImage,
    isGeneratingPoster,
    available,

    // 方法
    openShareSheet,
    closeShareSheet,
    handleShareSelect,
    savePoster,
    closePosterPopup,
    getShareContent
  }
}

/**
 * 邀请功能组合式函数
 * @param userId 用户ID
 */
export function useInvite() {
  const inviteCode = ref('')
  const showInviteSheet = ref(false)
  const showInvitePoster = ref(false)
  const invitePosterImage = ref('')
  const isGeneratingPoster = ref(false)

  /**
   * 生成邀请码
   */
  const generateInviteCode = async () => {
    try {
      const response = await shareApi.generateInviteCode()
      const backendInviteCode = typeof response?.inviteCode === 'string' ? response.inviteCode.trim() : ''
      if (backendInviteCode) {
        inviteCode.value = backendInviteCode
        return inviteCode.value
      }
      throw new Error('后端未返回邀请码')
    } catch (error) {
      logger.error('生成邀请码失败', { error })
      uni.showToast({
        title: '邀请码生成失败',
        icon: 'none'
      })
      throw error
    }
  }

  /**
   * 打开邀请面板
   */
  const openInviteSheet = async () => {
    if (!inviteCode.value) {
      await generateInviteCode()
    }
    showInviteSheet.value = true
  }

  /**
   * 关闭邀请面板
   */
  const closeInviteSheet = () => {
    showInviteSheet.value = false
  }

  /**
   * 复制邀请码
   */
  const copyInviteCode = async () => {
    try {
      await uni.setClipboardData({
        data: inviteCode.value
      })

      uni.showToast({
        title: '邀请码已复制',
        icon: 'success'
      })
    } catch (error) {
      logger.error('复制邀请码失败', error)
      uni.showToast({
        title: '复制失败',
        icon: 'none'
      })
    }
  }

  /**
   * 生成邀请海报
   */
  const generateInvitePoster = async () => {
    try {
      isGeneratingPoster.value = true

      if (!inviteCode.value) await generateInviteCode()
      if (!inviteCode.value) throw new Error('邀请码尚未生成')
      const result = await shareApi.generatePoster({ scene: ShareScene.INVITE, businessId: inviteCode.value,
        page: '/pages/auth/register', title: '邀请好友，共享优惠', width: 750 })
      invitePosterImage.value = result.data.url

      // 显示海报预览
      showInvitePoster.value = true

      isGeneratingPoster.value = false
    } catch (error) {
      isGeneratingPoster.value = false
      logger.error('邀请海报生成失败', error)
      uni.showToast({
        title: '海报生成失败',
        icon: 'none'
      })
    }
  }

  /**
   * 保存邀请海报
   */
  const saveInvitePoster = async () => {
    try {
      await savePosterToAlbum(invitePosterImage.value)
      closeInvitePoster()
    } catch (error) {
      logger.error('保存邀请海报失败', error)
    }
  }

  /**
   * 关闭邀请海报
   */
  const closeInvitePoster = () => {
    showInvitePoster.value = false
    invitePosterImage.value = ''
  }

  return {
    // 状态
    inviteCode,
    showInviteSheet,
    showInvitePoster,
    invitePosterImage,
    isGeneratingPoster,

    // 方法
    generateInviteCode,
    openInviteSheet,
    closeInviteSheet,
    copyInviteCode,
    generateInvitePoster,
    saveInvitePoster,
    closeInvitePoster
  }
}
