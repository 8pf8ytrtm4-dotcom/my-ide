/**
 * 工作区状态：目录树 + 打开的文档 + 编辑器分组（Tab/分屏）
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { fs, type DirEntry } from './fs';

export interface TreeNode extends DirEntry {
  expanded: boolean;
  loaded: boolean;
  children?: TreeNode[];
}

export interface FileDoc {
  path: string;
  name: string;
  content: string;
  dirty: boolean;
}

export interface EditorGroup {
  id: number;
  paths: string[];
  active: string | null;
}

const dirName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;

function replaceNode(cur: TreeNode, next: TreeNode): TreeNode {
  if (cur.path === next.path) return next;
  if (!cur.children) return cur;
  let changed = false;
  const children = cur.children.map((c) => {
    if (c.path === next.path) {
      changed = true;
      return next;
    }
    if (c.children) {
      const inner = replaceNode(c, next);
      if (inner !== c) changed = true;
      return inner;
    }
    return c;
  });
  return changed ? { ...cur, children } : cur;
}

export function useWorkspace() {
  const [root, setRoot] = useState<string | null>(null);
  const [tree, setTree] = useState<TreeNode | null>(null);
  const [docs, setDocs] = useState<Record<string, FileDoc>>({});
  const [activePath, setActivePath] = useState<string | null>(null);
  const [groups, setGroups] = useState<EditorGroup[]>([{ id: 1, paths: [], active: null }]);
  const nextGroupId = useRef(2);
  const activeGroupId = useRef(1);

  const loadChildren = useCallback(async (node: TreeNode): Promise<TreeNode> => {
    const entries = await fs.readDir(node.path);
    return {
      ...node,
      expanded: true,
      loaded: true,
      children: entries.map((e) => ({ ...e, expanded: false, loaded: false })),
    };
  }, []);

  /** 直接打开指定目录（NOVA_WORKSPACE 自动工作区 / E2E） */
  const openPath = useCallback(
    async (dir: string) => {
      setRoot(dir);
      const node: TreeNode = {
        name: dirName(dir), path: dir, is_dir: true, size: 0, expanded: false, loaded: false,
      };
      setTree(await loadChildren(node));
      return dir;
    },
    [loadChildren],
  );

  const openFolder = useCallback(async () => {
    const dir = await fs.pickFolder();
    if (!dir) return null;
    return openPath(dir);
  }, [openPath]);

  const toggleDir = useCallback(
    async (node: TreeNode) => {
      const next = node.loaded ? { ...node, expanded: !node.expanded } : await loadChildren(node);
      setTree((cur) => (cur ? replaceNode(cur, next) : cur));
    },
    [loadChildren],
  );

  const openFile = useCallback(
    async (path: string) => {
      const name = dirName(path);
      if (!docs[path]) {
        try {
          const content = await fs.readFile(path);
          setDocs((d) => ({ ...d, [path]: { path, name, content, dirty: false } }));
        } catch (e) {
          console.warn('[nova] read failed', e);
          return;
        }
      }
      setGroups((gs) =>
        gs.map((g) =>
          g.id === activeGroupId.current
            ? { ...g, paths: g.paths.includes(path) ? g.paths : [...g.paths, path], active: path }
            : g,
        ),
      );
      setActivePath(path);
    },
    [docs],
  );

  const updateDoc = useCallback((path: string, content: string) => {
    setDocs((d) => {
      const doc = d[path];
      if (!doc || doc.content === content) return d;
      return { ...d, [path]: { ...doc, content, dirty: true } };
    });
  }, []);

  const saveFile = useCallback(
    async (path?: string | null) => {
      const target = path ?? activePath;
      const doc = target ? docs[target] : undefined;
      if (!target || !doc) return;
      await fs.writeFile(target, doc.content);
      setDocs((d) => ({ ...d, [target]: { ...d[target], dirty: false } }));
    },
    [activePath, docs],
  );

  const closeFile = useCallback((path: string) => {
    setGroups((gs) =>
      gs.map((g) => {
        if (!g.paths.includes(path)) return g;
        const paths = g.paths.filter((p) => p !== path);
        const active = g.active === path ? (paths[paths.length - 1] ?? null) : g.active;
        return { ...g, paths, active };
      }),
    );
  }, []);

  /** 强制从磁盘重读（编码转换/外部修改后刷新） */
  const reloadFile = useCallback(async (path: string) => {
    try {
      const content = await fs.readFile(path);
      setDocs((d) => (d[path] ? { ...d, [path]: { ...d[path], content, dirty: false } } : d));
    } catch (e) {
      console.warn('[nova] reload failed', e);
    }
  }, []);

  // 关闭后同步活动文件（跨分组判断）
  useEffect(() => {
    if (activePath && !groups.some((g) => g.paths.includes(activePath))) {
      const g = groups.find((x) => x.id === activeGroupId.current) ?? groups[0];
      setActivePath(g?.active ?? null);
    }
  }, [groups, activePath]);

  const setActive = useCallback((groupId: number, path: string) => {
    activeGroupId.current = groupId;
    setActivePath(path);
    setGroups((gs) => gs.map((g) => (g.id === groupId ? { ...g, active: path } : g)));
  }, []);

  const focusGroup = useCallback((groupId: number) => {
    activeGroupId.current = groupId;
  }, []);

  const split = useCallback(() => {
    if (groups.length >= 3) return;
    const id = nextGroupId.current++;
    activeGroupId.current = id;
    const cur = groups.find((g) => g.id !== id) ? groups[groups.length - 1] : groups[0];
    const path = cur.active;
    setGroups((gs) => [...gs, { id, paths: path ? [path] : [], active: path }]);
    if (path) setActivePath(path);
  }, [groups]);

  const closeGroup = useCallback(
    (id: number) => {
      if (groups.length <= 1) return;
      setGroups((gs) => gs.filter((g) => g.id !== id));
      if (activeGroupId.current === id) {
        activeGroupId.current = groups.find((g) => g.id !== id)?.id ?? 1;
        setActivePath(groups.find((g) => g.id === activeGroupId.current)?.active ?? null);
      }
    },
    [groups],
  );

  return {
    root, tree, docs, activePath, groups,
    openFolder, openPath, toggleDir, openFile, updateDoc, saveFile, closeFile, reloadFile,
    setActive, split, closeGroup, focusGroup,
  };
}
