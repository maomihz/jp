import fs from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vite";

const MIME_TYPES: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".js": "application/javascript; charset=utf-8",
	".mjs": "application/javascript; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".svg": "image/svg+xml",
	".png": "image/png",
	".woff2": "font/woff2",
};

function serveRenshuuN3(): Plugin {
	const siteRoot = path.resolve(
		import.meta.dirname,
		"../../renshuu-n3-companion/dist/site",
	);

	return {
		name: "serve-renshuu-n3",
		configureServer(server) {
			server.middlewares.use("/renshuu-n3", (req, res, next) => {
				const rawUrl = (req.url ?? "/").split("?")[0] ?? "/";
				if (req.originalUrl === "/renshuu-n3") {
					res.writeHead(302, { Location: "/renshuu-n3/" });
					res.end();
					return;
				}
				const relPath =
					rawUrl === "/" ? "index.html" : rawUrl.replace(/^\/+/, "");
				const resolved = path.resolve(siteRoot, relPath);
				if (
					!resolved.startsWith(siteRoot + path.sep) &&
					resolved !== siteRoot
				) {
					next();
					return;
				}
				if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
					next();
					return;
				}
				const ext = path.extname(resolved);
				res.setHeader(
					"Content-Type",
					MIME_TYPES[ext] ?? "application/octet-stream",
				);
				fs.createReadStream(resolved).pipe(res);
			});
		},
		writeBundle(options) {
			if (!fs.existsSync(siteRoot)) {
				this.warn(
					"[serve-renshuu-n3] renshuu-n3-companion/dist/site not found; /renshuu-n3/ omitted from portal dist. Run `python3 -m renshuu_n3 build` in renshuu-n3-companion/ first for a full build.",
				);
				return;
			}
			const outDir = options.dir ?? path.resolve(import.meta.dirname, "dist");
			fs.cpSync(siteRoot, path.join(outDir, "renshuu-n3"), { recursive: true });
		},
	};
}

export default defineConfig({
	base: "./",
	plugins: [react(), tailwindcss(), serveRenshuuN3()],
	server: {
		fs: {
			allow: [path.resolve(import.meta.dirname, "../..")],
		},
	},
});
