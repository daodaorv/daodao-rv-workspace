from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, PageBreak, Table, TableStyle, KeepTogether
from reportlab.lib import colors
from reportlab.pdfgen.canvas import Canvas

OUT='outputs/叨叨房车租赁合同.pdf'
pdfmetrics.registerFont(TTFont('Deng', r'C:\Windows\Fonts\Deng.ttf'))
pdfmetrics.registerFont(TTFont('DengBold', r'C:\Windows\Fonts\Dengb.ttf'))
styles=getSampleStyleSheet()
styles.add(ParagraphStyle(name='CN',fontName='Deng',fontSize=9.4,leading=15.2,spaceAfter=4,textColor=colors.HexColor('#20242a')))
styles.add(ParagraphStyle(name='Small',parent=styles['CN'],fontSize=8.5,leading=13))
styles.add(ParagraphStyle(name='H1CN',fontName='DengBold',fontSize=16,leading=24,alignment=TA_CENTER,spaceAfter=12,textColor=colors.HexColor('#172b4d')))
styles.add(ParagraphStyle(name='H2CN',fontName='DengBold',fontSize=11.2,leading=17,spaceBefore=8,spaceAfter=5,textColor=colors.HexColor('#172b4d')))
styles.add(ParagraphStyle(name='Lead',parent=styles['CN'],fontSize=10,leading=17,spaceAfter=8))

def P(s, style='CN'): return Paragraph(s,styles[style])
def footer(c:Canvas,doc):
    c.saveState(); c.setFont('Deng',8); c.setFillColor(colors.HexColor('#667085'))
    c.drawString(20*mm,10*mm,'叨叨房车租赁合同')
    c.drawRightString(190*mm,10*mm,f'第 {doc.page} 页')
    c.restoreState()

doc=SimpleDocTemplate(OUT,pagesize=A4,rightMargin=20*mm,leftMargin=20*mm,topMargin=17*mm,bottomMargin=17*mm,title='房车租赁合同',author='深圳市叨叨网络科技有限公司')
story=[]
story += [P('房车租赁合同','H1CN'), P('合同编号：{{orderNo}}','Lead')]
info=[['出租方（甲方）','深圳市叨叨网络科技有限公司'],['承租方（乙方）','{{tenantName}}'],['身份证件号码','{{tenantIdentity}}'],['车牌号','{{vehiclePlateNumber}}'],['租期','{{rentalPeriod}}']]
t=Table(info,colWidths=[35*mm,135*mm]); t.setStyle(TableStyle([('FONTNAME',(0,0),(-1,-1),'Deng'),('FONTSIZE',(0,0),(-1,-1),9.5),('LEADING',(0,0),(-1,-1),15),('BACKGROUND',(0,0),(0,-1),colors.HexColor('#f2f4f7')),('GRID',(0,0),(-1,-1),0.35,colors.HexColor('#d0d5dd')),('VALIGN',(0,0),(-1,-1),'MIDDLE'),('LEFTPADDING',(0,0),(-1,-1),7),('RIGHTPADDING',(0,0),(-1,-1),7),('TOPPADDING',(0,0),(-1,-1),6),('BOTTOMPADDING',(0,0),(-1,-1),6)])); story += [t,Spacer(1,8)]
story += [P('<b>特别提示：</b>请重点阅读第 3 条费用与押金、第 4 条车辆使用及事故、第 5 条还车与违章、第 6 条取消及违约。乙方完成君子签实名电子签署后，本合同生效；订单信息和签署记录由系统自动留存。','Lead')]
sections=[
('一、租赁标的与订单','1. 甲方将订单所载车辆出租给乙方，车牌号、租期、取还车地点、租金及已选服务以订单快照和费用明细为准。车况、油量、里程、随车物品及交接照片以《车辆交接验收单》为准。\n2. 订单须经甲方确认；因车辆资源、年检、维修或不可归责于甲方的原因无法提供原车时，甲方可提供同等级替代车；无法提供的，退还未履行部分费用并赔偿可证明的直接损失。'),
('二、取车与使用','1. 乙方及授权驾驶人须本人提供有效驾驶证、身份证明并完成甲方要求的培训；未经备案和培训的人员不得驾驶。乙方应遵守交通法规、核定载人数和车辆尺寸限制，不得酒驾、超载、营运、转租、抵押、牵引拖挂、进入自动洗车机或从事危险活动。\n2. 乙方应妥善保管车辆和设备，发现故障、事故或安全隐患须立即停车并联系甲方，未经甲方同意不得自行维修或送非指定维修厂。'),
('三、费用与押金','1. 租金及订单服务费按订单快照结算。燃油、充电、停车、通行、营地、加水排污、门票及食宿等使用费用由乙方承担。\n2. 租赁保证金为 10000 元/车，违章保证金为 5000 元/车；甲方不收现金。还车结算及车损费用核清后解除租赁保证金担保；违章保证金在还车后 30 个工作日内无违章或取得处理凭证后解冻。\n3. 乙方授权甲方从保证金及应付款中抵扣租金、服务费、油费、违章、拖车、维修、清洁、停运损失及其他经核实应由乙方承担的费用；不足部分乙方应补足。'),
('四、事故、损坏与保险','1. 事故发生后乙方应立即报警、保护现场、通知甲方及保险机构并配合定损。因乙方或其授权驾驶人违法、过错、未按培训操作、擅自交由他人驾驶或违反本合同造成的损失、保险免赔及保险不赔部分由乙方承担。\n2. 车辆自然故障由甲方负责；乙方原因造成的维修费、拖车费、停运损失及第三方损失由乙方承担。任何车损减免或增值保障须另行签署协议，未另签的按本合同及实际损失承担。'),
('五、还车、超时与违章','1. 乙方应按订单约定时间和地点还车，并按取车时状态归还车辆、设备、证件及钥匙；油量、清洁、水箱、设备和损伤以《车辆交接验收单》为准。\n2. 未经甲方书面或系统确认逾期还车的，按订单规则及超时费标准计费；甲方有权在必要时收回车辆。\n3. 交通违法由乙方及时处理并承担罚款、代办及由此产生的合理费用；甲方可凭合法记录和处理凭证从违章保证金中抵扣。'),
('六、变更、取消与提前还车','1. 变更租期、驾驶人、车型或取还车地点须经甲方确认并由系统修改，产生的差额由乙方补退。\n2. 取消损失金按提车前时间计算：提前 120 小时以上 30%，72 至 120 小时 40%，24 至 72 小时 70%，24 小时以内或未提车 100%（均按车辆租金计）。特惠订单以订单规则为准。甲方已将车辆重新出租的，应按实际覆盖天数冲抵相应损失金。\n3. 提车后因乙方原因提前还车，未使用部分租金及已选服务费原则上不退；因甲方原因无法继续使用的，按未履行部分退减并协助安排。'),
('七、违约、信息与争议','1. 乙方逾期付款、拒不还车、擅自转租或严重违反使用规范的，甲方可暂停服务、解除合同并收回车辆；乙方应承担实际损失、合理维权费用及合同约定费用。\n2. 甲方按个人信息保护法处理乙方身份、联系方式、行程、车况影像及结算资料，用于履约、风控、理赔、结算和争议处理，并在法定或必要范围内提供给合作方。\n3. 不可抗力导致不能履行的，受影响方应及时通知并提供证明，双方按未履行部分协商处理。争议协商不成的，由甲方所在地深圳市有管辖权的人民法院管辖。'),
('八、合同效力与签署','1. 本合同与订单快照、《车辆交接验收单》《车辆使用培训确认单》及费用明细共同构成租车文件；车况事实以验收单为准，费用以订单及费用明细为准。\n2. 本合同经双方通过君子签完成实名电子签署后生效，电子签名、签署时间、签署证据与纸质签名具有同等证明效力。部分条款无效不影响其他条款。\n\n甲方：深圳市叨叨网络科技有限公司（君子签企业签署）\n乙方：{{tenantName}}（君子签实名签署）\n签名：由君子签电子签名自动生成    签署日期：由君子签系统自动生成')]
for title,body in sections:
    story += [P(title,'H2CN')]
    paragraphs = [P(para) for para in body.split('\n')]
    story.append(KeepTogether(paragraphs))
story += [Spacer(1,10),P('<b>签署字段（订单自动带入）</b>：订单号、姓名、身份证件号码、车牌号、租期；签名由君子签实名签署产生。除上述订单字段外，本合同不要求客户手工补录其他正文信息。','Small')]
doc.build(story,onFirstPage=footer,onLaterPages=footer)
print(OUT)
