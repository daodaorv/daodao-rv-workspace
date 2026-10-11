import test from 'node:test'
import assert from 'node:assert/strict'
import { renderRichContent, richContentPlainText } from '../../utils/rich-content.ts'
test('结构化富文本渲染节点和媒体资源',()=>{const d={schema:'daodaorv.rich-content',version:1,nodes:[{type:'heading',html:'标题'},{type:'list',html:'<li>项目</li>'},{type:'video',assetId:'v1'}],assets:[{assetId:'v1',url:'https://cdn.example/video.mp4',version:1,hash:'h'}]};const html=renderRichContent(d);assert.match(html,/<h2>标题<\/h2>/);assert.match(html,/<ul>/);assert.match(html,/<video src=/);assert.equal(richContentPlainText(d),'标题 项目')})
test('拒绝旧字符串和危险媒体地址',()=>{assert.equal(renderRichContent('<script>alert(1)</script>'),'');assert.equal(renderRichContent({schema:'daodaorv.rich-content',version:1,nodes:[{type:'image',assetId:'x'}],assets:[{assetId:'x',url:'javascript:alert(1)'}]}),'')})
