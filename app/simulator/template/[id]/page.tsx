'use client';

import { useParams } from 'next/navigation';
import { Simulator } from '../../../../src/simulator/Simulator';

/**
 * 模板本体编辑页：以 editTemplate 模式打开模拟器。
 * 所有保存（自动保存 / 手动保存 / 标题说明）都写回该模板本体，
 * 不会落到普通存档集合；与「载入副本」的只读复用流程互不干扰。
 */
export default function TemplateEditPage() {
  const { id } = useParams<{ id: string }>();
  return <main style={{ height: '100dvh', overflow: 'hidden' }}>
    <Simulator key={'tpl-' + id} saveId={id} editTemplate />
  </main>;
}
