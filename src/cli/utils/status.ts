/**
 * 获取状态文本
 */
export function getStatusText(status: string): string {
  const statusMap: Record<string, string> = {
    'not_started': '未开始',
    'partial': '进行中',
    'completed': '已完成'
  };
  return statusMap[status] || status;
}
