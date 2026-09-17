// Approved by the user in this task. Business field values still require verification.
export const contractTemplates = [
  {
    "id": "rental-v1",
    "title": "房车租赁合同",
    "text": "合同编号：{{contractNo}}；订单编号：{{orderNo}}；文本版本：{{version}}。\n\n出租方：{{lessorName}}，统一社会信用代码：{{lessorCreditCode}}，联系地址及电话：{{lessorContact}}。承租方：{{renterName}}，证件类型及号码：{{renterIdentity}}，联系地址及电话：{{renterContact}}。实际出租方、平台服务方、收款方不一致的，应在签前说明各自角色及授权依据，不得默认均为平台公司。\n\n一、租赁标的为{{vehicleModel}}，号牌{{plateNumber}}，车架号{{vin}}，登记类型{{registrationType}}，核载人数{{seats}}。承租人及授权驾驶员须持与实车相符的驾驶资格，不根据业务车型分类自动推断准驾范围。授权驾驶员名单为{{authorizedDrivers}}。\n\n二、租期自{{pickupTime}}至{{returnTime}}，取车地点{{pickupLocation}}，还车地点{{returnLocation}}。续租、异地还车或更换驾驶员须双方书面确认并形成变更记录，不以口头告知自动延长。\n\n三、租金{{rentalAmount}}元，已选保险方案及费用{{insuranceTerms}}，附加服务及费用{{extras}}，优惠{{discountAmount}}元，应付租赁价款{{payableAmount}}元。车辆押金{{vehicleDeposit}}元、违章押金{{violationDeposit}}元及各自收取、退还条件{{depositReturnRule}}分别列明。押金不直接视为经营收入；争议扣款须说明依据并提供凭证。\n\n四、里程限制、超里程单价、能源补还及迟还规则为{{usageCharges}}；取消、退订、提前还车及不可归责于承租人的无法交车处理为{{cancellationRules}}。未列明的收费不因本合同笼统表述自动成立。\n\n五、车辆取还均形成独立的《叨叨房车车辆交接验收单》，对应编号{{pickupAcceptanceNo}}、{{returnAcceptanceNo}}。签前已有单据作为附件固定；后续交接单独确认，不向已签合同静默追加照片、损伤或收费。验收签字确认车况事实，不自动确认损害归责或赔偿金额。\n\n六、禁止超载、酒驾、违法使用及未经同意转租。故障、事故和交通违法处理按{{incidentProcedure}}执行。责任、维修项目、停运损失和赔偿须依据事实、保险及适用法律分别认定，不采用概括性“全部由承租人承担”。\n\n七、实际保险人、保单号、保险期限、责任限额及免责内容为{{insurancePolicy}}。页面所选保险服务及收费不代表已经实际承保。出租方交付前应提供可核验材料。\n\n八、通知送达、个人资料处理和留存规则见{{privacyNoticeVersion}}及{{noticeRule}}。合同变更、解除和争议解决方式为{{terminationAndDispute}}；不得同时填写互相排斥的仲裁和诉讼约定。\n\n九、本合同及签前固定附件经必要当事人完成签署，并满足{{effectiveCondition}}时生效。电子签署不证明付款、交车或保险生效。双方可下载并保存完整合同。\n\n出租方签署处：`出租方签署处`；承租方签署处：`承租方签署处`。若实际出租方为第三方，另确定平台是否需要作为服务方签署，不自动代签。"
  },
  {
    "id": "new-vehicle-sale-v1",
    "title": "新车买卖合同",
    "text": "编号{{contractNo}}；版本{{version}}；卖方{{sellerName}}及证照{{sellerIdentity}}；买方{{buyerName}}及证照{{buyerIdentity}}；双方联系信息{{contacts}}。平台若仅提供居间服务，应另签服务协议，不冒充经销商或车辆所有人。\n\n一、车辆品牌型号{{model}}、配置及选装明细{{configuration}}、数量{{quantity}}、车架号或锁定方式{{vinRule}}、制造及质量证明{{certificates}}、道路登记条件{{registrationConditions}}均为交付依据。宣传图片不替代双方确认的配置表。\n\n二、含税车价{{vehiclePrice}}元，选装{{optionPrice}}元，另列费用{{otherCharges}}，总价{{totalPrice}}元。预付金额{{advanceAmount}}元的性质明确为{{advanceNature}}，其退还或违约处理{{advanceRule}}；“定金”和“订金/预付款”不得混用。不得默认收取线上整车全款。\n\n三、各付款节点、金额和收款主体为{{paymentSchedule}}；资金实际到账另行核验。贷款申请、授信批准和放款并非本合同签署的当然结果。\n\n四、交付期限{{deliveryDeadline}}、地点{{deliveryLocation}}、交付资料{{deliveryDocuments}}、验收标准{{acceptanceCriteria}}和迟延处理{{delayRule}}。卖方须交付与约定相符并具备约定登记条件的车辆，交付采用统一验收单，保留质量异议及售后权利。\n\n五、运输风险、车辆交付、所有权转移及上牌义务分别按{{riskAndTitle}}约定。发票由{{invoiceIssuer}}开具；税费、上牌及运输费用承担{{taxAndRegistrationCosts}}。\n\n六、质量保证、保修服务、三包适用范围及维修联络为{{warranty}}，不以交付验收概括免除法定义务。合同解除、退款、违约责任、送达及争议条款为{{remediesAndDispute}}。\n\n七、合同生效条件{{effectiveCondition}}；附件包括最终配置清单、价格表、交付资料目录及已审核的授权证明。销售主体、品牌授权、售价或责任未确认时，本稿不可用于签约。\n\n卖方签署处：`卖方签署处`；买方签署处：`买方签署处`。"
  },
  {
    "id": "used-vehicle-sale-v1",
    "title": "二手房车买卖合同",
    "text": "编号{{contractNo}}；版本{{version}}；卖方{{sellerName}}及证照{{sellerIdentity}}；买方{{buyerName}}及证照{{buyerIdentity}}；居间方（如有）{{brokerName}}。卖方所有权或处置授权材料{{ownershipEvidence}}须核验。\n\n一、车辆号牌{{plateNumber}}、VIN{{vin}}、型号{{model}}、初次登记日期{{registrationDate}}、表显里程{{displayMileage}}及核验说明{{mileageEvidence}}。不得把表显值表述为已核实的真实累计里程。\n\n二、事故、泡水、火烧、维修、改装、营运、抵押、查封及其他影响交易事项逐项披露于{{conditionDisclosure}}。检测机构、检测日期和范围{{inspectionReport}}独立列示；平台验车不冒充专业检测。买方阅读及确认记录不得概括免除卖方对隐瞒、虚假陈述的责任。\n\n三、成交车价{{salePrice}}元；预付款{{advanceAmount}}元及性质{{advanceNature}}；价款支付节点{{paymentSchedule}}。居间服务费{{brokerFee}}元及承担方{{brokerFeePayer}}单列，不默认从车款扣除或成为买卖价款。\n\n四、过户条件、期限、办理主体及费用{{transferTerms}}。贷款清偿、解除抵押、违章处理、验车、保险衔接和登记资料{{preTransferRequirements}}未完成时，按约定暂停相应节点。合同签署不等于过户完成。\n\n五、交付时间地点{{deliveryTerms}}，钥匙及随车资料{{deliveredItems}}。买方验收按统一验收单实施；交付、风险转移、所有权转移、收款和过户分别记录。\n\n六、重大未披露车况、无法过户、付款违约等处理{{remedies}}；退款路径{{refundRoute}}；通知及争议方式{{noticeAndDispute}}；生效条件{{effectiveCondition}}。\n\n卖方签署处：`卖方签署处`；买方签署处：`买方签署处`。居间方仅在承担本合同明确义务时加入相应签署角色。"
  },
  {
    "id": "hosting-operation-v1",
    "title": "房车委托运营托管协议",
    "text": "编号{{contractNo}}；版本{{version}}；车主/有权委托人{{ownerName}}及证照{{ownerIdentity}}；运营方{{operatorName}}及证照{{operatorIdentity}}；车辆{{vehicleIdentification}}及权属依据{{ownershipEvidence}}。\n\n一、托管期限{{startDate}}至{{endDate}}；授权出租、调度、维护等具体范围{{authorizationScope}}，是否独家{{exclusivity}}。超授权业务须另行取得同意；本协议不当然包含出售、抵押或转委托权限。\n\n二、准入材料、保险、登记、维护要求{{admissionRequirements}}经核验后方可上架；车辆接收及退场按统一验收单确认。授权到期后不得继续承诺超期租赁，已有订单处理{{existingOrderRule}}另行落实。\n\n三、可分配收益定义{{revenueBasis}}，可扣项目{{allowedCosts}}，参与方及比例{{distributionShares}}，核算和结算周期{{settlementPeriod}}，账单确认及异议期{{objectionPeriod}}。各方比例须合计100%；押金、赔偿、销售本金及其他代收款不默认计入租金分润。费用和收入来源可追溯。\n\n四、维修保养审批限额{{repairApproval}}、保险事故与免赔承担{{insuranceResponsibility}}、停运和违约处理{{operationalRisk}}明确约定，不作未经确认的保本或固定回报承诺。\n\n五、车主自用预约、费用与租赁库存冲突处理{{ownerUseRules}}；经营方信息披露及对账义务{{reportingRules}}。预计收益不视为可提现余额。\n\n六、退出通知期{{exitNotice}}、未来订单处理{{futureOrderHandling}}、退车验收{{exitAcceptance}}及最终结算{{finalSettlement}}。已结算退款以调整记录处理，不删除历史账单或重复计提车主收益。\n\n七、资料处理、通知送达、协议变更和争议条款{{privacyNoticeAndDispute}}；生效条件{{effectiveCondition}}。\n\n委托人签署处：`委托人签署处`；运营方签署处：`运营方签署处`。"
  },
  {
    "id": "consignment-v1",
    "title": "二手房车委托寄售协议",
    "text": "编号{{contractNo}}；版本{{version}}；委托人{{ownerName}}及证照{{ownerIdentity}}；受托寄售方{{consigneeName}}及证照{{consigneeIdentity}}；车辆{{vehicleIdentification}}；权属及处置授权材料{{ownershipEvidence}}。\n\n一、寄售期限{{startDate}}至{{endDate}}；授权展示、带看及撮合范围{{authorityScope}}。不当然授权受托人代签买卖合同、降价、收取全部车款或处分车辆。\n\n二、对外报价{{listingPrice}}元、内部保留底价{{reservePrice}}元、调价及优惠确认方式{{priceChangeApproval}}。底价属于受限资料，不在公开车源接口披露。重大车况或价格变化须重新确认。\n\n三、成交佣金计算基数{{commissionBase}}、比例/定额{{commissionRateOrAmount}}、结算条件{{commissionTrigger}}；未成交收费政策{{unsoldFeeRule}}；停车、检测、整备、撤回等费用及批准程序{{additionalFeeRules}}逐项列明。原业务材料中的8%至10%和免费政策为待确认条件，不自动带入本协议。\n\n四、车辆接收车况、钥匙证照保管、停放地点和保管责任{{custodyTerms}}，试驾批准、人员资格、保险及出入记录{{testDriveTerms}}。寄售接收不使车辆自动加入出租库存。\n\n五、委托人如实披露{{conditionDisclosure}}；受托方按约定核验并保留披露证据，不以平台接收验车冒充第三方专业检测。\n\n六、成交后由实际买卖双方签署独立买卖合同。车款接收及转付依据{{paymentAuthority}}，过户、收款、交付分别确认，佣金不得因仅签意向书便自动结算。\n\n七、撤回、到期、解除及未成交退场{{withdrawalRule}}，结算争议{{settlementDispute}}。退场记录实际返场/离场事实，不因资料待补虚构停车期间；必要费用减免须有明确约定。\n\n八、资料处理、送达、争议及生效条件{{generalTerms}}。\n\n委托人签署处：`委托人签署处`；寄售方签署处：`寄售方签署处`。"
  }
] as const

export function templateFields(text: string) {
  return [...new Set([...text.matchAll(/\{\{(\w+)\}\}/g)].map(match => match[1]))]
}

export function renderContract(templateId: string, fields: Record<string, string>) {
  const template = contractTemplates.find(item => item.id === templateId)
  if (!template) throw new Error('合同模板不存在')
  const missing = templateFields(template.text).filter(key => !fields[key]?.trim())
  if (missing.length) throw new Error(`合同必填项缺失：${missing.join('、')}`)
  const escaped = (s: string) => s.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!))
  const text = template.text.replace(/([^；。\n：]+签署处)：`\1`/g, '$1：________________').replace(/\{\{(\w+)\}\}/g, (_, key) => fields[key])
  if (/\{\{|\}\}/.test(text)) throw new Error('合同仍包含未填写字段')
  return { title: template.title, html: '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>body{font-family:SimSun,serif;font-size:12pt;line-height:1.8;margin:24mm}h1{text-align:center;font-size:20pt}p{white-space:pre-wrap;overflow-wrap:anywhere}</style><body><h1>' + escaped(template.title) + '</h1>' + text.split(/\r?\n\s*\r?\n/).map(p => '<p>' + escaped(p.replace(/`/g, '')) + '</p>').join('') + '</body></html>' }
}
