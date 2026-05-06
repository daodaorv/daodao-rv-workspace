/**
 * Vue 3 模块类型声明（uni-app 环境）
 */
declare module 'vue' {
	export function ref<T>(value: T): any;
	export function computed<T>(getter: () => T): any;
	export function watch(...args: any[]): any;
	export function onMounted(fn: () => void): void;
	export function onUnmounted(fn: () => void): void;
	export function nextTick(fn?: () => void): Promise<void>;
	export function reactive<T extends object>(target: T): any;
	export function readonly<T>(target: T): any;
	export function watchEffect(effect: () => void): any;
	export function provide(key: string | symbol, value: any): void;
	export function inject<T>(key: string | symbol, defaultValue?: T): T;
}

/**
 * Vue 3 编译器宏（仅在 <script setup> 中可用）
 */
declare global {
	const defineProps: <T = any>(props?: T) => T;
	const defineEmits: <T = any>(emits?: T) => T;
	const defineExpose: <T = any>(exposed?: T) => void;
	const withDefaults: <T, D>(props: T, defaults: D) => T & D;
}
