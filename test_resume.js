const { NovelResumer } = require('./dist/resume/novel_resumer');

const resumer = new NovelResumer('output/novels');

async function test() {
  const data = await resumer.resume({
    novelName: '修仙'
  });

  console.log('\n=== 恢复结果 ===');
  console.log('小说名称:', data.novelConfig.name);
  console.log('章节数量:', data.chapters?.length || 0);
  if (data.chapters && data.chapters.length > 0) {
    console.log('\n章节列表:');
    data.chapters.forEach((ch, i) => {
      console.log(`${i + 1}. 第${ch.chapterNumber}章: ${ch.title}`);
      console.log(`   摘要: ${ch.summary.substring(0, 50)}...`);
      console.log(`   场景: ${ch.scenes.length}个`);
      console.log(`   角色: ${ch.characters.join(', ') || '无'}`);
    });
  }
}

test().catch(console.error);
