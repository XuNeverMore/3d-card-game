import { Studio } from '../../Studio';

/** 每个项目一个独立地址，刷新/分享都能直接回到这一份创作 */
export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Studio projectId={id} />;
}
