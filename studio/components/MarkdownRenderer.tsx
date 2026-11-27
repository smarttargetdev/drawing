import React from 'react';

interface MarkdownRendererProps {
  content: string;
  searchQuery?: string;
}

function renderInline(text: string, keyPrefix: string, highlight?: string): React.ReactNode[] {
  // Tokenize inline code `...`, bold **...**, italic *...*, and links [label](url)
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  const highlightText = (str: string, subKey: string): React.ReactNode => {
    if (!highlight || !highlight.trim()) return str;
    const q = highlight.trim();
    const lowerStr = str.toLowerCase();
    const lowerQ = q.toLowerCase();
    const foundIdx = lowerStr.indexOf(lowerQ);
    if (foundIdx === -1) return str;

    const nodes: React.ReactNode[] = [];
    let cursor = 0;
    let pos = foundIdx;
    let hIdx = 0;
    while (pos !== -1) {
      if (pos > cursor) nodes.push(str.slice(cursor, pos));
      nodes.push(
        <mark
          key={`${subKey}-hl-${hIdx++}`}
          className="bg-amber-500/30 text-amber-200 px-0.5 rounded"
        >
          {str.slice(pos, pos + q.length)}
        </mark>
      );
      cursor = pos + q.length;
      pos = lowerStr.indexOf(lowerQ, cursor);
    }
    if (cursor < str.length) nodes.push(str.slice(cursor));
    return <>{nodes}</>;
  };

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(
        <React.Fragment key={`${keyPrefix}-t-${idx++}`}>
          {highlightText(text.slice(lastIndex, match.index), `${keyPrefix}-ht-${idx}`)}
        </React.Fragment>
      );
    }

    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`${keyPrefix}-c-${idx++}`}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-slate-800/90 border border-slate-700/70 font-mono text-[11px] text-cyan-300"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`${keyPrefix}-b-${idx++}`} className="font-semibold text-slate-100">
          {highlightText(token.slice(2, -2), `${keyPrefix}-hb-${idx}`)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={`${keyPrefix}-i-${idx++}`} className="italic text-indigo-200">
          {highlightText(token.slice(1, -1), `${keyPrefix}-hi-${idx}`)}
        </em>
      );
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        const [, label, rawHref] = linkMatch;
        const safeHref = /^https?:\/\//i.test(rawHref) ? rawHref : '#';
        parts.push(
          <a
            key={`${keyPrefix}-a-${idx++}`}
            href={safeHref}
            target={safeHref !== '#' ? '_blank' : undefined}
            rel={safeHref !== '#' ? 'noopener noreferrer' : undefined}
            className="text-cyan-400 hover:text-cyan-300 underline underline-offset-2"
          >
            {label}
          </a>
        );
      }
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(
      <React.Fragment key={`${keyPrefix}-tail-${idx}`}>
        {highlightText(text.slice(lastIndex), `${keyPrefix}-htail`)}
      </React.Fragment>
    );
  }

  return parts;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content, searchQuery }) => {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing ```
      blocks.push(
        <div key={`b-${blockKey++}`} className="my-3 rounded-xl overflow-hidden border border-slate-800 bg-[#0B101B]">
          {lang && (
            <div className="px-3 py-1 bg-slate-900/90 border-b border-slate-800 text-[10px] font-mono uppercase text-slate-400">
              {lang}
            </div>
          )}
          <pre className="p-3.5 overflow-x-auto font-mono text-[11px] text-cyan-200 leading-relaxed">
            <code>{codeLines.join('\n')}</code>
          </pre>
        </div>
      );
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`b-${blockKey++}`} className="my-5 border-slate-800/90" />);
      i++;
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2].trim();
      const headingClass =
        level === 1
          ? 'text-xl font-bold text-white tracking-tight mt-2 mb-3 pb-2 border-b border-slate-800'
          : level === 2
          ? 'text-base font-bold text-indigo-300 mt-5 mb-2.5 flex items-center gap-2'
          : level === 3
          ? 'text-sm font-semibold text-cyan-300 mt-4 mb-1.5'
          : 'text-xs font-semibold text-slate-200 uppercase tracking-wider mt-3 mb-1';

      const Tag = (`h${level}` as 'h1' | 'h2' | 'h3' | 'h4');
      blocks.push(
        <Tag key={`b-${blockKey++}`} className={headingClass}>
          {renderInline(text, `h-${blockKey}`, searchQuery)}
        </Tag>
      );
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`b-${blockKey++}`}
          className="my-3 pl-3.5 pr-3 py-2 border-l-2 border-indigo-500 bg-indigo-500/5 rounded-r-lg text-xs text-slate-300 italic"
        >
          {renderInline(quoteLines.join(' '), `bq-${blockKey}`, searchQuery)}
        </blockquote>
      );
      continue;
    }

    // Markdown Table
    if (trimmed.startsWith('|') && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|/.test(lines[i + 1])) {
      const parseRow = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map(cell => cell.trim());

      const headers = parseRow(lines[i]);
      const alignRow = parseRow(lines[i + 1]);
      const alignments = alignRow.map(cell => {
        if (cell.startsWith(':') && cell.endsWith(':')) return 'text-center';
        if (cell.endsWith(':')) return 'text-right';
        return 'text-left';
      });
      i += 2;

      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseRow(lines[i]));
        i++;
      }

      blocks.push(
        <div key={`b-${blockKey++}`} className="my-3 overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-900/90 border-b border-slate-800">
                {headers.map((h, hIdx) => (
                  <th
                    key={hIdx}
                    className={`px-3 py-2 font-semibold text-indigo-300 ${alignments[hIdx] || 'text-left'}`}
                  >
                    {renderInline(h, `th-${blockKey}-${hIdx}`, searchQuery)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 bg-[#0A0F1A]/60">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-800/35 transition-colors">
                  {headers.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      className={`px-3 py-2 text-slate-300 align-top ${alignments[cIdx] || 'text-left'}`}
                    >
                      {renderInline(row[cIdx] || '', `td-${blockKey}-${rIdx}-${cIdx}`, searchQuery)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Unordered list (- or *)
    if (/^\s*[-*]\s+/.test(line)) {
      const items: { indent: number; text: string }[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const m = lines[i].match(/^(\s*)[-*]\s+(.+)$/);
        if (m) {
          items.push({ indent: m[1].length, text: m[2] });
        }
        i++;
      }
      blocks.push(
        <ul key={`b-${blockKey++}`} className="my-2 space-y-1.5 text-xs text-slate-300">
          {items.map((item, idx) => (
            <li
              key={idx}
              className="flex items-start gap-2 leading-relaxed"
              style={{ paddingLeft: `${Math.min(32, item.indent * 8)}px` }}
            >
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
              <span>{renderInline(item.text, `ul-${blockKey}-${idx}`, searchQuery)}</span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list (1. 2. ...)
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: { num: string; text: string }[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const m = lines[i].match(/^\s*(\d+)\.\s+(.+)$/);
        if (m) {
          items.push({ num: m[1], text: m[2] });
        }
        i++;
      }
      blocks.push(
        <ol key={`b-${blockKey++}`} className="my-2 space-y-1.5 text-xs text-slate-300">
          {items.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2 leading-relaxed">
              <span className="font-mono text-[11px] font-semibold text-cyan-400 shrink-0 min-w-[16px]">
                {item.num}.
              </span>
              <span>{renderInline(item.text, `ol-${blockKey}-${idx}`, searchQuery)}</span>
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (collect consecutive non-special lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('>') &&
      !lines[i].trim().startsWith('|') &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim()) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }

    if (paraLines.length > 0) {
      blocks.push(
        <p key={`b-${blockKey++}`} className="my-2 text-xs text-slate-300 leading-relaxed">
          {renderInline(paraLines.join(' '), `p-${blockKey}`, searchQuery)}
        </p>
      );
    } else {
      i++;
    }
  }

  return <div className="max-w-none">{blocks}</div>;
};
