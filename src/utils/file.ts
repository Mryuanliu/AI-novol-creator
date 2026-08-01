// src/utils/file.ts
import fs from 'fs/promises';
import path from 'path';

/**
 * 确保目录存在
 */
export async function ensureDir(dir: string): Promise<void> {
  try {
    await fs.access(dir);
  } catch {
    await fs.mkdir(dir, { recursive: true });
  }
}

/**
 * 读取文件
 */
export async function readFile(filePath: string): Promise<string> {
  try {
    return await fs.readFile(filePath, 'utf-8');
  } catch (error) {
    throw new Error(`读取文件失败 ${filePath}: ${error instanceof Error ? error.message : '未知错误'}`);
  }
}

/**
 * 写入文件
 */
export async function writeFile(filePath: string, content: string): Promise<void> {
  try {
    await ensureDir(path.dirname(filePath));
    await fs.writeFile(filePath, content, 'utf-8');
  } catch (error) {
    throw new Error(`写入文件失败 ${filePath}: ${error instanceof Error ? error.message : '未知错误'}`);
  }
}

/**
 * 删除文件
 */
export async function deleteFile(filePath: string): Promise<void> {
  try {
    await fs.unlink(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
  }
}

/**
 * 检查文件是否存在
 */
export async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * 读取JSON文件
 */
export async function readJSON<T = any>(filePath: string): Promise<T> {
  const content = await readFile(filePath);
  try {
    return JSON.parse(content) as T;
  } catch (error) {
    throw new Error(`JSON解析失败 ${filePath}: ${error instanceof Error ? error.message : '未知错误'}`);
  }
}

/**
 * 写入JSON文件
 */
export async function writeJSON(filePath: string, data: any, pretty: boolean = true): Promise<void> {
  const content = pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data);
  await writeFile(filePath, content);
}

/**
 * 列出目录下的文件
 */
export async function listFiles(dir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const files: string[] = [];

    for (const entry of entries) {
      if (entry.isFile()) {
        files.push(path.join(dir, entry.name));
      }
    }

    return files;
  } catch (error) {
    throw new Error(`列出文件失败 ${dir}: ${error instanceof Error ? error.message : '未知错误'}`);
  }
}

/**
 * 列出目录下的子目录
 */
export async function listDirs(dir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const dirs: string[] = [];

    for (const entry of entries) {
      if (entry.isDirectory()) {
        dirs.push(path.join(dir, entry.name));
      }
    }

    return dirs;
  } catch (error) {
    throw new Error(`列出目录失败 ${dir}: ${error instanceof Error ? error.message : '未知错误'}`);
  }
}

/**
 * 递归删除目录
 */
export async function removeDir(dir: string): Promise<void> {
  try {
    await fs.rm(dir, { recursive: true, force: true });
  } catch (error) {
    throw new Error(`删除目录失败 ${dir}: ${error instanceof Error ? error.message : '未知错误'}`);
  }
}
