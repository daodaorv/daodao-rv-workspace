/**
 * 平台登录 Composable
 * 负责微信/支付宝/抖音等平台的一键登录
 */

import { ref, computed } from 'vue';
import { useUserStore } from '@/stores/user';
import { alipayLogin, douyinLogin, wechatLogin } from '@/api/auth';

export type PlatformType = 'weixin' | 'alipay' | 'douyin';

/**
 * 微信手机号授权事件
 */
interface WechatPhoneNumberEvent {
  detail: {
    errMsg: string;
    code?: string;
    encryptedData?: string;
    iv?: string;
  };
}

export function usePlatformLogin() {
  const userStore = useUserStore();
  const loading = ref(false);
  const platform = ref<PlatformType>('weixin');

  /**
   * 检测当前平台
   */
  const detectPlatform = (): PlatformType => {
    // #ifdef MP-WEIXIN
    return 'weixin';
    // #endif

    // #ifdef MP-ALIPAY
    return 'alipay';
    // #endif

    // #ifdef MP-TOUTIAO
    return 'douyin';
    // #endif

    return 'weixin';
  };

  /**
   * 一键登录按钮文本
   */
  const oneClickLoginText = computed(() => {
    const platformNames: Record<PlatformType, string> = {
      weixin: '微信一键登录',
      alipay: '支付宝一键登录',
      douyin: '抖音一键登录'
    };
    return platformNames[platform.value];
  });

  /**
   * 微信手机号登录
   */
  const handleWechatPhoneLogin = async (event: WechatPhoneNumberEvent): Promise<boolean> => {
    if (event.detail.errMsg !== 'getPhoneNumber:ok') {
      uni.showToast({
        title: '获取手机号失败',
        icon: 'none'
      });
      return false;
    }

    loading.value = true;

    try {
      const { encryptedData, iv } = event.detail;
      const loginRes = await new Promise<any>((resolve, reject) => uni.login({ provider: 'weixin', success: resolve, fail: reject }));
      const response = await wechatLogin({ code: loginRes.code, phoneCode: event.detail.code, encryptedData, iv });
      const success = Boolean(response?.token);

      if (success) {
        await userStore.fetchUserInfo();
        uni.showToast({
          title: '登录成功',
          icon: 'success'
        });
        return true;
      }

      return false;
    } catch (error) {
      uni.showToast({
        title: '登录失败，请重试',
        icon: 'none'
      });
      return false;
    } finally {
      loading.value = false;
    }
  };

  /**
   * 支付宝一键登录
   */
  const handleAlipayLogin = async (): Promise<boolean> => {
    loading.value = true;

    try {
      const authResult = await new Promise<any>((resolve, reject) => {
        uni.login({
          provider: 'alipay',
          success: resolve,
          fail: reject
        });
      });

      if (!authResult.code) {
        throw new Error('获取授权码失败');
      }

      const response = await alipayLogin({ code: authResult.code, authCode: authResult.code });
      const success = Boolean(response?.token);

      if (success) {
        await userStore.fetchUserInfo();
        uni.showToast({
          title: '登录成功',
          icon: 'success'
        });
        return true;
      }

      return false;
    } catch (error) {
      uni.showToast({
        title: '登录失败，请重试',
        icon: 'none'
      });
      return false;
    } finally {
      loading.value = false;
    }
  };

  /**
   * 抖音一键登录
   */
  const handleDouyinLogin = async (): Promise<boolean> => {
    loading.value = true;

    try {
      const authResult = await new Promise<any>((resolve, reject) => {
        uni.login({
          provider: 'toutiao',
          success: resolve,
          fail: reject
        });
      });

      if (!authResult.code) {
        throw new Error('获取授权码失败');
      }

      const response = await douyinLogin({ code: authResult.code, anonymousCode: authResult.anonymousCode });
      const success = Boolean(response?.token);

      if (success) {
        await userStore.fetchUserInfo();
        uni.showToast({
          title: '登录成功',
          icon: 'success'
        });
        return true;
      }

      return false;
    } catch (error) {
      uni.showToast({
        title: '登录失败，请重试',
        icon: 'none'
      });
      return false;
    } finally {
      loading.value = false;
    }
  };

  /**
   * 统一的一键登录处理
   */
  const handleOneClickLogin = async (): Promise<boolean> => {
    const handlers: Record<PlatformType, () => Promise<boolean>> = {
      weixin: async () => {
        uni.showToast({
          title: '请使用按钮授权',
          icon: 'none'
        });
        return false;
      },
      alipay: handleAlipayLogin,
      douyin: handleDouyinLogin
    };

    return handlers[platform.value]();
  };

  // 初始化时检测平台
  platform.value = detectPlatform();

  return {
    platform,
    loading,
    oneClickLoginText,
    handleWechatPhoneLogin,
    handleOneClickLogin
  };
}
