const fs = require('fs');
const path = require('path');

const FONT_FILE = path.join(__dirname, '..', 'static', 'uicon-iconfont.ttf');

function getFontDataUrl() {
  if (!fs.existsSync(FONT_FILE)) {
    throw new Error('Missing local font file: static/uicon-iconfont.ttf');
  }

  return `data:font/truetype;charset=utf-8;base64,${fs.readFileSync(FONT_FILE).toString('base64')}`;
}

function getPatchedUtilContent() {
  return `import config from '../../libs/config/config';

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
        'src': \`url('\${config.iconUrl}')\`
    });
    if (config.customIcon.family) {
        domModule.addRule('fontFace', {
            'fontFamily': config.customIcon.family,
            'src': \`url('\${config.customIcon.url}')\`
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
`;
}

const CONFIG = {
  files: (fontDataUrl) => [
    {
      path: 'node_modules/uview-plus/libs/config/config.js',
      replacements: [
        {
          search: /iconUrl:\s*['"][^'"]*['"]/,
          replace: `iconUrl: '${fontDataUrl}'`,
          description: 'replace config.js iconUrl with data URI'
        },
        {
          search: /loadFontOnce:\s*false/,
          replace: 'loadFontOnce: true',
          description: 'enable loadFontOnce',
          optional: true
        }
      ]
    },
    {
      path: 'node_modules/uview-plus/components/u-icon/u-icon.vue',
      replacements: [
        {
          search: /src:\s*url\(['"][^'"]*uicon-iconfont\.ttf[^'"]*['"]\)|src:\s*url\(['"]data:font\/truetype[^'"]*['"]\)/,
          replace: `src: url('${fontDataUrl}')`,
          description: 'replace u-icon.vue font URL with data URI'
        }
      ]
    },
    {
      path: 'node_modules/uview-plus/components/u-icon/util.js',
      replacements: [
        {
          search: /[\s\S]*/,
          replace: getPatchedUtilContent(),
          description: 'skip uni.loadFontFace when source is inline data URI'
        }
      ]
    }
  ]
};

const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  cyan: '\x1b[36m'
};

function log(message, color = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

function fixFile(fileConfig) {
  const filePath = path.join(__dirname, '..', fileConfig.path);

  if (!fs.existsSync(filePath)) {
    log(`Missing file: ${fileConfig.path}`, 'red');
    return false;
  }

  let content = fs.readFileSync(filePath, 'utf8');
  let modified = false;

  fileConfig.replacements.forEach((replacement) => {
    if (replacement.search.test(content)) {
      content = content.replace(replacement.search, replacement.replace);
      log(`  OK ${replacement.description}`, 'green');
      modified = true;
    } else if (!replacement.optional) {
      log(`  Skip unmatched rule: ${replacement.description}`, 'yellow');
    }
  });

  if (modified) {
    fs.writeFileSync(filePath, content, 'utf8');
    log(`Patched ${fileConfig.path}`, 'green');
    return true;
  }

  log(`No change needed: ${fileConfig.path}`, 'cyan');
  return false;
}

function main() {
  log('\nPatching uView Plus font configuration...\n', 'cyan');

  const fontDataUrl = getFontDataUrl();
  let successCount = 0;
  let skippedCount = 0;

  CONFIG.files(fontDataUrl).forEach((fileConfig) => {
    log(`Processing: ${fileConfig.path}`, 'cyan');
    if (fixFile(fileConfig)) {
      successCount += 1;
    } else {
      skippedCount += 1;
    }
    console.log('');
  });

  log('----------------------------------------', 'cyan');
  log(`Patched files: ${successCount}`, 'green');
  if (skippedCount > 0) {
    log(`Skipped files: ${skippedCount}`, 'yellow');
  }
  log('----------------------------------------\n', 'cyan');

  const stats = fs.statSync(FONT_FILE);
  log(`Font file ready: static/uicon-iconfont.ttf (${(stats.size / 1024).toFixed(2)} KB)`, 'green');
  log('\nDone. Rebuild the mini program to apply the updated WXSS/JS font pipeline.\n', 'cyan');
}

try {
  main();
} catch (error) {
  log(`\nPatch failed: ${error.message}`, 'red');
  console.error(error);
  process.exit(1);
}
