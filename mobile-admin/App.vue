<script>
export default {}
</script>

<style src="../shared/ui/direction-b.css"></style>

<style>
page {
  background: var(--dd-bg);
  color: var(--dd-ink);
  font-family: var(--dd-font-sans);
  font-size: var(--dd-mobile-body);
  line-height: var(--dd-leading-body);
}
.screen { padding: 32rpx; }
.title {
  font-size: var(--dd-mobile-title);
  font-weight: 700;
  line-height: var(--dd-leading-title);
  margin-bottom: 28rpx;
}
.error { color: var(--dd-danger); }

.direction-b-wordmark { width: 264rpx; height: 68rpx; margin-bottom: 12rpx; }
.direction-b-screen .card {
  margin-bottom: 24rpx;
  padding: 24rpx;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
  box-shadow: var(--dd-shadow-card);
}
.direction-b-screen .section-title {
  color: var(--dd-nav);
  font-weight: 700;
  margin-bottom: 12rpx;
}
.direction-b-screen .support {
  color: var(--dd-text-secondary);
  font-size: var(--dd-mobile-support);
  line-height: var(--dd-leading-support);
}
.direction-b-screen .action {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 88rpx;
  margin: 0;
  padding: 12rpx 20rpx;
  color: var(--dd-nav);
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  font-size: var(--dd-mobile-button);
  line-height: var(--dd-leading-title);
  white-space: normal;
}
.direction-b-screen .action::after { border: 0; }
.direction-b-screen .action.action-primary {
  background: var(--dd-action-primary);
  border-color: var(--dd-action-primary);
  color: var(--dd-action-primary-text);
}
.direction-b-screen .action.action-primary:not([disabled]):hover,
.direction-b-screen .action.action-primary:not([disabled]):active,
.direction-b-screen .action.action-primary.button-hover:not([disabled]) {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
  border-color: var(--dd-orange-700);
}
button[type='primary']:not([plain]):not([disabled]) {
  color: var(--dd-action-primary-text);
  background: var(--dd-action-primary);
  border-color: var(--dd-action-primary);
}

button[type='primary']:not([plain]):not([disabled]):hover,
button[type='primary']:not([plain]):not([disabled]):active,
button[type='primary'].button-hover:not([plain]):not([disabled]) {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
  border-color: var(--dd-orange-700);
}

.direction-b-screen .action[disabled] {
  color: var(--dd-text-secondary);
  background: var(--dd-line-soft);
  border-color: var(--dd-line);
}
.direction-b-screen .status-pill {
  display: inline-flex;
  align-items: center;
  padding: 4rpx 16rpx;
  border-radius: 999px;
  background: var(--dd-teal-100);
  color: var(--dd-teal-800);
  font-size: var(--dd-mobile-support);
  line-height: var(--dd-leading-support);
}
.direction-b-screen .status-pill.status-pending {
  background: var(--dd-orange-100);
  color: var(--dd-ink);
}
.direction-b-screen .status-pill.status-warning {
  background: var(--dd-warning-soft);
  color: var(--dd-warning);
}
.direction-b-screen .status-pill.status-danger {
  background: var(--dd-danger-soft);
  color: var(--dd-danger);
}
.direction-b-screen .status-pill.status-success {
  background: var(--dd-success-soft);
  color: var(--dd-success);
}
.direction-b-screen .status-pill.status-neutral {
  background: var(--dd-line-soft);
  color: var(--dd-ink);
}
</style>
