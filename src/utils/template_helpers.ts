/**
 * Handlebars 模板辅助函数
 * 提供各种实用的模板处理函数
 */

/**
 * 数组连接
 * 示例: {{join items "、"}}
 */
export function join(array: any[], separator: string = ', '): string {
  if (!Array.isArray(array)) return String(array);
  return array.map(item => String(item)).join(separator);
}

/**
 * 条件等于
 * 示例: {{#if (eq status "completed")}}
 */
export function eq(a: any, b: any): boolean {
  return a === b;
}

/**
 * 条件不等于
 */
export function ne(a: any, b: any): boolean {
  return a !== b;
}

/**
 * 大于
 * 示例: {{#if (gt index 5)}}
 */
export function gt(a: number, b: number): boolean {
  return a > b;
}

/**
 * 小于
 */
export function lt(a: number, b: number): boolean {
  return a < b;
}

/**
 * 大于等于
 */
export function gte(a: number, b: number): boolean {
  return a >= b;
}

/**
 * 小于等于
 */
export function lte(a: number, b: number): boolean {
  return a <= b;
}

/**
 * 数组长度
 */
export function length(array: any[]): number {
  return Array.isArray(array) ? array.length : 0;
}

/**
 * 格式化日期
 */
export function formatDate(date: string | Date, format: string = 'YYYY-MM-DD'): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  // 简单实现
  return d.toISOString().split('T')[0];
}

/**
 * 截断文本
 */
export function truncate(text: string, length: number, suffix: string = '...'): string {
  if (!text || text.length <= length) return text;
  return text.substring(0, length) + suffix;
}

/**
 * 默认值
 */
export function defaultValue(value: any, defaultValue: any): any {
  return value !== undefined && value !== null ? value : defaultValue;
}

/**
 * 加法
 */
export function add(a: number, b: number): number {
  return a + b;
}

/**
 * 减法
 */
export function sub(a: number, b: number): number {
  return a - b;
}

/**
 * 乘法
 */
export function mul(a: number, b: number): number {
  return a * b;
}

/**
 * 除法
 */
export function div(a: number, b: number): number {
  return b !== 0 ? a / b : 0;
}

/**
 * 取模
 */
export function mod(a: number, b: number): number {
  return a % b;
}

/**
 * 转大写
 */
export function uppercase(text: string): string {
  return String(text).toUpperCase();
}

/**
 * 转小写
 */
export function lowercase(text: string): string {
  return String(text).toLowerCase();
}

/**
 * 首字母大写
 */
export function capitalize(text: string): string {
  const str = String(text);
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * JSON字符串化
 */
export function json(obj: any): string {
  return JSON.stringify(obj);
}

/**
 * 随机选择
 */
export function random(array: any[]): any {
  if (!Array.isArray(array) || array.length === 0) return null;
  return array[Math.floor(Math.random() * array.length)];
}

/**
 * 数组第一项
 */
export function first(array: any[]): any {
  return Array.isArray(array) && array.length > 0 ? array[0] : null;
}

/**
 * 数组最后一项
 */
export function last(array: any[]): any {
  return Array.isArray(array) && array.length > 0 ? array[array.length - 1] : null;
}

/**
 * 检查是否为空
 */
export function empty(value: any): boolean {
  if (value === null || value === undefined) return true;
  if (Array.isArray(value) || typeof value === 'string') {
    return value.length === 0;
  }
  if (typeof value === 'object') {
    return Object.keys(value).length === 0;
  }
  return false;
}

/**
 * 范围生成
 */
export function range(start: number, end: number, step: number = 1): number[] {
  const result: number[] = [];
  for (let i = start; i < end; i += step) {
    result.push(i);
  }
  return result;
}

/**
 * 条件三元
 */
export function ternary(condition: any, trueValue: any, falseValue: any): any {
  return condition ? trueValue : falseValue;
}

/**
 * 计算进度百分比
 */
export function progress(current: number, total: number): number {
  if (total === 0) return 0;
  return Math.round((current / total) * 100);
}

/**
 * 获取对象属性
 * 用于动态访问对象属性
 */
export function get(obj: any, path: string): any {
  return path.split('.').reduce((acc, key) => acc && acc[key], obj);
}
