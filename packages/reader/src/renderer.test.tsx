import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { parseMarkdownDocument } from "./parser";
import { DocumentRenderer, RecallText } from "./renderer";
import { ReaderProvider, useReader } from "./state";

function FuriganaToggleProbe() {
	const { preferences, setFuriganaMode } = useReader();
	const isOn = preferences.furiganaMode !== "off";
	return (
		<button type="button" onClick={() => setFuriganaMode(isOn ? "off" : "on")}>
			{isOn ? "Hide Furigana" : "Show Furigana"}
		</button>
	);
}

describe("DocumentRenderer & ReaderProvider", () => {
	it("renders Aozora ruby annotations and hides readings when furigana is toggled off", () => {
		const doc = parseMarkdownDocument(
			"# 郵便口《ゆうびんぐち》\n\n奇蹟《きせき》が起きた。",
		);

		render(
			<ReaderProvider initialPreferences={{ furiganaMode: "on" }}>
				<FuriganaToggleProbe />
				<DocumentRenderer blocks={doc.blocks} />
			</ReaderProvider>,
		);

		expect(screen.getByText("ゆうびんぐち")).toBeInTheDocument();
		expect(screen.getByText("きせき")).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Hide Furigana" }));

		expect(screen.queryByText("ゆうびんぐち")).not.toBeInTheDocument();
		expect(screen.queryByText("きせき")).not.toBeInTheDocument();
		expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
			"郵便口",
		);
	});

	it("renders tokens as buttons when onTokenSelect is provided and styles grammar via resolveTokenKind", () => {
		const doc = parseMarkdownDocument(
			"これは[[〜てしまう|てしまう]]の例です。",
		);
		const handleSelect = vi.fn();

		const { rerender } = render(
			<ReaderProvider>
				<DocumentRenderer blocks={doc.blocks} />
			</ReaderProvider>,
		);
		expect(
			screen.queryByRole("button", { name: "てしまう" }),
		).not.toBeInTheDocument();

		rerender(
			<ReaderProvider>
				<DocumentRenderer
					blocks={doc.blocks}
					onTokenSelect={handleSelect}
					resolveTokenKind={(node) =>
						node.id.startsWith("〜") ? "grammar" : "vocab"
					}
				/>
			</ReaderProvider>,
		);

		const tokenButton = screen.getByRole("button", { name: "てしまう" });
		expect(tokenButton.className).toContain("text-violet-700");
		fireEvent.click(tokenButton);
		expect(handleSelect).toHaveBeenCalledWith({
			type: "token",
			id: "〜てしまう",
			hasExplicitDisplay: true,
			children: [{ type: "text", content: "てしまう" }],
		});
	});

	it("supports peek furigana mode and interactive recall blur mode", () => {
		const doc = parseMarkdownDocument("奇蹟《きせき》");

		render(
			<ReaderProvider
				initialPreferences={{ furiganaMode: "peek", recallMode: "blur" }}
			>
				<DocumentRenderer blocks={doc.blocks} />
				<RecallText>Miracle</RecallText>
			</ReaderProvider>,
		);

		const reading = screen.getByText("きせき");
		expect(reading.className).toContain("opacity-0");

		const recallButton = screen.getByRole("button", { name: "Miracle" });
		expect(recallButton).toHaveAttribute("aria-pressed", "false");
		fireEvent.click(recallButton);
		expect(recallButton).toHaveAttribute("aria-pressed", "true");
	});

	it("renders a desktop popover and mobile bottom-sheet dialog when renderTokenPopover is provided", () => {
		const doc = parseMarkdownDocument("[[預かり所]]");
		const originalMatchMedia = window.matchMedia;

		try {
			// Desktop viewport (>= 640px)
			window.matchMedia = vi.fn().mockImplementation((query: string) => ({
				matches: true,
				media: query,
				addEventListener: vi.fn(),
				removeEventListener: vi.fn(),
			}));

			const { unmount } = render(
				<ReaderProvider>
					<DocumentRenderer
						blocks={doc.blocks}
						renderTokenPopover={(node, close) => (
							<div>
								<span>Desktop Def: {node.id}</span>
								<button type="button" onClick={close}>
									Close
								</button>
							</div>
						)}
					/>
				</ReaderProvider>,
			);

			fireEvent.click(screen.getByRole("button", { name: "預かり所" }));
			expect(screen.getByText("Desktop Def: 預かり所")).toBeInTheDocument();
			fireEvent.click(screen.getByRole("button", { name: "Close" }));
			expect(
				screen.queryByText("Desktop Def: 預かり所"),
			).not.toBeInTheDocument();
			unmount();

			// Mobile viewport (< 640px)
			window.matchMedia = vi.fn().mockImplementation((query: string) => ({
				matches: false,
				media: query,
				addEventListener: vi.fn(),
				removeEventListener: vi.fn(),
			}));

			render(
				<ReaderProvider>
					<DocumentRenderer
						blocks={doc.blocks}
						renderTokenPopover={(node) => <span>Mobile Sheet: {node.id}</span>}
					/>
				</ReaderProvider>,
			);

			fireEvent.click(screen.getByRole("button", { name: "預かり所" }));
			expect(screen.getByRole("dialog")).toHaveTextContent(
				"Mobile Sheet: 預かり所",
			);
		} finally {
			window.matchMedia = originalMatchMedia;
		}
	});

	it("replaces the active popover/sheet immediately when clicking a second token consecutively", () => {
		const doc = parseMarkdownDocument("[[語A|語A]]と[[語B|語B]]");
		const originalMatchMedia = window.matchMedia;

		try {
			for (const isDesktop of [true, false]) {
				window.matchMedia = vi.fn().mockImplementation((query: string) => ({
					matches: isDesktop,
					media: query,
					addEventListener: vi.fn(),
					removeEventListener: vi.fn(),
				}));

				const { unmount } = render(
					<ReaderProvider>
						<DocumentRenderer
							blocks={doc.blocks}
							renderTokenPopover={(node) => <span>Active: {node.id}</span>}
						/>
					</ReaderProvider>,
				);

				fireEvent.click(screen.getByRole("button", { name: "語A" }));
				expect(screen.getByText("Active: 語A")).toBeInTheDocument();

				// Single click on second token immediately replaces the first without dismissing first
				fireEvent.click(screen.getByRole("button", { name: "語B" }));
				expect(screen.queryByText("Active: 語A")).not.toBeInTheDocument();
				expect(screen.getByText("Active: 語B")).toBeInTheDocument();

				// Clicking the active token again toggles it closed
				fireEvent.click(screen.getByRole("button", { name: "語B" }));
				expect(screen.queryByText("Active: 語B")).not.toBeInTheDocument();

				unmount();
			}
		} finally {
			window.matchMedia = originalMatchMedia;
		}
	});

	it("closes the active popover when its trigger token unmounts", () => {
		const doc = parseMarkdownDocument("[[語A|語A]]");
		const { rerender } = render(
			<ReaderProvider>
				<DocumentRenderer
					blocks={doc.blocks}
					renderTokenPopover={(node) => <span>Active: {node.id}</span>}
				/>
			</ReaderProvider>,
		);

		fireEvent.click(screen.getByRole("button", { name: "語A" }));
		expect(screen.getByText("Active: 語A")).toBeInTheDocument();

		rerender(
			<ReaderProvider>
				<DocumentRenderer blocks={[]} />
			</ReaderProvider>,
		);
		expect(screen.queryByText("Active: 語A")).not.toBeInTheDocument();
	});

	it("delegates matching code blocks to renderCodeBlock and falls back to default code card", () => {
		const doc = parseMarkdownDocument(
			"```mermaid\nflowchart TD\nA --> B\n```\n\n```txt\nplain code\n```",
		);
		render(
			<ReaderProvider>
				<DocumentRenderer
					blocks={doc.blocks}
					renderCodeBlock={(block) =>
						block.language === "mermaid" ? (
							<div data-testid="custom-mermaid">{block.content}</div>
						) : undefined
					}
				/>
			</ReaderProvider>,
		);

		expect(screen.getByTestId("custom-mermaid")).toHaveTextContent("A --> B");
		expect(screen.getByText("plain code")).toBeInTheDocument();
	});
});
