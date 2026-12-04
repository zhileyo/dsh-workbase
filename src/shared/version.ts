/** 构建时由 build.mjs 以 define 注入 package.json 的版本号；tsx 直跑测试时该标识不存在。 */
declare const __WB_VERSION__: string;
/** 与发版一致的版本号，取不到时为空串，界面自行降级。 */
export const workbaseVersion = typeof __WB_VERSION__ === 'string' ? __WB_VERSION__ : '';
