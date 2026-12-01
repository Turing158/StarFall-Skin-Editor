import Markdown from 'react-markdown';
import { version } from '../../package.json';
import changelog from '../../CHANGELOG.md?raw';
import { Modal } from './Modal';

export function ChangelogDialog({ onClose }: { onClose: () => void }) {
  return <Modal title="更新日志" className="changelog-modal" onClose={onClose}>
    <p className="changelog-summary">当前版本 <strong>v{version}</strong></p>
    <article className="changelog-content" aria-label="版本更新记录" tabIndex={0}>
      <Markdown skipHtml components={{ h1: () => null }}>{changelog}</Markdown>
    </article>
  </Modal>;
}
