import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** Stored Markdown is data: raw HTML is never executed. */
export function MarkdownContent({ children }: { children: string }) {
  return (
    <div className="min-w-0 space-y-3 break-words text-sm leading-relaxed text-foreground [overflow-wrap:anywhere]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          h1: ({ children }) => <h3 className="mt-5 text-xl font-semibold first:mt-0">{children}</h3>,
          h2: ({ children }) => <h3 className="mt-5 text-lg font-semibold first:mt-0">{children}</h3>,
          h3: ({ children }) => <h4 className="mt-4 font-semibold">{children}</h4>,
          ul: ({ children }) => <ul className="list-disc space-y-1 pl-5">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal space-y-1 pl-5">{children}</ol>,
          a: ({ children, href }) => <a href={href} className="text-primary underline underline-offset-2" target="_blank" rel="noopener noreferrer">{children}</a>,
          blockquote: ({ children }) => <blockquote className="border-l-2 border-border pl-3 text-muted-foreground">{children}</blockquote>,
          pre: ({ children }) => <pre className="overflow-x-auto rounded bg-muted p-3 font-mono text-xs">{children}</pre>,
          code: ({ children }) => <code className="rounded bg-muted px-1 font-mono text-xs">{children}</code>,
          table: ({ children }) => <div className="overflow-x-auto"><table className="w-full border-collapse text-left">{children}</table></div>,
          th: ({ children }) => <th className="border border-border p-2 font-semibold">{children}</th>,
          td: ({ children }) => <td className="border border-border p-2 align-top">{children}</td>,
          hr: () => <hr className="border-border" />,
          // Do not load remote images or tracking pixels from an uploaded document.
          img: ({ alt }) => <span className="text-muted-foreground">{alt}</span>,
        }}
      >{children}</ReactMarkdown>
    </div>
  );
}