import { Fragment, type ReactNode } from 'react';

type MarkdownContentProps = {
  content: string;
};

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    if (match[2]) {
      nodes.push(<strong key={`${match.index}-strong`}>{match[2]}</strong>);
    } else if (match[3] && match[4]) {
      nodes.push(
        <a key={`${match.index}-link`} href={match[4]} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">
          {match[3]}
        </a>,
      );
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

export function MarkdownContent({ content }: MarkdownContentProps) {
  const blocks = content.replace(/\r\n/g, '\n').split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);

  return (
    <div className="space-y-4 text-sm leading-7 text-foreground">
      {blocks.map((block, index) => {
        if (block.startsWith('### ')) {
          return <h3 key={index} className="pt-2 text-lg font-semibold">{renderInline(block.slice(4))}</h3>;
        }
        if (block.startsWith('## ')) {
          return <h2 key={index} className="pt-3 text-xl font-semibold">{renderInline(block.slice(3))}</h2>;
        }
        if (block.startsWith('# ')) {
          return <h1 key={index} className="text-2xl font-semibold tracking-tight">{renderInline(block.slice(2))}</h1>;
        }

        const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
        if (lines.every((line) => line.startsWith('- '))) {
          return (
            <ul key={index} className="ml-5 list-disc space-y-1">
              {lines.map((line, lineIndex) => <li key={lineIndex}>{renderInline(line.slice(2))}</li>)}
            </ul>
          );
        }

        if (lines.every((line) => /^\d+\.\s/.test(line))) {
          return (
            <ol key={index} className="ml-5 list-decimal space-y-1">
              {lines.map((line, lineIndex) => <li key={lineIndex}>{renderInline(line.replace(/^\d+\.\s/, ''))}</li>)}
            </ol>
          );
        }

        return (
          <p key={index}>
            {lines.map((line, lineIndex) => (
              <Fragment key={lineIndex}>
                {lineIndex > 0 && <br />}
                {renderInline(line)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
