"use client";

import { useEditorState, type Editor } from "@tiptap/react";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  BoldIcon,
  BulletListIcon,
  ItalicIcon,
  LinkIcon,
  OrderedListIcon,
  QuoteIcon,
  RedoIcon,
  StrikeIcon,
  UnderlineIcon,
  UndoIcon,
} from "./icons";
import { normalizeLink } from "./link";

type BlockType = "paragraph" | "h1" | "h2" | "h3" | "other";

const noopSubscribe = () => () => {};
/** Shortcut hints should say ⌘ on Apple devices and Ctrl elsewhere. Server render assumes Ctrl. */
function useIsApple() {
  return useSyncExternalStore(
    noopSubscribe,
    () => /Mac|iPhone|iPad|iPod/.test(navigator.userAgent),
    () => false,
  );
}

/** "Mod-Shift-8" → "⌘⇧8" or "Ctrl+Shift+8" for the tooltip, and the aria-keyshortcuts form. */
function shortcut(keys: string, apple: boolean) {
  const parts = keys.split("-");
  const label = apple
    ? parts.map((p) => ({ Mod: "⌘", Shift: "⇧", Alt: "⌥" })[p] ?? p.toUpperCase()).join("")
    : parts.map((p) => ({ Mod: "Ctrl" })[p] ?? (p.length === 1 ? p.toUpperCase() : p)).join("+");
  const aria = parts.map((p) => (p === "Mod" ? (apple ? "Meta" : "Control") : p.length === 1 ? p.toUpperCase() : p)).join("+");
  return { label, aria };
}

function ToolbarButton({
  label,
  keys,
  active,
  disabled,
  onClick,
  children,
  buttonRef,
  expanded,
}: {
  label: string;
  keys?: string;
  /** Omit for plain actions (undo/redo) so they aren't announced as toggles. */
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
  buttonRef?: React.Ref<HTMLButtonElement>;
  expanded?: boolean;
}) {
  const apple = useIsApple();
  const hint = keys ? shortcut(keys, apple) : undefined;
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={label}
      aria-pressed={active}
      aria-expanded={expanded}
      aria-keyshortcuts={hint?.aria}
      title={hint ? `${label} (${hint.label})` : label}
      disabled={disabled}
      // Keep the text selection in the editor while clicking the toolbar.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`inline-flex h-8 min-w-8 shrink-0 items-center justify-center rounded-md px-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:text-slate-300 ${
        active ? "bg-blue-50 text-blue-700" : "text-slate-700 hover:bg-slate-100"
      }`}
    >
      {children}
    </button>
  );
}

const Divider = () => <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-slate-200" />;

export function EditorToolbar({
  editor,
  linkOpen,
  onLinkOpenChange,
}: {
  editor: Editor;
  linkOpen: boolean;
  onLinkOpenChange: (open: boolean) => void;
}) {
  // Tiptap v3 doesn't re-render React on every transaction; subscribe to just what the
  // toolbar shows. The result is deep-compared, so typing alone doesn't re-render it.
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      let block: BlockType = "other";
      if (e.isActive("paragraph")) block = "paragraph";
      else if (e.isActive("heading", { level: 1 })) block = "h1";
      else if (e.isActive("heading", { level: 2 })) block = "h2";
      else if (e.isActive("heading", { level: 3 })) block = "h3";
      return {
        block,
        bold: e.isActive("bold"),
        italic: e.isActive("italic"),
        underline: e.isActive("underline"),
        strike: e.isActive("strike"),
        bulletList: e.isActive("bulletList"),
        orderedList: e.isActive("orderedList"),
        blockquote: e.isActive("blockquote"),
        link: e.isActive("link"),
        canUndo: e.can().undo(),
        canRedo: e.can().redo(),
      };
    },
  });
  const apple = useIsApple();
  const linkButtonRef = useRef<HTMLButtonElement>(null);
  const selectId = useId();

  const setBlock = (value: string) => {
    const chain = editor.chain().focus();
    if (value === "paragraph") chain.setParagraph().run();
    else chain.setHeading({ level: Number(value.slice(1)) as 1 | 2 | 3 }).run();
  };

  return (
    <div className="relative">
      <div
        role="toolbar"
        aria-label="Formatting"
        className="flex items-center gap-0.5 overflow-x-auto px-2 py-1.5 [scrollbar-width:none]"
      >
        <ToolbarButton label="Undo" keys="Mod-Z" disabled={!state.canUndo} onClick={() => editor.chain().focus().undo().run()}>
          <UndoIcon />
        </ToolbarButton>
        <ToolbarButton
          label="Redo"
          keys="Mod-Shift-Z"
          disabled={!state.canRedo}
          onClick={() => editor.chain().focus().redo().run()}
        >
          <RedoIcon />
        </ToolbarButton>
        <Divider />

        <label htmlFor={selectId} className="sr-only">
          Text style
        </label>
        <select
          id={selectId}
          value={state.block}
          onChange={(e) => setBlock(e.target.value)}
          title={`Text style (Normal ${shortcut("Mod-Alt-0", apple).label}, Heading 1 ${shortcut("Mod-Alt-1", apple).label})`}
          className="h-8 shrink-0 rounded-md border border-transparent bg-transparent px-2 text-sm text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600"
        >
          <option value="paragraph">Normal text</option>
          <option value="h1">Heading 1</option>
          <option value="h2">Heading 2</option>
          <option value="h3">Heading 3</option>
          {/* Shown (not selectable) when the cursor is in e.g. a code block. */}
          <option value="other" disabled hidden>
            —
          </option>
        </select>
        <Divider />

        <ToolbarButton label="Bold" keys="Mod-B" active={state.bold} onClick={() => editor.chain().focus().toggleBold().run()}>
          <BoldIcon />
        </ToolbarButton>
        <ToolbarButton label="Italic" keys="Mod-I" active={state.italic} onClick={() => editor.chain().focus().toggleItalic().run()}>
          <ItalicIcon />
        </ToolbarButton>
        <ToolbarButton
          label="Underline"
          keys="Mod-U"
          active={state.underline}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <UnderlineIcon />
        </ToolbarButton>
        <ToolbarButton
          label="Strikethrough"
          keys="Mod-Shift-S"
          active={state.strike}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <StrikeIcon />
        </ToolbarButton>
        <Divider />

        <ToolbarButton
          label="Bulleted list"
          keys="Mod-Shift-8"
          active={state.bulletList}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <BulletListIcon />
        </ToolbarButton>
        <ToolbarButton
          label="Numbered list"
          keys="Mod-Shift-7"
          active={state.orderedList}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <OrderedListIcon />
        </ToolbarButton>
        <ToolbarButton
          label="Quote"
          keys="Mod-Shift-B"
          active={state.blockquote}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
        >
          <QuoteIcon />
        </ToolbarButton>
        <ToolbarButton
          label="Link"
          keys="Mod-K"
          active={state.link}
          expanded={linkOpen}
          buttonRef={linkButtonRef}
          onClick={() => onLinkOpenChange(!linkOpen)}
        >
          <LinkIcon />
        </ToolbarButton>
      </div>

      {linkOpen && (
        <LinkPopover
          editor={editor}
          anchorRef={linkButtonRef}
          onClose={(refocusEditor) => {
            onLinkOpenChange(false);
            if (refocusEditor) editor.commands.focus();
          }}
        />
      )}
    </div>
  );
}

function LinkPopover({
  editor,
  anchorRef,
  onClose,
}: {
  editor: Editor;
  anchorRef: React.RefObject<HTMLButtonElement | null>;
  onClose: (refocusEditor: boolean) => void;
}) {
  const existing = (editor.getAttributes("link").href as string | undefined) ?? "";
  const [value, setValue] = useState(existing);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const inputId = useId();
  const errorId = useId();

  // Close when clicking anywhere else (but not on the toggle button, which handles itself).
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [anchorRef, onClose]);

  // The toolbar scrolls horizontally on small screens, so the popover sits outside the
  // scrolling row (or it would be clipped) and is placed under the button by measuring it.
  const place = (node: HTMLDivElement | null) => {
    ref.current = node;
    const anchor = anchorRef.current;
    if (!node || !anchor) return;
    const left = anchor.offsetLeft - (anchor.parentElement?.scrollLeft ?? 0) - 8;
    const maxLeft = (node.offsetParent as HTMLElement | null)?.clientWidth ?? Infinity;
    node.style.left = `${Math.max(8, Math.min(left, maxLeft - node.offsetWidth - 8))}px`;
  };

  const apply = () => {
    const result = normalizeLink(value);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const { empty } = editor.state.selection;
    if (empty && !editor.isActive("link")) {
      // Nothing selected: insert the address itself as linked text.
      editor
        .chain()
        .focus()
        .insertContent({ type: "text", text: value.trim(), marks: [{ type: "link", attrs: { href: result.href } }] })
        .run();
    } else {
      editor.chain().focus().extendMarkRange("link").setLink({ href: result.href }).run();
    }
    onClose(false);
  };

  const remove = () => {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    onClose(false);
  };

  return (
    <div
      ref={place}
      role="dialog"
      aria-label={existing ? "Edit link" : "Add link"}
      style={{ left: 8 }}
      className="absolute top-full z-30 mt-1 w-[min(22rem,calc(100vw-1rem))] rounded-lg border border-slate-200 bg-white p-3 shadow-lg"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onClose(true);
        }
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
        noValidate
      >
        <label htmlFor={inputId} className="mb-1 block text-xs font-medium text-slate-600">
          Link address
        </label>
        <input
          id={inputId}
          autoFocus
          type="text"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://example.com"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 aria-invalid:border-red-500"
        />
        {error && (
          <p id={errorId} role="alert" className="mt-1 text-xs text-red-700">
            {error}
          </p>
        )}
        <div className="mt-2.5 flex items-center justify-end gap-2">
          {existing && (
            <button
              type="button"
              onClick={remove}
              className="mr-auto rounded-md px-2.5 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50"
            >
              Remove link
            </button>
          )}
          <button
            type="button"
            onClick={() => onClose(true)}
            className="rounded-md px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Cancel
          </button>
          <button type="submit" className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700">
            Apply
          </button>
        </div>
      </form>
    </div>
  );
}
