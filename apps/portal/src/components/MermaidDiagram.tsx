import type { ReaderTheme } from "@jp/reader";
import { useReader } from "@jp/reader";
import * as React from "react";

const DIAGRAM_FONT_FAMILY =
	'"Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Meiryo", "Noto Sans JP", system-ui, -apple-system, sans-serif';

let renderQueue: Promise<unknown> = Promise.resolve();
let renderSequence = 0;

function renderMermaidSvg(source: string, theme: ReaderTheme): Promise<string> {
	const task = renderQueue.then(async () => {
		const { default: mermaid } = await import("mermaid");
		mermaid.initialize({
			startOnLoad: false,
			securityLevel: "strict",
			theme: theme === "dark" ? "dark" : "neutral",
			fontFamily: DIAGRAM_FONT_FAMILY,
			flowchart: {
				htmlLabels: true,
				useMaxWidth: false,
				// Mermaid's 120px default clips spaceless Japanese node labels.
				wrappingWidth: 400,
			},
		});
		renderSequence += 1;
		const diagramId = `jp-mermaid-${renderSequence}`;
		try {
			const { svg } = await mermaid.render(diagramId, source);
			return svg;
		} catch (error) {
			document.getElementById(`d${diagramId}`)?.remove();
			throw error;
		}
	});
	renderQueue = task.catch(() => {});
	return task;
}

export function MermaidDiagram({ source }: { readonly source: string }) {
	const {
		preferences: { theme },
	} = useReader();
	const containerRef = React.useRef<HTMLDivElement | null>(null);
	const [status, setStatus] = React.useState<"loading" | "ready" | "error">(
		"loading",
	);
	const [showSource, setShowSource] = React.useState(false);
	const [fitWidth, setFitWidth] = React.useState(true);

	React.useEffect(() => {
		if (showSource) {
			return;
		}
		let cancelled = false;
		setStatus("loading");

		renderMermaidSvg(source, theme).then(
			(svg) => {
				if (cancelled) {
					return;
				}
				const container = containerRef.current;
				if (!container) {
					return;
				}
				// Mermaid emits HTML5 <br> inside <foreignObject> (sanitized under securityLevel: "strict"),
				// so parse via HTML rather than strict XML.
				const parsed = new DOMParser().parseFromString(svg, "text/html");
				const svgRoot = parsed.querySelector("svg");
				if (!svgRoot) {
					setStatus("error");
					return;
				}
				container.replaceChildren(document.importNode(svgRoot, true));
				setStatus("ready");
			},
			() => {
				if (!cancelled) {
					setStatus("error");
				}
			},
		);

		return () => {
			cancelled = true;
		};
	}, [source, theme, showSource]);

	return (
		<figure className="overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900/90">
			<figcaption className="flex items-center justify-between gap-2 border-b border-stone-200 bg-stone-100/80 px-3.5 py-1.5 text-[11px] font-medium tracking-wide text-stone-500 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-400">
				<span>
					{status === "error"
						? "相関図・フロー図（ソース表示）"
						: "相関図・フロー図"}
				</span>
				{status !== "error" && (
					<div className="flex items-center gap-1">
						{!showSource && status === "ready" && (
							<button
								type="button"
								onClick={() => setFitWidth((prev) => !prev)}
								className="rounded px-2 py-0.5 text-[11px] text-stone-600 transition-colors hover:bg-stone-200/70 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
							>
								{fitWidth ? "原寸表示" : "全体表示"}
							</button>
						)}
						<button
							type="button"
							onClick={() => setShowSource((prev) => !prev)}
							className="rounded px-2 py-0.5 text-[11px] text-stone-600 transition-colors hover:bg-stone-200/70 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
						>
							{showSource ? "図を表示" : "ソース表示"}
						</button>
					</div>
				)}
			</figcaption>

			{showSource || status === "error" ? (
				<pre className="overflow-x-auto bg-stone-50 p-4 font-mono text-xs leading-relaxed text-stone-800 dark:bg-stone-950/60 dark:text-stone-200">
					<code>{source}</code>
				</pre>
			) : (
				<div className="overflow-x-auto p-4">
					{status === "loading" && (
						<p className="py-8 text-center text-xs text-stone-500 dark:text-stone-400">
							図を描画中…
						</p>
					)}
					<div
						ref={containerRef}
						className={
							status === "ready"
								? fitWidth
									? "[&_svg]:mx-auto [&_svg]:block [&_svg]:h-auto [&_svg]:max-w-full"
									: "[&_svg]:mx-auto [&_svg]:block [&_svg]:h-auto [&_svg]:max-w-none"
								: "hidden"
						}
					/>
				</div>
			)}
		</figure>
	);
}
