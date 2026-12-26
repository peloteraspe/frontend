'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpTrayIcon, PhotoIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { sanitizeRichTextHtml } from '@shared/lib/richText';
import { CONTENT_IMAGE_ACCEPT, validateContentImage } from '@shared/lib/contentImage';

type Props = {
  id: string;
  textName: string;
  htmlName: string;
  defaultValue: string;
  defaultHtml?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  resetKey?: string | number;
  onChange?: (content: SerializedContent) => void;
  compact?: boolean;
  helperText?: string;
  collapsedToolbar?: boolean;
  placeholder?: string;
  showCharacterCount?: boolean;
  required?: boolean;
};

type SerializedContent = {
  html: string;
  text: string;
};

const URL_PATTERN = /((?:https?:\/\/|mailto:)[^\s<]+|www\.[^\s<]+)/gi;
const BLOCK_TAGS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'DIV',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'P',
  'PRE',
  'SECTION',
]);

function normalizeText(value: string) {
  return String(value || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u2028|\u2029/g, '\n')
    .replace(/\u200b/g, '');
}

function escapeHtml(value: unknown) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttribute(value: unknown) {
  return escapeHtml(value).replace(/`/g, '&#96;');
}

function preserveSpaces(value: string) {
  return escapeHtml(value).replace(/ {2,}/g, (spaces) => '\u00a0'.repeat(Math.max(spaces.length - 1, 1)) + ' ');
}

function normalizeHref(value: string) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return '';

  const candidate = /^www\./i.test(trimmed) ? `https://${trimmed}` : trimmed;

  try {
    const parsed = new URL(candidate);
    if (!['http:', 'https:', 'mailto:'].includes(parsed.protocol)) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function normalizeImageSrc(value: string) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return '';

  try {
    const parsed = new URL(trimmed);
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function normalizeAltText(value: string) {
  return normalizeText(value).replace(/\s+/g, ' ').trim();
}

function splitTrailingPunctuation(value: string) {
  let url = value;
  let trailing = '';

  while (/[),.;:!?]$/.test(url)) {
    trailing = url.slice(-1) + trailing;
    url = url.slice(0, -1);
  }

  return { url, trailing };
}

function serializeTextNodeValue(value: string, allowAutoLink = true): SerializedContent {
  const text = normalizeText(value);
  if (!text) return { html: '', text: '' };

  if (!allowAutoLink) {
    return {
      html: preserveSpaces(text),
      text,
    };
  }

  let html = '';
  let lastIndex = 0;

  const matcher = new RegExp(URL_PATTERN);
  let match: RegExpExecArray | null;

  while ((match = matcher.exec(text))) {
    const start = match.index ?? 0;
    const rawMatch = match[0] || '';
    html += preserveSpaces(text.slice(lastIndex, start));

    const { url, trailing } = splitTrailingPunctuation(rawMatch);
    const href = normalizeHref(url);

    if (href) {
      html += `<a href="${escapeAttribute(href)}">${escapeHtml(url)}</a>`;
    } else {
      html += preserveSpaces(rawMatch);
    }

    html += preserveSpaces(trailing);
    lastIndex = start + rawMatch.length;
  }

  html += preserveSpaces(text.slice(lastIndex));

  return {
    html,
    text,
  };
}

function sanitizeLengthStyle(value: string) {
  const normalized = String(value || '').trim().toLowerCase();
  if (!normalized) return '';
  if (!/^\d+(\.\d+)?(px|pt|em|rem|%)$/.test(normalized)) return '';
  return normalized;
}

function sanitizeTextAlign(value: string) {
  const normalized = String(value || '').trim().toLowerCase();
  if (!['left', 'center', 'right', 'justify'].includes(normalized)) return '';
  return normalized;
}

function getBlockStyle(element: HTMLElement) {
  const styles: string[] = [];

  const marginLeft = sanitizeLengthStyle(element.style.marginLeft);
  const paddingLeft = sanitizeLengthStyle(element.style.paddingLeft);
  const textIndent = sanitizeLengthStyle(element.style.textIndent);
  const textAlign = sanitizeTextAlign(element.style.textAlign);

  if (marginLeft) styles.push(`margin-left:${marginLeft}`);
  if (paddingLeft) styles.push(`padding-left:${paddingLeft}`);
  if (textIndent) styles.push(`text-indent:${textIndent}`);
  if (textAlign) styles.push(`text-align:${textAlign}`);

  if (element.tagName.toUpperCase() === 'BLOCKQUOTE' && !marginLeft) {
    styles.push('margin-left:24px');
    styles.push('padding-left:16px');
  }

  return styles.join(';');
}

function getInlineFormatting(element: HTMLElement) {
  const tagName = element.tagName.toUpperCase();
  const fontWeight = String(element.style.fontWeight || '').trim().toLowerCase();
  const textDecoration = String(element.style.textDecoration || element.style.textDecorationLine || '')
    .trim()
    .toLowerCase();

  return {
    strong:
      tagName === 'B' ||
      tagName === 'STRONG' ||
      /^h[1-6]$/i.test(tagName) ||
      fontWeight === 'bold' ||
      Number(fontWeight) >= 600,
    em: tagName === 'I' || tagName === 'EM' || element.style.fontStyle === 'italic',
    underline: tagName === 'U' || textDecoration.includes('underline'),
  };
}

function applyInlineFormatting(html: string, formatting: ReturnType<typeof getInlineFormatting>) {
  let result = html;
  if (!result) return result;
  if (formatting.strong) result = `<strong>${result}</strong>`;
  if (formatting.em) result = `<em>${result}</em>`;
  if (formatting.underline) result = `<u>${result}</u>`;
  return result;
}

function hasVisibleContent(content: SerializedContent) {
  return (
    Boolean(content.text.replace(/\s+/g, '').trim()) ||
    /<br\s*\/?>/i.test(content.html) ||
    /<img\b/i.test(content.html)
  );
}

function hasUserEnteredContent(content: SerializedContent) {
  return Boolean(content.text.replace(/\s+/g, '').trim()) || /<img\b/i.test(content.html);
}

function serializeInlineNodes(nodes: ChildNode[], options?: { insideLink?: boolean }): SerializedContent {
  let html = '';
  let text = '';

  nodes.forEach((node) => {
    const serialized = serializeInlineNode(node, options);
    html += serialized.html;
    text += serialized.text;
  });

  return { html, text };
}

function serializeInlineNode(node: ChildNode, options?: { insideLink?: boolean }): SerializedContent {
  if (node.nodeType === Node.TEXT_NODE) {
    return serializeTextNodeValue(node.textContent || '', !(options?.insideLink ?? false));
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return { html: '', text: '' };
  }

  const element = node as HTMLElement;
  const tagName = element.tagName.toUpperCase();

  if (tagName === 'BR') {
    return { html: '<br />', text: '\n' };
  }

  if (tagName === 'UL' || tagName === 'OL') {
    return serializeListElement(element);
  }

  const children = serializeInlineNodes(Array.from(element.childNodes), {
    insideLink: options?.insideLink ?? false,
  });

  if (tagName === 'A') {
    const href = normalizeHref(element.getAttribute('href') || '');
    const labelHtml = children.html || escapeHtml(element.textContent || href);
    return {
      html: href ? `<a href="${escapeAttribute(href)}">${labelHtml}</a>` : labelHtml,
      text: children.text || element.textContent || href,
    };
  }

  if (tagName === 'IMG') {
    const src = normalizeImageSrc(element.getAttribute('src') || '');
    if (!src) return { html: '', text: '' };

    const alt = normalizeAltText(element.getAttribute('alt') || '');
    return {
      html: `<img src="${escapeAttribute(src)}" alt="${escapeAttribute(alt)}" />`,
      text: alt ? `[Imagen: ${alt}]` : '',
    };
  }

  return {
    html: applyInlineFormatting(children.html, getInlineFormatting(element)),
    text: children.text,
  };
}

function serializeListItem(element: HTMLElement) {
  let html = '';
  let text = '';

  Array.from(element.childNodes).forEach((childNode) => {
    if (childNode.nodeType === Node.ELEMENT_NODE) {
      const childElement = childNode as HTMLElement;
      const tagName = childElement.tagName.toUpperCase();
      if (tagName === 'UL' || tagName === 'OL') {
        const nested = serializeListElement(childElement);
        html += nested.html;
        text += nested.text ? `${text ? '\n' : ''}${nested.text}` : '';
        return;
      }
    }

    const serialized = serializeInlineNode(childNode);
    html += serialized.html;
    text += serialized.text;
  });

  const style = getBlockStyle(element);
  return {
    html: `<li${style ? ` style="${escapeAttribute(style)}"` : ''}>${html || '<br />'}</li>`,
    text: normalizeText(text).trim(),
  };
}

function serializeListElement(element: HTMLElement): SerializedContent {
  const tagName = element.tagName.toUpperCase() === 'OL' ? 'ol' : 'ul';
  const items = Array.from(element.children)
    .map((child) => {
      if ((child as HTMLElement).tagName?.toUpperCase() === 'LI') {
        return serializeListItem(child as HTMLElement);
      }

      return serializeListItem(child as HTMLElement);
    })
    .filter((item) => item.html);

  if (!items.length) return { html: '', text: '' };

  const style = getBlockStyle(element);
  return {
    html: `<${tagName}${style ? ` style="${escapeAttribute(style)}"` : ''}>${items
      .map((item) => item.html)
      .join('')}</${tagName}>`,
    text: items
      .map((item, index) => `${tagName === 'ol' ? `${index + 1}.` : '•'} ${item.text}`.trim())
      .join('\n'),
  };
}

function serializeParagraph(nodes: ChildNode[], styleSource?: HTMLElement) {
  const content = serializeInlineNodes(nodes);
  if (!hasVisibleContent(content)) return null;

  const baseStyle = styleSource ? getBlockStyle(styleSource) : '';
  const html = applyInlineFormatting(content.html, styleSource ? getInlineFormatting(styleSource) : {
    strong: false,
    em: false,
    underline: false,
  });
  const text = normalizeText(content.text).replace(/\n{3,}/g, '\n\n').trim();

  return {
    html: `<p${baseStyle ? ` style="${escapeAttribute(baseStyle)}"` : ''}>${html || '<br />'}</p>`,
    text,
  };
}

function isRootInlineNode(node: ChildNode) {
  if (node.nodeType === Node.TEXT_NODE) {
    return Boolean(normalizeText(node.textContent || '').trim());
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return false;
  }

  const tagName = (node as HTMLElement).tagName.toUpperCase();
  return tagName === 'BR' || (!BLOCK_TAGS.has(tagName) && tagName !== 'UL' && tagName !== 'OL');
}

function serializeBlockElement(element: HTMLElement) {
  const tagName = element.tagName.toUpperCase();

  if (tagName === 'UL' || tagName === 'OL') {
    const list = serializeListElement(element);
    return list.html ? [list] : [];
  }

  if (tagName === 'LI') {
    const item = serializeListItem(element);
    if (!item.html) return [];

    return [
      {
        html: `<ul>${item.html}</ul>`,
        text: item.text ? `• ${item.text}` : '',
      },
    ];
  }

  const paragraph = serializeParagraph(Array.from(element.childNodes), element);
  return paragraph ? [paragraph] : [];
}

function serializeEditorContent(root: HTMLElement) {
  const blocks: Array<{ html: string; text: string }> = [];
  let inlineBuffer: ChildNode[] = [];

  const flushInlineBuffer = () => {
    if (!inlineBuffer.length) return;
    const paragraph = serializeParagraph(inlineBuffer);
    if (paragraph) blocks.push(paragraph);
    inlineBuffer = [];
  };

  Array.from(root.childNodes).forEach((node) => {
    if (isRootInlineNode(node)) {
      inlineBuffer.push(node);
      return;
    }

    flushInlineBuffer();

    if (node.nodeType === Node.ELEMENT_NODE) {
      blocks.push(...serializeBlockElement(node as HTMLElement));
    }
  });

  flushInlineBuffer();

  return {
    html: blocks.map((block) => block.html).join(''),
    text: blocks
      .map((block) => block.text)
      .filter(Boolean)
      .join('\n\n')
      .trim(),
  };
}

function renderInitialHtml(value: string) {
  const normalized = normalizeText(value).trim();
  if (!normalized) return '<p><br /></p>';

  return normalized
    .split(/\n\s*\n+/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const lines = block
        .split('\n')
        .map((line) => line.replace(/\s+$/g, ''))
        .filter((line) => line.trim().length > 0);

      const isList = lines.length > 0 && lines.every((line) => /^(⚽|•|-)\s+/.test(line));
      if (isList) {
        return `<ul>${lines
          .map((line) => line.replace(/^(⚽|•|-)\s+/, '').trim())
          .map((line) => `<li>${serializeTextNodeValue(line).html}</li>`)
          .join('')}</ul>`;
      }

      const html = lines.map((line) => serializeTextNodeValue(line).html).join('<br />');
      return `<p>${html || '<br />'}</p>`;
    })
    .join('');
}

function resolveInitialEditorHtml(defaultValue: string, defaultHtml?: string) {
  const sanitizedHtml = sanitizeRichTextHtml(defaultHtml);
  if (sanitizedHtml) return sanitizedHtml;
  return renderInitialHtml(defaultValue);
}

function ToolbarButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={onClick}
      className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
    >
      {label}
    </button>
  );
}

export default function UsersRichTextEditor({
  id,
  textName,
  htmlName,
  defaultValue,
  defaultHtml,
  ariaLabel,
  ariaLabelledBy,
  resetKey,
  onChange,
  compact = false,
  helperText,
  collapsedToolbar = false,
  placeholder,
  showCharacterCount = false,
  required = false,
}: Props) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const initialContentRef = useRef({
    defaultValue,
    defaultHtml,
  });
  const savedSelectionRef = useRef<Range | null>(null);
  const linkUrlInputRef = useRef<HTMLInputElement | null>(null);
  const imageUrlInputRef = useRef<HTMLInputElement | null>(null);
  const imageFileInputRef = useRef<HTMLInputElement | null>(null);
  const imageDeviceButtonRef = useRef<HTMLButtonElement | null>(null);
  const imageUploadRef = useRef<AbortController | null>(null);
  const [imageSource, setImageSource] = useState<'device' | 'url'>('device');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [localImageUrl, setLocalImageUrl] = useState('');
  const [imageUploadError, setImageUploadError] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const imageDialogRef = useRef<HTMLDivElement | null>(null);
  const imageTriggerRef = useRef<HTMLElement | null>(null);
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkSelectedText, setLinkSelectedText] = useState('');
  const [hasTouchedLinkUrl, setHasTouchedLinkUrl] = useState(false);
  const [hasAttemptedLinkInsert, setHasAttemptedLinkInsert] = useState(false);
  const [isImageModalOpen, setIsImageModalOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const [imagePreview, setImagePreview] = useState<{ url: string; status: 'loaded' | 'error' } | null>(null);
  const [hasTouchedImageUrl, setHasTouchedImageUrl] = useState(false);
  const [hasAttemptedImageInsert, setHasAttemptedImageInsert] = useState(false);
  const [isEditorEmpty, setIsEditorEmpty] = useState(() => !normalizeText(defaultValue).trim());
  const [characterCount, setCharacterCount] = useState(() => normalizeText(defaultValue).length);
  const [serializedContent, setSerializedContent] = useState<SerializedContent>(() => ({
    text: normalizeText(defaultValue).trim(),
    html: resolveInitialEditorHtml(defaultValue, defaultHtml),
  }));

  const normalizedLinkUrl = normalizeHref(linkUrl);
  const normalizedImageUrl = normalizeImageSrc(imageUrl);
  const normalizedImageAlt = normalizeAltText(imageAlt);
  const previewImageUrl = imageSource === 'device' ? localImageUrl : normalizedImageUrl;
  const imagePreviewStatus = imagePreview?.url === previewImageUrl ? imagePreview.status : 'loading';
  const canInsertImage = Boolean(previewImageUrl) && imagePreviewStatus === 'loaded' && !isUploadingImage;
  const showLinkUrlError =
    !normalizedLinkUrl && (hasTouchedLinkUrl || hasAttemptedLinkInsert);
  const showImageUrlError = !normalizedImageUrl && (hasTouchedImageUrl || hasAttemptedImageInsert);
  const linkUrlFieldId = `${id}-link-url`;
  const linkDialogTitleId = `${id}-link-modal-title`;
  const linkDialogDescriptionId = `${id}-link-modal-description`;
  const imageUrlFieldId = `${id}-image-url`;
  const imageAltFieldId = `${id}-image-alt`;
  const imageDialogTitleId = `${id}-image-modal-title`;

  initialContentRef.current = {
    defaultValue,
    defaultHtml,
  };

  const syncHiddenFields = () => {
    if (!editorRef.current) return;

    const serialized = serializeEditorContent(editorRef.current);
    setSerializedContent(serialized);
    setIsEditorEmpty(!hasUserEnteredContent(serialized));
    setCharacterCount(serialized.text.length);
    onChange?.(serialized);
  };

  const storeCurrentSelection = () => {
    if (!editorRef.current) return;

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    if (!editorRef.current.contains(range.commonAncestorContainer)) return;

    savedSelectionRef.current = range.cloneRange();
  };

  const restoreEditorSelection = (rangeToRestore = savedSelectionRef.current) => {
    if (!editorRef.current) return;

    const selection = window.getSelection();
    if (!selection) return;

    selection.removeAllRanges();

    if (rangeToRestore) {
      selection.addRange(rangeToRestore);
      return;
    }

    const range = document.createRange();
    range.selectNodeContents(editorRef.current);
    range.collapse(false);
    selection.addRange(range);
  };

  const resetLinkModalState = () => {
    setLinkUrl('');
    setLinkSelectedText('');
    setHasTouchedLinkUrl(false);
    setHasAttemptedLinkInsert(false);
  };

  const closeLinkModal = () => {
    const selectionToRestore = savedSelectionRef.current?.cloneRange() ?? null;
    setIsLinkModalOpen(false);
    resetLinkModalState();
    requestAnimationFrame(() => {
      editorRef.current?.focus({ preventScroll: true });
      restoreEditorSelection(selectionToRestore);
    });
  };

  const resetImageModalState = () => {
    setImageSource('device');
    setImageFile(null);
    setLocalImageUrl('');
    setImageUploadError('');
    setImageUrl('');
    setImageAlt('');
    setImagePreview(null);
    setHasTouchedImageUrl(false);
    setHasAttemptedImageInsert(false);
  };

  const closeImageModal = () => {
    if (imageUploadRef.current) return;
    setIsImageModalOpen(false);
    resetImageModalState();
    requestAnimationFrame(() => {
      (imageTriggerRef.current ?? editorRef.current)?.focus({ preventScroll: true });
    });
  };

  const runCommand = (command: string) => {
    const selectionToRestore = savedSelectionRef.current?.cloneRange() ?? null;
    editorRef.current?.focus({ preventScroll: true });
    restoreEditorSelection(selectionToRestore);
    document.execCommand(command, false);
    syncHiddenFields();
    storeCurrentSelection();
  };

  const openLinkModal = () => {
    storeCurrentSelection();
    setLinkSelectedText(savedSelectionRef.current?.toString().trim() || '');
    setLinkUrl('');
    setHasTouchedLinkUrl(false);
    setHasAttemptedLinkInsert(false);
    setIsLinkModalOpen(true);
  };

  const openImageModal = () => {
    imageTriggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    storeCurrentSelection();
    resetImageModalState();
    setIsImageModalOpen(true);
  };

  const insertLink = () => {
    if (!normalizedLinkUrl) {
      setHasAttemptedLinkInsert(true);
      linkUrlInputRef.current?.focus();
      return;
    }

    const selectionToRestore = savedSelectionRef.current?.cloneRange() ?? null;
    const selectedText = linkSelectedText || selectionToRestore?.toString().trim() || '';
    editorRef.current?.focus({ preventScroll: true });
    restoreEditorSelection(selectionToRestore);

    if (selectedText && selectionToRestore && !selectionToRestore.collapsed) {
      document.execCommand('createLink', false, normalizedLinkUrl);
    } else {
      document.execCommand(
        'insertHTML',
        false,
        `<a href="${escapeAttribute(normalizedLinkUrl)}">${escapeHtml(linkUrl.trim())}</a>`
      );
    }

    syncHiddenFields();
    storeCurrentSelection();
    setIsLinkModalOpen(false);
    resetLinkModalState();
  };

  const selectImageFile = (file?: File) => {
    if (!file) return;
    setImagePreview(null);
    setLocalImageUrl('');
    const error = validateContentImage(file);
    setImageUploadError(error || '');
    setImageFile(error ? null : file);
  };

  const insertImage = async () => {
    if (imageUploadRef.current) return;
    if (imageSource === 'url' && !normalizedImageUrl) {
      setHasAttemptedImageInsert(true);
      imageUrlInputRef.current?.focus();
      return;
    }
    if (!canInsertImage) return;

    const selectionToRestore = savedSelectionRef.current?.cloneRange() ?? null;
    let url = normalizedImageUrl;
    if (imageSource === 'device') {
      if (!imageFile) return;
      const controller = new AbortController();
      imageUploadRef.current = controller;
      setIsUploadingImage(true);
      setImageUploadError('');
      const timeout = window.setTimeout(() => controller.abort(), 30000);
      try {
        const body = new FormData();
        body.append('image', imageFile);
        const response = await fetch('/api/content-images', { method: 'POST', body, signal: controller.signal });
        const result = await response.json().catch(() => null);
        if (!response.ok) throw new Error(result?.error || 'No pudimos subir la imagen. Inténtalo nuevamente.');
        url = normalizeImageSrc(result?.url || '');
        if (!url) throw new Error('No pudimos obtener la imagen. Inténtalo nuevamente.');
        if (controller.signal.aborted) return;
      } catch (error) {
        setImageUploadError(controller.signal.aborted
          ? 'La carga tardó demasiado. Revisa tu conexión e inténtalo nuevamente.'
          : error instanceof Error ? error.message : 'No pudimos subir la imagen. Inténtalo nuevamente.');
        return;
      } finally {
        window.clearTimeout(timeout);
        imageUploadRef.current = null;
        setIsUploadingImage(false);
      }
    }

    if (!editorRef.current) return;
    editorRef.current.focus({ preventScroll: true });
    restoreEditorSelection(selectionToRestore);
    document.execCommand(
      'insertHTML',
      false,
      `<img src="${escapeAttribute(url)}" alt="${escapeAttribute(normalizedImageAlt)}" />`
    );
    syncHiddenFields();
    storeCurrentSelection();
    setIsImageModalOpen(false);
    resetImageModalState();
  };

  useEffect(() => {
    if (!imageFile) return;
    const url = URL.createObjectURL(imageFile);
    setLocalImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  useEffect(() => () => imageUploadRef.current?.abort(), []);

  useEffect(() => {
    if (!editorRef.current) return;

    editorRef.current.innerHTML = resolveInitialEditorHtml(
      initialContentRef.current.defaultValue,
      initialContentRef.current.defaultHtml
    );
    syncHiddenFields();
  }, [resetKey]);

  useEffect(() => {
    const handleSelectionChange = () => {
      storeCurrentSelection();
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, []);

  useEffect(() => {
    if (!isLinkModalOpen) return;

    const previousOverflow = document.body.style.overflow;
    const focusTimeout = window.setTimeout(() => {
      linkUrlInputRef.current?.focus();
    }, 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      closeLinkModal();
    };

    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(focusTimeout);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isLinkModalOpen]);

  useEffect(() => {
    if (!isImageModalOpen) return;

    const previousOverflow = document.body.style.overflow;
    const focusTimeout = window.setTimeout(() => imageDeviceButtonRef.current?.focus(), 0);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeImageModal();
        return;
      }
      if (event.key !== 'Tab') return;
      const controls = imageDialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled):not([type="file"]), [tabindex="0"]'
      );
      if (!controls?.length) {
        event.preventDefault();
        imageDialogRef.current?.focus();
        return;
      }
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(focusTimeout);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isImageModalOpen]);

  useEffect(() => {
    if (!isImageModalOpen || !previewImageUrl || imagePreviewStatus !== 'loading') return;
    const timeout = window.setTimeout(() => {
      setImagePreview({ url: previewImageUrl, status: 'error' });
    }, 15000);
    return () => window.clearTimeout(timeout);
  }, [isImageModalOpen, previewImageUrl, imagePreviewStatus]);

  const linkModal =
    isLinkModalOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/70 px-4 py-4 backdrop-blur-[3px] sm:py-6"
            onClick={closeLinkModal}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={linkDialogTitleId}
              aria-describedby={linkDialogDescriptionId}
              className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-slate-200/90 bg-white text-left shadow-[0_32px_90px_-28px_rgba(15,23,42,0.58)]"
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                aria-label="Cerrar modal de enlace"
                className="absolute right-4 top-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
                onClick={closeLinkModal}
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>

              <div className="border-b border-slate-200 bg-gradient-to-br from-mulberry/7 via-white to-primary/10 px-5 py-5 sm:px-6">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-mulberry/75">
                  Descripción del evento
                </p>
                <h4 id={linkDialogTitleId} className="mt-1 pr-12 text-lg font-semibold text-slate-900">
                  Agregar enlace
                </h4>
                <p id={linkDialogDescriptionId} className="mt-1 text-sm leading-5 text-slate-600">
                  {linkSelectedText
                    ? 'La URL se aplicará al texto que seleccionaste.'
                    : 'Pega la dirección completa. Si no seleccionaste texto, mostraremos la URL.'}
                </p>
              </div>

              <form
                className="px-5 py-5 sm:px-6 sm:py-6"
                onSubmit={(event) => {
                  event.preventDefault();
                  insertLink();
                }}
              >
                {linkSelectedText ? (
                  <div className="mb-4 rounded-xl border border-mulberry/15 bg-mulberry/[0.04] px-3.5 py-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-mulberry/75">
                      Texto seleccionado
                    </p>
                    <p className="mt-1 break-words text-sm font-medium text-slate-800">
                      “{linkSelectedText}”
                    </p>
                  </div>
                ) : null}

                <label htmlFor={linkUrlFieldId} className="mb-2 block text-sm font-semibold text-slate-800">
                  URL del enlace
                </label>
                <input
                  ref={linkUrlInputRef}
                  id={linkUrlFieldId}
                  type="text"
                  inputMode="url"
                  autoComplete="url"
                  value={linkUrl}
                  onChange={(event) => setLinkUrl(event.target.value)}
                  onBlur={() => setHasTouchedLinkUrl(true)}
                  placeholder="https://ejemplo.com"
                  aria-invalid={showLinkUrlError || undefined}
                  aria-describedby={showLinkUrlError ? `${linkUrlFieldId}-error` : undefined}
                  className={[
                    'peloteras-form-control h-11',
                    showLinkUrlError ? 'peloteras-form-control--error' : '',
                  ].join(' ')}
                />
                {showLinkUrlError ? (
                  <p id={`${linkUrlFieldId}-error`} role="alert" className="mt-2 text-xs text-rose-700">
                    Ingresa una URL válida que empiece con http://, https://, www. o mailto:.
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">
                    Revisa que el enlace dirija al destino correcto antes de guardar el evento.
                  </p>
                )}

                <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={closeLinkModal}
                    className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-300 px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={!normalizedLinkUrl}
                    className={[
                      'inline-flex h-11 items-center justify-center rounded-xl px-5 text-sm font-semibold text-white transition',
                      normalizedLinkUrl
                        ? 'bg-mulberry hover:bg-mulberry/90'
                        : 'cursor-not-allowed bg-slate-400',
                    ].join(' ')}
                  >
                    Agregar enlace
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )
      : null;

  const imageModal =
    isImageModalOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-[3px] sm:p-6"
            onClick={closeImageModal}
          >
            <div
              ref={imageDialogRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-labelledby={imageDialogTitleId}
              aria-describedby={`${imageDialogTitleId}-description`}
              className="relative flex max-h-[calc(100dvh-2rem)] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="relative shrink-0 border-b border-slate-200 bg-mulberry/[0.04] p-5 pr-16">
                <div className="flex items-start gap-3">
                  <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-mulberry/10 text-mulberry">
                    <PhotoIcon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h4 id={imageDialogTitleId} className="text-lg font-semibold text-slate-900">
                      Agregar imagen
                    </h4>
                    <p id={`${imageDialogTitleId}-description`} className="mt-1 text-sm leading-5 text-slate-600">
                      Elige una imagen de tu dispositivo o pega un enlace.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Cerrar modal de imagen"
                  disabled={isUploadingImage}
                  className="absolute right-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-full text-slate-500 transition hover:bg-mulberry/10 hover:text-mulberry focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mulberry"
                  onClick={closeImageModal}
                >
                  <XMarkIcon className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <form
                noValidate
                className="flex min-h-0 flex-col"
                onSubmit={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  insertImage();
                }}
              >
                <div className="space-y-4 overflow-y-auto p-5" aria-busy={isUploadingImage}>
                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1" role="group" aria-label="Origen de la imagen">
                    {(['device', 'url'] as const).map((source) => (
                      <button
                        key={source}
                        ref={source === 'device' ? imageDeviceButtonRef : undefined}
                        type="button"
                        aria-pressed={imageSource === source}
                        disabled={isUploadingImage}
                        onClick={() => {
                          if (source === imageSource) return;
                          setImageSource(source);
                          setImageUploadError('');
                          setImagePreview(null);
                        }}
                        className={`min-h-[44px] rounded-lg px-2 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mulberry disabled:opacity-60 ${imageSource === source ? 'bg-white text-mulberry shadow-sm' : 'text-slate-600 hover:text-mulberry'}`}
                      >
                        {source === 'device' ? 'Desde mi dispositivo' : 'Por enlace'}
                      </button>
                    ))}
                  </div>
                  <div className={imageSource === 'device' && imageFile ? 'grid items-start gap-4 sm:grid-cols-2' : 'space-y-4'}>
                  {imageSource === 'device' ? (
                    <div>
                      <input
                        ref={imageFileInputRef}
                        type="file"
                        accept={CONTENT_IMAGE_ACCEPT}
                        className="hidden"
                        tabIndex={-1}
                        aria-label="Archivo de imagen"
                        disabled={isUploadingImage}
                        onChange={(event) => {
                          selectImageFile(event.target.files?.[0]);
                          event.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        disabled={isUploadingImage}
                        onClick={() => imageFileInputRef.current?.click()}
                        aria-describedby={`${id}-image-file-help`}
                        className="flex w-full items-center gap-3 rounded-lg border border-dashed border-mulberry/30 bg-mulberry/[0.03] p-4 text-left transition hover:border-mulberry hover:bg-mulberry/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mulberry disabled:cursor-wait disabled:opacity-60"
                      >
                        <ArrowUpTrayIcon className="h-6 w-6 shrink-0 text-mulberry" aria-hidden="true" />
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-mulberry">{imageFile ? 'Cambiar imagen' : 'Elegir imagen'}</span>
                          <span className="mt-1 block truncate text-xs text-slate-500">{imageFile ? imageFile.name : 'Fotos o archivos del dispositivo'}</span>
                        </span>
                      </button>
                      <p id={`${id}-image-file-help`} className="mt-2 text-xs leading-5 text-slate-500">JPG, PNG, WebP o GIF · Máximo 4 MB</p>
                      {imagePreviewStatus === 'error' && <p role="alert" className="mt-2 text-xs text-rose-700">No pudimos abrir esta imagen. Selecciona otro archivo.</p>}
                    </div>
                  ) : (
                  <div>
                    <label htmlFor={imageUrlFieldId} className="mb-2 block text-sm font-semibold text-slate-800">
                      Enlace de la imagen <span className="text-mulberry">*</span>
                    </label>
                    <input
                      ref={imageUrlInputRef}
                      id={imageUrlFieldId}
                      type="url"
                      inputMode="url"
                      autoComplete="off"
                      required
                      value={imageUrl}
                      onChange={(event) => {
                        setImageUrl(event.target.value);
                      }}
                      onBlur={() => setHasTouchedImageUrl(true)}
                      placeholder="https://ejemplo.com/imagen.jpg"
                      aria-invalid={showImageUrlError || imagePreviewStatus === 'error' || undefined}
                      aria-describedby={`${imageUrlFieldId}-help`}
                      className={[
                        'peloteras-form-control h-11',
                        showImageUrlError || imagePreviewStatus === 'error' ? 'peloteras-form-control--error' : '',
                      ].join(' ')}
                    />
                    <p id={`${imageUrlFieldId}-help`} aria-live="polite" className={`mt-2 text-xs leading-5 ${showImageUrlError || imagePreviewStatus === 'error' ? 'text-rose-700' : 'text-slate-500'}`}>
                      {showImageUrlError
                        ? 'Ingresa un enlace válido que empiece con http:// o https://.'
                        : imagePreviewStatus === 'error'
                          ? 'No pudimos cargar la imagen. Revisa que el enlace sea público y dirija a una imagen.'
                          : 'Usa el enlace directo a una imagen pública, no el de una página web.'}
                    </p>
                  </div>
                  )}

                  {(imageSource === 'url' || imageFile) && (
                  <div>
                    <p className="mb-2 text-xs font-semibold text-slate-500">Vista previa</p>
                    <div className="relative flex h-32 items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50" aria-busy={Boolean(previewImageUrl) && imagePreviewStatus === 'loading'}>
                      {previewImageUrl && imagePreviewStatus !== 'error' ? (
                        <img
                          key={previewImageUrl}
                          src={previewImageUrl}
                          alt={normalizedImageAlt || 'Vista previa de la imagen'}
                          referrerPolicy="no-referrer"
                          onLoad={() => setImagePreview({ url: previewImageUrl, status: 'loaded' })}
                          onError={() => setImagePreview({ url: previewImageUrl, status: 'error' })}
                          className={`h-full w-full object-contain p-2 ${imagePreviewStatus === 'loaded' ? '' : 'invisible'}`}
                        />
                      ) : null}
                      {(!previewImageUrl || imagePreviewStatus !== 'loaded') && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-5 text-center text-slate-500" role="status">
                          <PhotoIcon className="h-8 w-8 text-plum/60" aria-hidden="true" />
                          <p className="text-xs leading-5">
                            {!previewImageUrl ? 'Tu imagen aparecerá aquí' : imagePreviewStatus === 'error' ? 'Imagen no disponible' : 'Cargando vista previa…'}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                  )}
                  </div>
                  {imageUploadError && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs leading-5 text-rose-700">{imageUploadError}</p>}

                  <div>
                    <label htmlFor={imageAltFieldId} className="mb-2 block text-sm font-semibold text-slate-800">
                      Texto alternativo <span className="font-normal text-slate-500">(opcional)</span>
                    </label>
                    <input
                      id={imageAltFieldId}
                      disabled={isUploadingImage}
                      type="text"
                      value={imageAlt}
                      onChange={(event) => setImageAlt(event.target.value)}
                      placeholder="Ej. Jugadoras reunidas antes del partido"
                      aria-describedby={`${imageAltFieldId}-help`}
                      className="peloteras-form-control h-11"
                    />
                    <p id={`${imageAltFieldId}-help`} className="mt-2 text-xs leading-5 text-slate-500">
                      Describe la imagen para quienes usan lectores de pantalla.
                    </p>
                  </div>
                </div>

                <p role="status" className="sr-only">{isUploadingImage ? 'Subiendo imagen. Espera un momento.' : ''}</p>
                <div className="flex shrink-0 flex-col-reverse gap-3 border-t border-slate-200 bg-white px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
                  <button
                    type="button"
                    onClick={closeImageModal}
                    disabled={isUploadingImage}
                    className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-300 px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mulberry focus-visible:ring-offset-2"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={!canInsertImage}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-mulberry px-5 text-sm font-semibold text-white transition hover:bg-mulberry/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mulberry focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                  >
                    <PhotoIcon className="h-4 w-4" aria-hidden="true" />
                    {isUploadingImage ? 'Subiendo imagen…' : 'Agregar imagen'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div>
      {collapsedToolbar ? (
        <details className="mb-3">
          <summary
            onPointerDown={storeCurrentSelection}
            onMouseDown={storeCurrentSelection}
            className="inline-flex h-9 cursor-pointer list-none items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Dar formato
          </summary>
          <div className="mt-2 flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
            <ToolbarButton label="Negrita" onClick={() => runCommand('bold')} />
            <ToolbarButton label="Cursiva" onClick={() => runCommand('italic')} />
            <ToolbarButton label="Enlace" onClick={openLinkModal} />
            <ToolbarButton label="Imagen" onClick={openImageModal} />
            <ToolbarButton label="Lista" onClick={() => runCommand('insertUnorderedList')} />
            <ToolbarButton label="Numerada" onClick={() => runCommand('insertOrderedList')} />
          </div>
        </details>
      ) : (
        <div className="mb-3 flex flex-wrap gap-2">
          <ToolbarButton label="Negrita" onClick={() => runCommand('bold')} />
          <ToolbarButton label="Enlace" onClick={openLinkModal} />
          <ToolbarButton label="Lista" onClick={() => runCommand('insertUnorderedList')} />
          {compact ? (
            <details className="group relative">
              <summary className="inline-flex h-9 cursor-pointer list-none items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50">
                Más formato
              </summary>
              <div className="absolute left-0 top-11 z-30 flex w-64 flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
                <ToolbarButton label="Cursiva" onClick={() => runCommand('italic')} />
                <ToolbarButton label="Subrayado" onClick={() => runCommand('underline')} />
                <ToolbarButton label="Imagen" onClick={openImageModal} />
                <ToolbarButton label="Numerada" onClick={() => runCommand('insertOrderedList')} />
                <ToolbarButton label="Sangría" onClick={() => runCommand('indent')} />
                <ToolbarButton label="Quitar sangría" onClick={() => runCommand('outdent')} />
                <ToolbarButton label="Limpiar formato" onClick={() => runCommand('removeFormat')} />
              </div>
            </details>
          ) : (
            <>
              <ToolbarButton label="Cursiva" onClick={() => runCommand('italic')} />
              <ToolbarButton label="Subrayado" onClick={() => runCommand('underline')} />
              <ToolbarButton label="Imagen" onClick={openImageModal} />
              <ToolbarButton label="Numerada" onClick={() => runCommand('insertOrderedList')} />
              <ToolbarButton label="Sangría" onClick={() => runCommand('indent')} />
              <ToolbarButton label="Quitar sangría" onClick={() => runCommand('outdent')} />
              <ToolbarButton label="Limpiar formato" onClick={() => runCommand('removeFormat')} />
            </>
          )}
        </div>
      )}

      <div className="relative">
        {placeholder && isEditorEmpty ? (
          <span className="pointer-events-none absolute left-3 top-3 z-10 max-w-[calc(100%-1.5rem)] text-sm text-slate-400">
            {placeholder}
          </span>
        ) : null}
        <div
          id={id}
          ref={editorRef}
          role="textbox"
          aria-multiline="true"
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          aria-placeholder={placeholder}
          aria-required={required || undefined}
          contentEditable
          suppressContentEditableWarning
          onInput={() => {
            syncHiddenFields();
            storeCurrentSelection();
          }}
          onMouseUp={storeCurrentSelection}
          onBlur={syncHiddenFields}
          onPaste={() => {
            requestAnimationFrame(() => {
              syncHiddenFields();
              storeCurrentSelection();
            });
          }}
          onFocus={storeCurrentSelection}
          onKeyUp={() => {
            syncHiddenFields();
            storeCurrentSelection();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Tab') {
              event.preventDefault();
              runCommand(event.shiftKey ? 'outdent' : 'indent');
            }
          }}
          className={[
            'peloteras-form-control peloteras-form-control--textarea',
            '[&_a]:font-bold [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2',
            '[&_img]:my-3 [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-lg',
            '[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5',
            compact ? 'min-h-[140px] sm:min-h-[160px]' : 'min-h-[360px]',
          ].join(' ')}
        />
      </div>

      <textarea hidden name={textName} value={serializedContent.text} readOnly />
      <textarea hidden name={htmlName} value={serializedContent.html} readOnly />

      <div className="mt-2 flex items-start justify-between gap-3 text-xs text-slate-500">
        <p>
          {helperText ||
            'Puedes pegar contenido con formato desde Docs o Word. Se respetan negritas, listas, enlaces, imágenes y sangrías básicas en el correo.'}
        </p>
        {showCharacterCount ? (
          <span className="shrink-0 tabular-nums">{characterCount} caracteres</span>
        ) : null}
      </div>

      {linkModal}
      {imageModal}
    </div>
  );
}
