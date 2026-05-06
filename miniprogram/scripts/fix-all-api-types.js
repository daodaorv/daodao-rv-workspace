/**
 * 批量修复所有API文件中的类型错误
 */

const fs = require('fs');
const path = require('path');

const apiDir = path.join(__dirname, '../api');

// 获取所有API文件（排除mock目录）
const getAllApiFiles = (dir) => {
  let results = [];
  const files = fs.readdirSync(dir);

  files.forEach(file => {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);

    if (stat.isDirectory() && file !== 'mock') {
      results = results.concat(getAllApiFiles(filePath));
    } else if (file.endsWith('.ts') && file !== 'index.ts') {
      results.push(filePath);
    }
  });

  return results;
};

const apiFiles = getAllApiFiles(apiDir);
let totalFixed = 0;

apiFiles.forEach(filePath => {
  let content = fs.readFileSync(filePath, 'utf-8');
  let modified = false;

  // 修复1: 为接口添加索引签名
  const interfacePattern = /export interface (\w+(?:Params|Query|Payload|Data)) \{/g;
  content = content.replace(interfacePattern, (match, name) => {
    if (!match.includes('extends Record<string, unknown>')) {
      modified = true;
      totalFixed++;
      console.log(`✓ Fixed interface: ${path.basename(filePath)} - ${name}`);
      return `export interface ${name} extends Record<string, unknown> {`;
    }
    return match;
  });

  if (modified) {
    fs.writeFileSync(filePath, content, 'utf-8');
  }
});

console.log(`\n✅ Total fixed: ${totalFixed} interfaces`);
