"use client";

import { useEditorState, type Editor } from "@tiptap/react";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Button, inputClass } from "@/components/ui";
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
      className={`inline-flex h-9 min-w-9 shrink-0 items-center justify-center rounded-lg px-2 transition-colors duration-200 ease-(--ease-smooth) disabled:cursor-not-allowed disabled:text-line-strong disabled:hover:bg-transparent ${
        active ? "bg-tint text-ink" : "text-muted hover:bg-tint hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

const Divider = () => <span aria-hidden="true" className="mx-1.5 h-5 w-px shrink-0 bg-line" />;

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
        className="flex items-center gap-0.5 overflow-x-auto rounded-2xl border border-line bg-surface/95 p-1.5 shadow-[0_12px_32px_-20px_rgba(42,34,43,0.35)] backdrop-blur [scrollbar-width:none]"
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
          className="h-9 shrink-0 cursor-pointer rounded-lg bg-transparent px-2 text-sm text-ink transition-colors duration-200 ease-(--ease-smooth) hover:bg-tint"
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
      className="rise-in absolute top-full z-30 mt-2 w-[min(22rem,calc(100vw-1rem))] rounded-2xl border border-line bg-surface p-4 shadow-[0_24px_64px_-24px_rgba(42,34,43,0.35)]"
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
        <label htmlFor={inputId} className="mb-1.5 block text-sm text-muted">
          Link address
        </label>
        <input
          id={inputId}
          autoFocus
          type="text"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={`${inputClass} aria-invalid:border-danger`}
        />
        {error && (
          <p id={errorId} role="alert" className="mt-1.5 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="mt-3 flex items-center justify-end gap-1">
          {existing && (
            <Button size="sm" variant="danger" onClick={remove} className="mr-auto">
              Remove link
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => onClose(true)}>
            Cancel
          </Button>
          <Button size="sm" type="submit" variant="primary">
            Apply
          </Button>
        </div>
      </form>
    </div>
  );
}
