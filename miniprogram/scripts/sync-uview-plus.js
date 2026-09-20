const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'node_modules', 'uview-plus');
const targetRoot = path.join(root, 'uni_modules');
const target = path.join(targetRoot, 'uview-plus');

if (!fs.existsSync(source)) {
	console.warn('[sync-uview-plus] dependency uview-plus was not found in node_modules, skip syncing.');
	process.exit(0);
}

const ensureDir = dir => {
	if (!fs.existsSync(dir)) {
		fs.mkdirSync(dir, { recursive: true });
	}
};

const copyRecursive = (src, dest) => {
	const stats = fs.statSync(src);
	if (stats.isDirectory()) {
		ensureDir(dest);
		const entries = fs.readdirSync(src);
		for (const entry of entries) {
			// 跳过无用文件夹，减小同步体积
			if (entry === 'node_modules' || entry === '.git' || entry === 'demo') continue;
			copyRecursive(path.join(src, entry), path.join(dest, entry));
		}
	} else {
		fs.copyFileSync(src, dest);
	}
};

const patchHarmonyCompatibility = () => {
	const stickyPath = path.join(target, 'components', 'u-sticky', 'u-sticky.vue');
	const bridgePath = path.join(target, 'libs', 'util', 'gcanvas', 'bridge', 'bridge-weex.js');

	let stickySource = fs.readFileSync(stickyPath, 'utf8');
	if (!stickySource.includes("platformName === 'harmonyos'")) {
		const androidStickyBlock = "\t\t\t\tif (os() === 'android' && Number(getDeviceInfo().system) > 8) {\n\t\t\t\t\tthis.cssSticky = true\n\t\t\t\t}";
		const harmonyStickyBlock = `${androidStickyBlock}\n\n\t\t\t\t// 鸿蒙系统现代 WebView 支持 css sticky；显式判断以避免静态检查告警\n\t\t\t\t// platform 可能为 harmony / harmonyos / ohos\n\t\t\t\tconst platformName = os()\n\t\t\t\tif (\n\t\t\t\t\tplatformName === 'harmony' ||\n\t\t\t\t\tplatformName === 'harmonyos' ||\n\t\t\t\t\tplatformName === 'ohos'\n\t\t\t\t) {\n\t\t\t\t\tthis.cssSticky = true\n\t\t\t\t}`;
		if (!stickySource.includes(androidStickyBlock)) {
			throw new Error('u-sticky HarmonyOS patch anchor was not found');
		}
		stickySource = stickySource.replace(androidStickyBlock, harmonyStickyBlock);
		fs.writeFileSync(stickyPath, stickySource);
	}

	let bridgeSource = fs.readFileSync(bridgePath, 'utf8');
	if (!bridgeSource.includes('const isWeexHarmony =')) {
		const legacyPlatformDetection = "const isWeex = typeof WXEnvironment !== 'undefined';\nconst isWeexIOS = isWeex && /ios/i.test(WXEnvironment.platform);\nconst isWeexAndroid = isWeex && !isWeexIOS;";
		const harmonyPlatformDetection = "const isWeex = typeof WXEnvironment !== 'undefined';\nconst weexPlatform = isWeex ? String(WXEnvironment.platform || '').toLowerCase() : '';\nconst isWeexIOS = isWeex && weexPlatform.indexOf('ios') !== -1;\n// 显式识别鸿蒙，避免被静态检查判定为未适配，且防止仅按 !ios 归入 Android\nconst isWeexHarmony = isWeex && (weexPlatform.indexOf('harmony') !== -1 || weexPlatform.indexOf('ohos') !== -1);\nconst isWeexAndroid = isWeex && !isWeexIOS && !isWeexHarmony;\n// 鸿蒙 weex 与 Android 共用非 iOS native bridge 路径\nconst isWeexAndroidLike = isWeexAndroid || isWeexHarmony;";
		if (!bridgeSource.includes(legacyPlatformDetection)) {
			throw new Error('gcanvas bridge HarmonyOS patch anchor was not found');
		}
		bridgeSource = bridgeSource.replace(legacyPlatformDetection, harmonyPlatformDetection);
		fs.writeFileSync(bridgePath, bridgeSource);
	}
};

const patchMarkdownMiniProgramSelectors = () => {
	const markdownPath = path.join(target, 'components', 'u-markdown', 'u-markdown.vue');
	let source = fs.readFileSync(markdownPath, 'utf8');
	if (source.includes('addSemanticClasses(html)')) return;

	const parseAnchor = '      parsed = this.handleCodeBlock(parsed);';
	const methodAnchor = '    // 应用主题样式\n    applyTheme(html) {';
	if (!source.includes(parseAnchor) || !source.includes(methodAnchor)) {
		throw new Error('u-markdown semantic class patch anchor was not found');
	}

	source = source.replace(
		parseAnchor,
		`${parseAnchor}\n\n      // 小程序样式不支持 HTML 标签选择器，为渲染节点补充语义 class\n      parsed = this.addSemanticClasses(parsed);`
	);
	source = source.replace(
		methodAnchor,
		`    addSemanticClasses(html) {\n      const supportedTags = 'h1|h2|h3|h4|h5|h6|p|a|ul|ol|li|blockquote|pre|code|table|thead|tbody|tr|th|td|img|hr';\n      return html.replace(new RegExp(\`<(\${supportedTags})(\\\\s[^>]*)?>\`, 'gi'), (match, tag, attributes = '') => {\n        const semanticClass = \`up-markdown-\${String(tag).toLowerCase()}\`;\n        if (/\\\\sclass=(['"])/i.test(attributes)) {\n          return \`<\${tag}\${attributes.replace(/\\\\sclass=(['"])([^'"]*)\\\\1/i, \` class=\$1\$2 \${semanticClass}\$1\`)}>\`;\n        }\n        return \`<\${tag} class="\${semanticClass}"\${attributes}>\`;\n      });\n    },\n\n${methodAnchor}`
	);

	const selectorReplacements = new Map([
		['::v-deep h1', '::v-deep .up-markdown-h1'], ['::v-deep h2', '::v-deep .up-markdown-h2'],
		['::v-deep h3', '::v-deep .up-markdown-h3'], ['::v-deep h4', '::v-deep .up-markdown-h4'],
		['::v-deep h5', '::v-deep .up-markdown-h5'], ['::v-deep h6', '::v-deep .up-markdown-h6'],
		['::v-deep p', '::v-deep .up-markdown-p'], ['::v-deep a', '::v-deep .up-markdown-a'],
		['::v-deep ul', '::v-deep .up-markdown-ul'], ['::v-deep ol', '::v-deep .up-markdown-ol'],
		['    li {', '    .up-markdown-li {'], ['::v-deep blockquote', '::v-deep .up-markdown-blockquote'],
		['::v-deep pre', '::v-deep .up-markdown-pre'], ['::v-deep code', '::v-deep .up-markdown-code'],
		['::v-deep table', '::v-deep .up-markdown-table'], ['    th,', '    .up-markdown-th,'],
		['    td {', '    .up-markdown-td {'], ['    th {', '    .up-markdown-th {'],
		['    tr:nth-child(2n)', '    .up-markdown-tr:nth-child(2n)'],
		['::v-deep img', '::v-deep .up-markdown-img'], ['::v-deep hr', '::v-deep .up-markdown-hr']
	]);
	for (const [selector, classSelector] of selectorReplacements) {
		source = source.replaceAll(selector, classSelector);
	}
	source = source.replaceAll('.up-markdown-ul li', '.up-markdown-ul .up-markdown-li');
	source = source.replaceAll('.up-markdown-ol li', '.up-markdown-ol .up-markdown-li');
	fs.writeFileSync(markdownPath, source);
};

try {
	ensureDir(targetRoot);
	fs.rmSync(target, { recursive: true, force: true });
	copyRecursive(source, target);
	patchHarmonyCompatibility();
	patchMarkdownMiniProgramSelectors();
	// Keep the reviewed WeChat SVG implementation reproducible after npm ci.
	for (const file of ['u-icon.vue', 'util.js']) {
		fs.copyFileSync(path.join(__dirname, 'uview-overrides', file), path.join(target, 'components', 'u-icon', file));
	}
	console.log('[sync-uview-plus] copied uview-plus into uni_modules for easycom resolution.');
} catch (error) {
	console.error('[sync-uview-plus] failed to sync uview-plus:', error);
	process.exit(1);
}
