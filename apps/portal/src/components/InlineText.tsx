import { InlineRenderer, parseInline } from "@jp/reader";
import * as React from "react";

export interface InlineTextProps {
	text: string;
	disableRubyFocus?: boolean;
}

export function InlineText({
	text,
	disableRubyFocus = false,
}: InlineTextProps) {
	const nodes = React.useMemo(() => parseInline(text), [text]);
	return <InlineRenderer nodes={nodes} disableRubyFocus={disableRubyFocus} />;
}
