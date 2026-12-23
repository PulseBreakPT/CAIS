import react from '@vitejs/plugin-react';
import {defineConfig} from 'vite';
import {viteSingleFile} from 'vite-plugin-singlefile';

// `--mode single` junta tudo num só ficheiro HTML, para enviar ou abrir sem servidor.
export default defineConfig(({mode}) => ({
  base:'./',
  plugins:[react(),...(mode === 'single' ? [viteSingleFile()] : [])],
  build:{outDir:mode === 'single' ? 'dist-single' : 'dist',assetsInlineLimit:mode === 'single' ? 1e8 : 4096,chunkSizeWarningLimit:1400}
}));
