import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const projectRoot = path.resolve(__dirname, '..')
const DEFAULT_MP_WEIXIN_ROOT = path.join(projectRoot, 'unpackage', 'dist', 'dev', 'mp-weixin')
const DEFAULT_VENDOR_PATH = path.join(DEFAULT_MP_WEIXIN_ROOT, 'common', 'vendor.js')
const DEFAULT_CONTENT_API_PATH = path.join(DEFAULT_MP_WEIXIN_ROOT, 'api', 'content.js')

const invalidCloseCodePattern = /socket\.close\(\{\s*code:\s*1006,\s*reason:\s*(["'])connect timeout\1\s*\}\);/m
const runtimeSocketStartupPattern = /\binitRuntimeSocketService\(\);/g
const runtimeSocketServiceFunctionPattern =
  /function initRuntimeSocketService\(\) \{[\s\S]*?\n\}(?=\n(?:initRuntimeSocketService\(\);|\/\/ miniprogram: HBuilderX runtime log socket disabled|const ERROR_CHAR =))/m

const generatedContentHelpers = `const PAGE_DECORATION_IMAGE_FALLBACKS = {
  banner: "/static/logo.png",
  visual_hero: "/static/images/member-plus-bg.png",
  feature_card: "/static/logo.png",
  empty_state: "/static/images/empty-vehicle.png",
  poster_template: "/static/invite-poster.jpg",
  "feature_card:campsite": "/static/images/campsite-1.jpg",
  "feature_card:tour": "/static/场景推荐2.jpg"
};
function isPlaceholderRemoteImageUrl(url) {
  const value = trimString(url);
  return /^https?:\\/\\/example\\.com(?::\\d+)?\\//i.test(value);
}
function resolveDecorationImage(block, fallback) {
  const key = trimString(block && block.config && block.config.key);
  const scopedFallback = PAGE_DECORATION_IMAGE_FALLBACKS[\`\${block.type}:\${key}\`];
  const typedFallback = PAGE_DECORATION_IMAGE_FALLBACKS[block.type];
  const image = trimString(block && block.config && block.config.image);
  if (!image || isPlaceholderRemoteImageUrl(image)) {
    return scopedFallback || fallback || typedFallback || "/static/logo.png";
  }
  return image;
}
function isNotFoundError(error) {
  return Boolean(error && typeof error === "object" && (error.statusCode === 404 || error.code === 404));
}
async function getOptionalContentPage(pageKey) {
  try {
    return await getContentPage(pageKey);
  } catch (error) {
    if (isNotFoundError(error)) {
      return normalizeContentPage(requirePageKey(pageKey), null);
    }
    throw error;
  }
}
`

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function replaceFirstInFunction(source, functionName, search, replacement) {
  const pattern = new RegExp(`(function ${functionName}\\([\\s\\S]*?)${escapeRegExp(search)}`)
  return source.replace(pattern, `$1${replacement}`)
}

function injectGeneratedContentHelpers(source) {
  if (source.includes('PAGE_DECORATION_IMAGE_FALLBACKS')) {
    return source
  }

  const requestImportPattern = /const utils_request = require\("\.\.\/utils\/request\.js"\);\r?\n/
  if (requestImportPattern.test(source)) {
    return source.replace(requestImportPattern, (match) => `${match}${generatedContentHelpers}`)
  }

  return `${generatedContentHelpers}${source}`
}

export function patchGeneratedRuntimeSource(source) {
  if (typeof source !== 'string') {
    throw new TypeError('source must be a string')
  }

  const nextSource = source
    .replace(invalidCloseCodePattern, (match) => match.replace('code: 1006', 'code: 1000'))
    .replace(
      runtimeSocketServiceFunctionPattern,
      'function initRuntimeSocketService() {\n  return Promise.resolve(false);\n}'
    )
    .replace(runtimeSocketStartupPattern, '// miniprogram: HBuilderX runtime log socket disabled')

  return {
    changed: nextSource !== source,
    source: nextSource
  }
}

export function patchGeneratedContentSource(source) {
  if (typeof source !== 'string') {
    throw new TypeError('source must be a string')
  }

  let nextSource = injectGeneratedContentHelpers(source)
  nextSource = replaceFirstInFunction(
    nextSource,
    'toBannerItem',
    'const image = trimString(block.config.image);',
    'const image = resolveDecorationImage(block, PAGE_DECORATION_IMAGE_FALLBACKS.banner);'
  )
  nextSource = replaceFirstInFunction(
    nextSource,
    'toVisualHeroItem',
    'const image = trimString(block.config.image);',
    'const image = resolveDecorationImage(block, PAGE_DECORATION_IMAGE_FALLBACKS.visual_hero);'
  )
  nextSource = replaceFirstInFunction(
    nextSource,
    'toFeatureCardItem',
    'const image = trimString(block.config.image);',
    'const image = resolveDecorationImage(block, PAGE_DECORATION_IMAGE_FALLBACKS.feature_card);'
  )
  nextSource = replaceFirstInFunction(
    nextSource,
    'toEmptyStateItem',
    'const image = trimString(block.config.image);',
    'const image = resolveDecorationImage(block, PAGE_DECORATION_IMAGE_FALLBACKS.empty_state);'
  )
  nextSource = replaceFirstInFunction(
    nextSource,
    'toPosterTemplateItem',
    'const image = trimString(block.config.image);',
    'const image = resolveDecorationImage(block, PAGE_DECORATION_IMAGE_FALLBACKS.poster_template);'
  )
  nextSource = nextSource.replace(
    'const page = await getContentPage("hosting");',
    'const page = await getOptionalContentPage("hosting");'
  )

  return {
    changed: nextSource !== source,
    source: nextSource
  }
}

export function patchMpWeixinRuntimeFile(filePath, patchSource) {
  if (!fs.existsSync(filePath)) {
    return {
      patched: false,
      reason: 'missing'
    }
  }

  const source = fs.readFileSync(filePath, 'utf8')
  const result = patchSource(source)
  if (!result.changed) {
    return {
      patched: false,
      reason: 'unchanged'
    }
  }

  fs.writeFileSync(filePath, result.source, 'utf8')
  return {
    patched: true,
    reason: 'patched'
  }
}

export function patchMpWeixinRuntimeFiles(filePatches = [
  { filePath: DEFAULT_VENDOR_PATH, patchSource: patchGeneratedRuntimeSource },
  { filePath: DEFAULT_CONTENT_API_PATH, patchSource: patchGeneratedContentSource }
]) {
  return filePatches.map(({ filePath, patchSource }) => ({
    filePath,
    ...patchMpWeixinRuntimeFile(filePath, patchSource)
  }))
}

function runCli() {
  const results = patchMpWeixinRuntimeFiles()

  for (const result of results) {
    if (result.reason === 'missing') {
      console.log(`[miniprogram] mp-weixin runtime patch skipped: ${result.filePath} not found`)
      continue
    }

    if (result.patched) {
      console.log(`[miniprogram] mp-weixin runtime patch applied: ${result.filePath}`)
    } else {
      console.log(`[miniprogram] mp-weixin runtime patch already clean: ${result.filePath}`)
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runCli()
}
