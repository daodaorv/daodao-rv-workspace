import test from 'node:test'
import assert from 'node:assert/strict'

import { sanitizeHtml } from '../../utils/sanitize.ts'

test('sanitizeHtml removes executable markup and keeps safe content', () => {
  const result = sanitizeHtml('<p class="copy" onclick="alert(1)">安全</p><script>alert(2)</script><iframe src="x"></iframe>')

  assert.equal(result, '<p class="copy">安全</p>')
})

test('sanitizeHtml filters unsafe attributes and protocols', () => {
  const result = sanitizeHtml('<a href="javascript:alert(1)" title="ok" data-x="bad">链接</a><img src="https://example.com/a.png" onerror="alert(1)">')

  assert.equal(result, '<a href="#" title="ok">链接</a><img src="https://example.com/a.png">')
})
