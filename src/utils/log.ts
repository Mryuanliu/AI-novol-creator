import fs from 'fs/promises';
import path from 'path';

export async function logLLMparams(params: any, dirName: string) {
  // 生成带时间戳的文件名
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  const timestamp = `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;

  // 创建目录（如果不存在）
  const dirPath = path.join('./output/debuger', dirName);
  await fs.mkdir(dirPath, { recursive: true });

  // 写入文件
  const paramsPath = path.join(dirPath, `llm_params_${timestamp}.json`);
  await fs.writeFile(paramsPath, JSON.stringify(params, null, 2));
  console.log(`LLM params logged to ${paramsPath}`);
}