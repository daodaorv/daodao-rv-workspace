/**
 * 批量修复 types 目录中的接口类型错误
 * 为所有 Params/Query/Data 接口添加索引签名
 */

const fs = require('fs');
const path = require('path');

const typesDir = path.join(__dirname, '../types');

// 需要修复的接口模式
const patterns = [
  /export interface (\w+(?:Params|Query|Data|Payload)) \{/g,
];

// 获取所有类型文件
const typeFiles = fs.readdirSync(typesDir)
  .filter(file => file.endsWith('.ts') && !file.endsWith('.d.ts'))
  .map(file => path.join(typesDir, file));

let totalFixed = 0;

typeFiles.forEach(filePath => {
  let content = fs.readFileSync(filePath, 'utf-8');
  let modified = false;

  patterns.forEach(pattern => {
    const matches = [...content.matchAll(pattern)];

    matches.forEach(match => {
      const interfaceName = match[1];
      const oldDeclaration = match[0];
      const newDeclaration = `export interface ${interfaceName} extends Record<string, unknown> {`;

      // 只替换还没有 extends Record<string, unknown> 的接口
      if (!oldDeclaration.includes('extends Record<string, unknown>')) {
        content = content.replace(oldDeclaration, newDeclaration);
        modified = true;
        totalFixed++;
        console.log(`✓ Fixed: ${path.basename(filePath)} - ${interfaceName}`);
      }
    });
  });

  if (modified) {
    fs.writeFileSync(filePath, content, 'utf-8');
  }
});

console.log(`\n✅ Total fixed: ${totalFixed} interfaces`);
