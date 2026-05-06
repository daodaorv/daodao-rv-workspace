#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
修复 Markdown 文件格式问题
- MD022: 标题前后需要空行
- MD032: 列表前后需要空行
"""

import re
import os

def fix_markdown_format(content):
    """修复 Markdown 格式问题"""
    lines = content.split('\n')
    fixed_lines = []

    for i, line in enumerate(lines):
        prev_line = lines[i-1] if i > 0 else ''
        next_line = lines[i+1] if i < len(lines) - 1 else ''

        # 检查当前行是否是标题
        is_heading = line.strip().startswith('#') and not line.strip().startswith('```')
        # 检查当前行是否是列表项
        is_list = re.match(r'^(\s*)[-*+]\s+', line) or re.match(r'^(\s*)\d+\.\s+', line)
        # 检查前一行是否是列表项
        prev_is_list = re.match(r'^(\s*)[-*+]\s+', prev_line) or re.match(r'^(\s*)\d+\.\s+', prev_line)
        # 检查下一行是否是列表项
        next_is_list = re.match(r'^(\s*)[-*+]\s+', next_line) or re.match(r'^(\s*)\d+\.\s+', next_line)
        # 检查是否在代码块中
        in_code_block = False
        code_block_count = 0
        for j in range(i):
            if lines[j].strip().startswith('```'):
                code_block_count += 1
        in_code_block = code_block_count % 2 == 1

        # 如果在代码块中，直接添加行
        if in_code_block:
            fixed_lines.append(line)
            continue

        # MD022: 标题前需要空行（除非是文件开头或前一行已经是空行）
        if is_heading and prev_line.strip() != '' and i > 0:
            # 检查前一行是否是分隔线
            if not prev_line.strip().startswith('---'):
                fixed_lines.append('')

        # MD032: 列表前需要空行（除非前一行是列表项或空行）
        if is_list and not prev_is_list and prev_line.strip() != '' and i > 0:
            # 检查前一行是否是标题或分隔线
            prev_is_heading = prev_line.strip().startswith('#')
            prev_is_separator = prev_line.strip().startswith('---')
            if not prev_is_heading and not prev_is_separator:
                fixed_lines.append('')

        fixed_lines.append(line)

        # MD022: 标题后需要空行（除非下一行已经是空行）
        if is_heading and next_line.strip() != '' and i < len(lines) - 1:
            # 检查下一行是否是分隔线
            if not next_line.strip().startswith('---'):
                fixed_lines.append('')

        # MD032: 列表后需要空行（除非下一行是列表项或空行）
        if is_list and not next_is_list and next_line.strip() != '' and i < len(lines) - 1:
            # 检查下一行是否是标题
            next_is_heading = next_line.strip().startswith('#')
            if not next_is_heading:
                fixed_lines.append('')

    return '\n'.join(fixed_lines)

def process_file(file_path):
    """处理单个文件"""
    print(f"处理文件: {file_path}")

    try:
        with open(file_path, 'r', encoding='utf-8') as f:
            content = f.read()

        fixed_content = fix_markdown_format(content)

        with open(file_path, 'w', encoding='utf-8') as f:
            f.write(fixed_content)

        print(f"[OK] 完成: {file_path}")
        return True
    except Exception as e:
        print(f"[ERROR] 错误: {file_path} - {str(e)}")
        return False

def main():
    """主函数"""
    docs_dir = r'e:\VMwareShare\daodao\miniprogram\docs'

    # 要处理的文件列表
    files = [
        '小程序端产品需求文档.md',
        '小程序端API.md',
        '小程序端实施计划.md',
        '小程序端业务功能需求文档.md',
        '小程序端技术栈文档.md',
        '页面和组件结构分析.md',
        '小程序资源管理清单.md',
        'UI_DESIGN_GUIDE.md'
    ]

    success_count = 0
    fail_count = 0

    for file_name in files:
        file_path = os.path.join(docs_dir, file_name)
        if os.path.exists(file_path):
            if process_file(file_path):
                success_count += 1
            else:
                fail_count += 1
        else:
            print(f"[ERROR] 文件不存在: {file_path}")
            fail_count += 1

    print(f"\n处理完成: 成功 {success_count} 个, 失败 {fail_count} 个")

if __name__ == '__main__':
    main()
