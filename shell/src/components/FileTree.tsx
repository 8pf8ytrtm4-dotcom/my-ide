import type { TreeNode } from '../useWorkspace';

interface Props {
  node: TreeNode;
  depth?: number;
  activePath: string | null;
  onToggle: (n: TreeNode) => void;
  onOpenFile: (path: string) => void;
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      width="10" height="10" viewBox="0 0 10 10"
      className={`transition-nova shrink-0 text-[var(--fg-dim)] ${open ? 'rotate-90' : ''}`}
      fill="currentColor"
    >
      <path d="M3 1.5L7.5 5 3 8.5z" />
    </svg>
  );
}

function FileIcon({ isDir, name }: { isDir: boolean; name: string }) {
  if (isDir) {
    return (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.8" className="shrink-0">
        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
      </svg>
    );
  }
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  const color =
    ['ts', 'tsx'].includes(ext) ? '#3178c6'
    : ['js', 'jsx'].includes(ext) ? '#d4a017'
    : ext === 'py' ? '#3572A5'
    : ['c', 'h', 'cpp', 'hpp'].includes(ext) ? '#555555'
    : ext === 'rs' ? '#dea584'
    : ext === 'md' ? '#6ba44a'
    : ext === 'json' ? '#cbcb41'
    : 'var(--fg-dim)';
  return (
    <span className="w-[13px] shrink-0 text-center text-[10px] font-bold" style={{ color }}>
      {ext ? ext[0].toUpperCase() : '·'}
    </span>
  );
}

/** 文件树节点（递归渲染，懒加载子目录） */
export default function FileTree({ node, depth = 0, activePath, onToggle, onOpenFile }: Props) {
  return (
    <div>
      <button
        onClick={() => (node.is_dir ? void onToggle(node) : onOpenFile(node.path))}
        className={`transition-nova flex w-full items-center gap-1.5 rounded-md py-[3px] pr-2 text-left text-[12.5px] ${
          activePath === node.path
            ? 'bg-[var(--accent-soft)] text-[var(--fg)]'
            : 'text-[var(--fg)] hover:bg-[var(--hover)]'
        }`}
        style={{ paddingLeft: 8 + depth * 14 }}
        title={node.path}
      >
        {node.is_dir ? <Chevron open={node.expanded} /> : <span className="w-[10px] shrink-0" />}
        <FileIcon isDir={node.is_dir} name={node.name} />
        <span className="truncate">{node.name}</span>
        {node.is_dir && node.children && (
          <span className="ml-auto text-[10px] text-[var(--fg-dim)]">{node.children.length}</span>
        )}
      </button>
      {node.is_dir && node.expanded && node.children && (
        <div>
          {node.children.map((c) => (
            <FileTree
              key={c.path}
              node={c}
              depth={depth + 1}
              activePath={activePath}
              onToggle={onToggle}
              onOpenFile={onOpenFile}
            />
          ))}
        </div>
      )}
    </div>
  );
}
