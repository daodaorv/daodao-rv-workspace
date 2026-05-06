import { request } from '@/utils/request'

export interface BannerItem {
  id: string
  title?: string
  image: string
  link?: string
  sort?: number
}

export interface NoticeItem {
  id: string
  content: string
  link?: string
  sort?: number
}

export async function getBanners(): Promise<BannerItem[]> {
  const response = await request<BannerItem[]>({
    url: '/v1/miniprogram/banners',
    method: 'GET'
  })
  return response.data
}

export async function getNotices(): Promise<NoticeItem[]> {
  const response = await request<NoticeItem[]>({
    url: '/v1/miniprogram/notices',
    method: 'GET'
  })
  return response.data
}
