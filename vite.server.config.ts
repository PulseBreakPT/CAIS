import {defineConfig} from 'vite';
export default defineConfig({publicDir:false,build:{ssr:'server/main.ts',outDir:'dist-server',target:'node22',rolldownOptions:{output:{entryFileNames:'main.js',codeSplitting:false}}}});
