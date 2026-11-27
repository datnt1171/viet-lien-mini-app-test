import { defineConfig, loadEnv } from "vite";
import zaloMiniApp from "zmp-vite-plugin"
import react from "@vitejs/plugin-react";
import macrosPlugin from "vite-plugin-babel-macros";

import path from "path";
// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
    // Load .env from the project root (not `root: "./src"`)
    const env = loadEnv(mode, process.cwd(), "");

    return {
        server: {
            allowedHosts: env.ALLOWED_HOSTS
                ? env.ALLOWED_HOSTS.split(",").map((h) => h.trim())
                : [],
        },
        root: "./src",
        base: "./",
        plugins: [
            zaloMiniApp(),
            react(),
            macrosPlugin()
        ],
        build: {
            target: "es2020",
        },
        resolve: {
            alias: {
                "@assets": path.resolve(__dirname, "src/assets"),
                "@components": path.resolve(__dirname, "src/components"),
                "@common": path.resolve(__dirname, "src/common"),
                "@constants": path.resolve(__dirname, "src/constants"),
                "@routes": path.resolve(__dirname, "src/routes"),
                "@shared": path.resolve(__dirname, "src/shared"),
                "@utils": path.resolve(__dirname, "src/utils"),
                "@pages": path.resolve(__dirname, "src/pages"),
                "@dts": path.resolve(__dirname, "src/types"),
                "@state": path.resolve(__dirname, "src/state"),
                "@service": path.resolve(__dirname, "src/service"),
                "@store": path.resolve(__dirname, "src/store"),
                "@mock": path.resolve(__dirname, "src/mock"),
            },
        },
    };
});
