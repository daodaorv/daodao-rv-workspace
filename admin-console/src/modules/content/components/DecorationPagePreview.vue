<template>
  <div class="preview-layout">
    <div class="preview-device">
      <div class="preview-device__frame">
        <div class="preview-device__status">
          <span>09:41</span>
          <span>{{ model.key }}</span>
        </div>

        <div class="preview-device__screen">
          <div class="preview-device__header">
            <small>小程序页面预览</small>
            <strong>{{ model.title }}</strong>
            <p>{{ model.description }}</p>
          </div>

          <div class="preview-device__content">
            <section
              v-for="(section, index) in model.sections"
              :key="`${section.kind}-${index}`"
              class="preview-section"
            >
              <template v-if="section.kind === 'banner_carousel'">
                <div class="preview-section__header">
                  <strong>{{ section.title }}</strong>
                  <span>{{ section.items.length }} 张</span>
                </div>
                <div class="preview-banner">
                  <div class="preview-banner__hero">
                    <img
                      v-if="section.items[0]?.image"
                      :src="section.items[0].image"
                      :alt="section.items[0].title"
                    />
                    <div v-else class="preview-placeholder">未上传轮播图</div>
                    <div class="preview-banner__overlay">
                      <strong>{{ section.items[0]?.title || '轮播主视觉' }}</strong>
                      <small>{{ resolveLinkText(section.items[0]?.link) }}</small>
                    </div>
                  </div>

                  <div class="preview-banner__thumbs">
                    <article
                      v-for="item in section.items"
                      :key="item.id"
                      class="preview-banner__thumb"
                    >
                      <div class="preview-banner__thumb-badge">{{ item.title || 'Banner' }}</div>
                    </article>
                  </div>
                </div>
              </template>

              <template v-else-if="section.kind === 'notice_board'">
                <div class="preview-section__header">
                  <strong>{{ section.title }}</strong>
                  <span>{{ section.items.length }} 条</span>
                </div>
                <div class="preview-notice-list">
                  <article
                    v-for="item in section.items"
                    :key="item.id"
                    class="preview-notice-item"
                  >
                    <span class="preview-notice-item__tag">公告</span>
                    <div>
                      <strong>{{ item.content }}</strong>
                      <small>{{ resolveLinkText(item.link) }}</small>
                    </div>
                  </article>
                </div>
              </template>

              <template v-else-if="section.kind === 'hero'">
                <div class="preview-hero">
                  <img v-if="section.image" :src="section.image" :alt="section.title" />
                  <div v-else class="preview-placeholder">未上传背景图</div>
                  <div class="preview-hero__overlay">
                    <span>视觉头图</span>
                    <strong>{{ section.title }}</strong>
                    <p>{{ section.subtitle }}</p>
                  </div>
                </div>
              </template>

              <template v-else-if="section.kind === 'feature_grid'">
                <div class="preview-section__header">
                  <strong>{{ section.title }}</strong>
                  <span>{{ section.cards.length }} 个入口</span>
                </div>
                <div class="preview-feature-grid">
                  <article
                    v-for="card in section.cards"
                    :key="card.id"
                    class="preview-feature-card"
                  >
                    <img v-if="card.image" :src="card.image" :alt="card.title" />
                    <div v-else class="preview-placeholder">未上传卡片图</div>
                    <div class="preview-feature-card__overlay">
                      <strong>{{ card.title }}</strong>
                      <p>{{ card.subtitle }}</p>
                    </div>
                  </article>
                </div>
              </template>

              <template v-else-if="section.kind === 'empty_state'">
                <div class="preview-empty">
                  <img v-if="section.image" :src="section.image" :alt="section.title" />
                  <div v-else class="preview-placeholder">未上传空状态图</div>
                  <strong>{{ section.title }}</strong>
                  <p>{{ section.subtitle }}</p>
                  <button type="button">{{ section.buttonText || '立即操作' }}</button>
                </div>
              </template>

              <template v-else-if="section.kind === 'poster'">
                <div class="preview-poster">
                  <div class="preview-poster__image">
                    <img v-if="section.image" :src="section.image" :alt="section.title" />
                    <div v-else class="preview-placeholder">未上传海报底图</div>
                  </div>
                  <div class="preview-poster__copy">
                    <strong>{{ section.title }}</strong>
                    <p>{{ section.subtitle }}</p>
                  </div>
                </div>
              </template>

              <template v-else>
                <div class="preview-generic">
                  <strong>{{ section.title }}</strong>
                  <p>{{ section.summary }}</p>
                </div>
              </template>
            </section>
          </div>
        </div>
      </div>
    </div>

    <aside class="preview-side">
      <div class="preview-side__card" :class="{ 'preview-side__card--error': previewErrors.length > 0 }">
        <span class="preview-side__label">校验状态</span>
        <strong>{{ previewErrors.length > 0 ? '存在待处理问题' : '当前草稿结构正常' }}</strong>
        <p class="preview-side__hint">
          {{ previewErrors.length > 0 ? '以下问题来自后端预览校验，可直接按区块修正。' : '点击“预览校验”会按后端规则重新校验当前草稿。' }}
        </p>
        <ul v-if="previewErrors.length > 0" class="preview-errors">
          <li v-for="item in previewErrors" :key="item">{{ item }}</li>
        </ul>
      </div>

      <details class="preview-side__card preview-side__raw">
        <summary>原始预览数据</summary>
        <pre>{{ previewJson }}</pre>
      </details>
    </aside>
  </div>
</template>

<script setup lang="ts">
import type { DecorationPreviewModel } from '../page-decoration-page-logic'

defineProps<{
  model: DecorationPreviewModel
  previewErrors: string[]
  previewJson: string
}>()

function resolveLinkText(value?: string) {
  return value && value.trim() ? value : '未设置跳转路径'
}
</script>

<style scoped>
.preview-layout {
  display: grid;
  grid-template-columns: minmax(280px, 380px) minmax(280px, 1fr);
  gap: 20px;
  align-items: start;
}

.preview-device__frame,
.preview-side__card {
  border: 1px solid var(--dd-line);
  background: #ffffff;
}

.preview-device__frame {
  border-radius: 28px;
  padding: 14px;
  background: linear-gradient(180deg, #f8fafc 0%, #eef2f7 100%);
  box-shadow: inset 0 0 0 1px rgba(148, 163, 184, 0.18);
}

.preview-device__status {
  display: flex;
  justify-content: space-between;
  padding: 2px 10px 12px;
  font-size: 12px;
  color: #64748b;
}

.preview-device__screen {
  overflow: hidden;
  border-radius: 22px;
  background: #f8fafc;
  border: 1px solid rgba(148, 163, 184, 0.18);
}

.preview-device__header {
  padding: 18px 18px 16px;
  background: #ffffff;
  border-bottom: 1px solid rgba(148, 163, 184, 0.16);
}

.preview-device__header small,
.preview-section__header span,
.preview-side__label,
.preview-side__hint,
.preview-notice-item small,
.preview-banner__overlay small {
  color: #64748b;
}

.preview-device__header small {
  display: block;
  margin-bottom: 6px;
  font-size: 12px;
}

.preview-device__header strong {
  display: block;
  font-size: 18px;
}

.preview-device__header p {
  margin: 8px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: #475569;
}

.preview-device__content {
  display: grid;
  gap: 14px;
  max-height: 720px;
  padding: 18px;
  overflow: auto;
}

.preview-section {
  display: grid;
  gap: 12px;
}

.preview-section__header {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: baseline;
}

.preview-banner,
.preview-hero,
.preview-empty,
.preview-poster,
.preview-generic,
.preview-notice-item,
.preview-side__card {
  border-radius: 8px;
}

.preview-banner__hero,
.preview-hero,
.preview-feature-card,
.preview-poster__image {
  position: relative;
  overflow: hidden;
  min-height: 160px;
  border-radius: 8px;
  background: #e2e8f0;
}

.preview-banner__hero img,
.preview-hero img,
.preview-feature-card img,
.preview-poster__image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.preview-banner__overlay,
.preview-hero__overlay,
.preview-feature-card__overlay {
  position: absolute;
  inset: auto 0 0;
  display: grid;
  gap: 6px;
  padding: 16px;
  background: linear-gradient(180deg, rgba(15, 23, 42, 0.02) 0%, rgba(15, 23, 42, 0.72) 100%);
  color: #ffffff;
}

.preview-banner__thumbs {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(72px, 1fr));
  gap: 8px;
}

.preview-banner__thumb {
  min-height: 56px;
  padding: 10px;
  border-radius: 8px;
  background: #ffffff;
  border: 1px solid rgba(148, 163, 184, 0.2);
}

.preview-banner__thumb-badge {
  display: inline-flex;
  align-items: center;
  min-height: 20px;
  padding: 0 8px;
  border-radius: 999px;
  background: #eff6ff;
  color: #2563eb;
  font-size: 12px;
}

.preview-notice-list {
  display: grid;
  gap: 10px;
}

.preview-notice-item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 10px;
  padding: 12px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  background: #ffffff;
}

.preview-notice-item strong {
  display: block;
  line-height: 1.5;
}

.preview-notice-item__tag {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  background: #fff7ed;
  color: #c2410c;
  font-size: 12px;
}

.preview-feature-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.preview-feature-card {
  min-height: 140px;
}

.preview-feature-card__overlay p,
.preview-hero__overlay p,
.preview-empty p,
.preview-poster__copy p,
.preview-generic p {
  margin: 0;
  line-height: 1.5;
}

.preview-empty,
.preview-generic {
  justify-items: center;
  padding: 22px 18px;
  text-align: center;
  background: #ffffff;
  border: 1px solid rgba(148, 163, 184, 0.18);
}

.preview-empty img {
  width: 140px;
  height: 100px;
  object-fit: contain;
}

.preview-empty button {
  min-width: 112px;
  height: 36px;
  border: 0;
  border-radius: 999px;
  background: #2563eb;
  color: #ffffff;
  cursor: default;
}

.preview-poster {
  display: grid;
  gap: 12px;
  padding: 14px;
  background: #ffffff;
  border: 1px solid rgba(148, 163, 184, 0.18);
}

.preview-poster__image {
  min-height: 280px;
}

.preview-poster__copy {
  display: grid;
  gap: 8px;
}

.preview-placeholder {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  min-height: 120px;
  padding: 16px;
  text-align: center;
  color: #64748b;
  background: repeating-linear-gradient(
    135deg,
    rgba(148, 163, 184, 0.18),
    rgba(148, 163, 184, 0.18) 12px,
    rgba(241, 245, 249, 0.86) 12px,
    rgba(241, 245, 249, 0.86) 24px
  );
}

.preview-side {
  display: grid;
  gap: 16px;
}

.preview-side__card {
  display: grid;
  gap: 10px;
  padding: 16px;
  background: #ffffff;
}

.preview-side__card--error {
  border-color: rgba(234, 88, 12, 0.35);
  background: #fff7ed;
}

.preview-side__label {
  font-size: 12px;
}

.preview-side__hint {
  margin: 0;
  line-height: 1.5;
}

.preview-errors {
  margin: 0;
  padding-left: 18px;
  color: #9a3412;
  line-height: 1.5;
}

.preview-side__raw summary {
  cursor: pointer;
  font-weight: 600;
}

.preview-side__raw pre {
  margin: 0;
  padding: 14px;
  border-radius: 8px;
  background: #0f172a;
  color: #dbeafe;
  font-size: 12px;
  overflow: auto;
}

@media (max-width: 1280px) {
  .preview-layout {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 720px) {
  .preview-feature-grid {
    grid-template-columns: 1fr;
  }
}
</style>
