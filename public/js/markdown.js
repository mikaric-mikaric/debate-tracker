// Markdown read into plain blocks: headings, paragraphs, lists, quotes, code, rules, bold, italic, code and web links.
// Nothing here touches the page, so it is tested without a browser; files.js draws the blocks, as text only.
//   { t: 'h', level, text }  { t: 'p', text }  { t: 'ul' | 'ol', items: [text] }  { t: 'quote', paras: [text] }
//   { t: 'pre', text: 'as written' }  { t: 'hr' }
// where text is a list of strings and { t: 'strong' | 'em' | 'code', text } or { t: 'a', href, text }.
const INLINE =
  /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(?<![\w*])\*([^*\s][^*]*)\*(?![\w*])|(?<!\w)_([^_\s][^_]*)_(?!\w)/g;
export function inline(t) {
  const out = [];
  let last = 0;
  for (const m of t.matchAll(INLINE)) {
    if (m.index > last) out.push(t.slice(last, m.index));
    if (m[1]) out.push({ t: 'strong', text: m[1] });
    else if (m[2]) out.push({ t: 'code', text: m[2] });
    else if (m[3]) out.push({ t: 'a', href: m[4], text: m[3] });
    else out.push({ t: 'em', text: m[5] ?? m[6] });
    last = m.index + m[0].length;
  }
  if (last < t.length || !out.length) out.push(t.slice(last));
  return out;
}
const FENCE = /^\s*(```|~~~)/;
// With breaks, a single line break inside a paragraph is kept (for notes people type), instead of joining the lines
export function parse(text, breaks = false) {
  const out = [];
  let para = [],
    list = null,
    quote = null,
    code = null;
  const flush = () => {
    if (para.length) {
      const p = inline(para.join(breaks ? '\n' : ' '));
      if (quote) quote.paras.push(p);
      else out.push({ t: 'p', text: p });
    }
    para = [];
  };
  const end = () => {
    flush();
    list = quote = null;
  };
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (code) {
      if (FENCE.test(line)) {
        out.push({ t: 'pre', text: code.join('\n') });
        code = null;
      } else code.push(line);
      continue;
    }
    if (FENCE.test(line)) {
      end();
      code = [];
      continue;
    }
    if (!line.trim()) {
      end();
      continue;
    }
    const h = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (h) {
      end();
      out.push({ t: 'h', level: h[1].length, text: inline(h[2]) });
      continue;
    }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) {
      end();
      out.push({ t: 'hr' });
      continue;
    }
    const q = /^\s{0,3}>\s?(.*)$/.exec(line);
    if (q) {
      if (!quote) {
        flush();
        list = null;
        quote = { t: 'quote', paras: [] };
        out.push(quote);
      }
      if (q[1].trim()) para.push(q[1].trim());
      else flush();
      continue;
    }
    const li = /^\s*(?:[-*+]|(\d+)[.)])\s+(.*)$/.exec(line);
    if (li) {
      flush();
      quote = null;
      const t = li[1] ? 'ol' : 'ul';
      if (list?.t !== t) {
        list = { t, items: [] };
        out.push(list);
      }
      list.items.push(inline(li[2]));
      continue;
    }
    if (list && /^\s+\S/.test(line)) {
      list.items.at(-1).push(' ', ...inline(line.trim())); // a list item that goes on to the next line
      continue;
    }
    list = null;
    para.push(line.trim());
  }
  if (code) out.push({ t: 'pre', text: code.join('\n') }); // a code block that is never closed runs to the end
  flush();
  return out;
}
