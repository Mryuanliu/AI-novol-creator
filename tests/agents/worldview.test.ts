// tests/agents/worldview.test.ts
import { WorldviewAgent } from '../../src/agents/worldview';
import { NovelConfigSchema } from '../../src/models/novel';

describe('WorldviewAgent', () => {
  let agent: WorldviewAgent;
  let mockLLMClient: any;

  beforeEach(() => {
    mockLLMClient = {
      chat: jest.fn().mockResolvedValue(
        '时代背景：古代修真\n地理环境：九洲大地\n历史背景：上古时代至今的历史'
      )
    };
    agent = new WorldviewAgent(mockLLMClient, {
      enabled: true,
      temperature: 0.8,
      systemPrompt: '你是世界观专家'
    });
  });

  it('应该成功执行', async () => {
    const novelConfig = {
      name: '测试小说',
      description: '测试描述',
      genre: '玄幻',
      targetReaders: '青年',
      targetWordCount: 100000,
      summary: '一个关于修仙的故事',
      protagonist: {
        name: '张三',
        age: 20,
        personality: ['勇敢'],
        background: '普通少年',
        abilities: [],
        role: 'main' as const,
        relationships: {}
      },
      createdAt: new Date(),
      status: 'init' as const
    };

    const result = await agent.execute({ novelConfig });

    expect(result.success).toBe(true);
    expect(result.data).toHaveProperty('worldview');
    expect(result.data).toHaveProperty('worldviewText');
  });

  it('应该验证输出正确', () => {
    expect(agent.validateOutput('时代背景：古代')).toBe(true);
    expect(agent.validateOutput('简短内容')).toBe(false);
  });

  it('应该正确格式化输出', () => {
    const output = agent.formatOutput('时代背景：古代');
    expect(output).toContain('# 世界观设定');
    expect(output).toContain('时代背景：古代');
    expect(output).toContain('生成时间');
  });
});
