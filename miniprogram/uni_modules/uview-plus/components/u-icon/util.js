import config from '../../libs/config/config';

let params = {
    loaded: false
};

const isInlineFontSource = (source) => typeof source === 'string' && source.startsWith('data:font/');

// 加载字体方法
const loadFont = () => {
    // console.log('加载字体图标');
    // 全局加载不稳定，默认关闭，需要开启可以配置 loadFontOnce。
    if (config.loadFontOnce) {
        params.loaded = true;
    }
    // #ifdef APP-NVUE
    // nvue 通过 weex 的 dom 模块引入字体。
    const domModule = weex.requireModule('dom');
    domModule.addRule('fontFace', {
        'fontFamily': 'uicon-iconfont',
        'src': `url('${config.iconUrl}')`
    });
    if (config.customIcon.family) {
        domModule.addRule('fontFace', {
            'fontFamily': config.customIcon.family,
            'src': `url('${config.customIcon.url}')`
        });
    }
    // #endif
    // #ifdef APP || H5 || MP-WEIXIN || MP-ALIPAY
    if (!isInlineFontSource(config.iconUrl)) {
        uni.loadFontFace({
            global: true,
            family: 'uicon-iconfont',
            source: 'url("' + config.iconUrl + '")',
            success() {
                // console.log('内置字体图标加载成功');
            },
            fail() {
                // console.error('内置字体图标加载出错');
            }
        });
    }
    if (config.customIcon.family && !isInlineFontSource(config.customIcon.url)) {
        uni.loadFontFace({
            global: true,
            family: config.customIcon.family,
            source: 'url("' + config.customIcon.url + '")',
            success() {
                // console.log('扩展字体图标加载成功');
            },
            fail() {
                // console.error('扩展字体图标加载出错');
            }
        });
    }
    // #endif
    return true;
};

export default {
    params: params,
    loadFont
};
