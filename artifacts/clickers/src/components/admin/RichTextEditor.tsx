import { useEffect, useRef, useState } from 'react';
import {
  Bold, Italic, Underline, Heading1, Heading2, Heading3,
  AlignRight, AlignCenter, AlignLeft, AlignJustify,
  Quote, List, ListOrdered, Minus, Undo2, Redo2, RemoveFormatting,
  Search, Replace, Pilcrow, ArrowLeftRight, ImagePlus, Loader2
} from 'lucide-react';
import { countWordsPlain, plainTextToHtml } from '@/lib/ebookUtils';
import { uploadService } from '@/services/upload';
import { supabase } from '@/lib/supabase';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  direction?: 'rtl' | 'ltr' | 'auto';
  onDirectionChange?: (dir: 'rtl' | 'ltr' | 'auto') => void;
  placeholder?: string;
  minHeight?: string;
}

export function RichTextEditor({
  value,
  onChange,
  direction = 'auto',
  onDirectionChange,
  placeholder = 'الصق محتوى الكتاب بالكامل هنا أو ابدأ الكتابة...',
  minHeight = '540px',
}: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastSyncedRef = useRef<string>(value || '');
  const [showFindReplace, setShowFindReplace] = useState(false);
  const [findTerm, setFindTerm] = useState('');
  const [replaceTerm, setReplaceTerm] = useState('');
  const [insertingImage, setInsertingImage] = useState(false);

  // Sync external document load into contentEditable without resetting cursor during active typing
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if ((value || '') !== lastSyncedRef.current) {
      el.innerHTML = value || '';
      lastSyncedRef.current = value || '';
    }
  }, [value]);

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    const html = el.innerHTML;
    lastSyncedRef.current = html;
    onChange(html);
  };

  const exec = (cmd: string, val?: string) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false, val);
    emitChange();
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const htmlData = e.clipboardData.getData('text/html');
    const textData = e.clipboardData.getData('text/plain');

    if (htmlData) {
      e.preventDefault();
      const doc = new DOMParser().parseFromString(htmlData, 'text/html');
      doc.querySelectorAll('script, style, meta, link, iframe, object').forEach((n) => n.remove());
      doc.querySelectorAll('*').forEach((node) => {
        for (const attr of Array.from(node.attributes)) {
          if (attr.name.startsWith('on') || attr.name === 'class' || attr.name === 'id' || attr.name === 'style') {
            node.removeAttribute(attr.name);
          }
        }
      });
      const cleaned = doc.body.innerHTML.trim();
      document.execCommand('insertHTML', false, cleaned);
      emitChange();
      return;
    }

    if (textData && textData.includes('\n')) {
      e.preventDefault();
      const converted = plainTextToHtml(textData);
      document.execCommand('insertHTML', false, converted);
      emitChange();
    }
  };

  const handleImageFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setInsertingImage(true);
    try {
      let imageUrl = '';
      try {
        const res = await uploadService.uploadImage(file, 'stories');
        if (res?.imageUrl) imageUrl = res.imageUrl;
      } catch {
        const ext = file.name.split('.').pop() || 'png';
        const fileName = `ebook-${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
        const { error: supaErr } = await supabase.storage.from('assets').upload(fileName, file);
        if (!supaErr) {
          const { data } = supabase.storage.from('assets').getPublicUrl(fileName);
          if (data?.publicUrl) imageUrl = data.publicUrl;
        }
      }

      if (!imageUrl) {
        imageUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(file);
        });
      }

      if (imageUrl) {
        editorRef.current?.focus();
        document.execCommand(
          'insertHTML',
          false,
          `<p><img src="${imageUrl}" alt="صورة داخل الكتاب" /></p>`
        );
        emitChange();
      }
    } finally {
      setInsertingImage(false);
    }
  };

  const handleReplaceAll = () => {
    if (!findTerm || !editorRef.current) return;
    const html = editorRef.current.innerHTML;
    const escaped = findTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const updated = html.replace(new RegExp(escaped, 'g'), replaceTerm);
    editorRef.current.innerHTML = updated;
    emitChange();
  };

  const resolvedDir = direction === 'auto' ? 'auto' : direction;
  const words = countWordsPlain(value || '');
  const minutes = words > 0 ? Math.max(1, Math.ceil(words / 180)) : 0;

  const toolbarGroups = [
    [
      { icon: Heading1, title: 'عنوان رئيسي (H1)', action: () => exec('formatBlock', 'h1') },
      { icon: Heading2, title: 'عنوان فرعي (H2)', action: () => exec('formatBlock', 'h2') },
      { icon: Heading3, title: 'عنوان فقرة (H3)', action: () => exec('formatBlock', 'h3') },
      { icon: Pilcrow, title: 'فقرة عادية', action: () => exec('formatBlock', 'p') },
    ],
    [
      { icon: Bold, title: 'عريض (Bold)', action: () => exec('bold') },
      { icon: Italic, title: 'مائل (Italic)', action: () => exec('italic') },
      { icon: Underline, title: 'تسطير (Underline)', action: () => exec('underline') },
      { icon: Quote, title: 'اقتباس', action: () => exec('formatBlock', 'blockquote') },
    ],
    [
      { icon: AlignRight, title: 'محاذاة لليمين', action: () => exec('justifyRight') },
      { icon: AlignCenter, title: 'توسيط', action: () => exec('justifyCenter') },
      { icon: AlignLeft, title: 'محاذاة لليسار', action: () => exec('justifyLeft') },
      { icon: AlignJustify, title: 'ضبط النص', action: () => exec('justifyFull') },
    ],
    [
      { icon: List, title: 'قائمة نقطية', action: () => exec('insertUnorderedList') },
      { icon: ListOrdered, title: 'قائمة مرقمة', action: () => exec('insertOrderedList') },
      { icon: Minus, title: 'فاصل أفقي', action: () => exec('insertHorizontalRule') },
    ],
    [
      { icon: Undo2, title: 'تراجع', action: () => exec('undo') },
      { icon: Redo2, title: 'إعادة', action: () => exec('redo') },
      { icon: RemoveFormatting, title: 'إزالة التنسيق', action: () => exec('removeFormat') },
    ],
  ];

  return (
    <div className="rounded-2xl border border-slate-700/80 bg-slate-950 overflow-hidden shadow-inner">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleImageFileSelect}
      />

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 p-2.5 border-b border-slate-800 bg-slate-900/95 sticky top-0 z-10">
        {toolbarGroups.map((group, gi) => (
          <div key={gi} className="flex items-center gap-0.5 border-l border-slate-800 pl-1.5 ml-1">
            {group.map((btn) => {
              const Icon = btn.icon;
              return (
                <button
                  key={btn.title}
                  type="button"
                  title={btn.title}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    btn.action();
                  }}
                  className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
                >
                  <Icon size={15} />
                </button>
              );
            })}
          </div>
        ))}

        {/* Insert Image */}
        <button
          type="button"
          disabled={insertingImage}
          onMouseDown={(e) => {
            e.preventDefault();
            fileInputRef.current?.click();
          }}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-200 hover:text-white hover:bg-slate-700 text-xs font-bold disabled:opacity-50"
          title="إدراج صورة داخل المحتوى"
        >
          {insertingImage ? <Loader2 size={13} className="animate-spin" /> : <ImagePlus size={14} />}
          <span>إدراج صورة</span>
        </button>

        {/* Direction Switcher */}
        {onDirectionChange && (
          <button
            type="button"
            onClick={() => {
              const next = direction === 'rtl' ? 'ltr' : direction === 'ltr' ? 'auto' : 'rtl';
              onDirectionChange(next);
            }}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 text-amber-400 hover:bg-slate-700 text-xs font-bold"
            title="تبديل اتجاه النص (RTL / LTR / Auto)"
          >
            <ArrowLeftRight size={13} />
            <span className="uppercase">{direction}</span>
          </button>
        )}

        {/* Find & Replace Toggle */}
        <button
          type="button"
          onClick={() => setShowFindReplace((v) => !v)}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
            showFindReplace ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:text-white'
          }`}
        >
          <Search size={13} />
          <span>بحث واستبدال</span>
        </button>

        <div className="mr-auto flex items-center gap-3 text-[11px] font-bold text-slate-400 px-2">
          <span>{words.toLocaleString()} كلمة</span>
          <span>• ~{minutes} د قراءة</span>
        </div>
      </div>

      {/* Find & Replace Bar */}
      {showFindReplace && (
        <div className="flex flex-wrap items-center gap-2 p-2.5 bg-slate-900 border-b border-slate-800 text-xs">
          <input
            type="text"
            value={findTerm}
            onChange={(e) => setFindTerm(e.target.value)}
            placeholder="بحث عن..."
            className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-amber-500"
          />
          <input
            type="text"
            value={replaceTerm}
            onChange={(e) => setReplaceTerm(e.target.value)}
            placeholder="استبدال بـ..."
            className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-amber-500"
          />
          <button
            type="button"
            onClick={handleReplaceAll}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-black hover:bg-amber-400"
          >
            <Replace size={13} />
            <span>استبدال الكل</span>
          </button>
        </div>
      )}

      {/* ContentEditable Area */}
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        dir={resolvedDir}
        onInput={emitChange}
        onPaste={handlePaste}
        data-placeholder={placeholder}
        className="prose prose-invert max-w-none p-6 sm:p-10 text-slate-100 leading-loose focus:outline-none overflow-y-auto empty:before:content-[attr(data-placeholder)] empty:before:text-slate-600 [&>blockquote]:border-r-4 [&>blockquote]:border-amber-500 [&>blockquote]:pr-4 [&>blockquote]:italic [&>h1]:text-2xl [&>h1]:font-black [&>h2]:text-xl [&>h2]:font-bold [&>h3]:text-lg [&>h3]:font-bold [&_img]:rounded-xl [&_img]:max-h-96 [&_img]:mx-auto [&_img]:my-6"
        style={{ minHeight, maxHeight: '72vh' }}
      />
    </div>
  );
}
