export type RentalRuleProductType = 'vehicle' | 'special-offer'

export interface RentalRuleSectionItem {
  title: string
  description: string
}

export interface RentalRuleSection {
  id: string
  title: string
  summary?: string
  highlight?: string
  items?: RentalRuleSectionItem[]
  content?: string
  images?: string[]
}

export interface RentalRuleDocument {
  productType: RentalRuleProductType
  version: string
  sections: RentalRuleSection[]
}
