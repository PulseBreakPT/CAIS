import react from '@vitejs/plugin-react';
import {createHash} from 'node:crypto';
import {readdirSync, readFileSync} from 'node:fs';
import {defineConfig, type Plugin} from 'vite';
import {viteSingleFile} from 'vite-plugin-singlefile';

// Lista de ficheiros para a aplicação abrir sem rede. Muda de nome quando algum muda.
const offline = (): Plugin => ({name:'offline',apply:'build',generateBundle(_,bundle) {
  const files = Object.keys(bundle).filter(f => !f.endsWith('.map') && f !== 'index.html'), fixed = ['app.webmanifest',...readdirSync('public/assets').map(f => 'assets/' + f)], hash = createHash('sha256').update([...files].sort().join()).update(readFileSync('index.html')).digest('hex').slice(0,10);
  this.emitFile({type:'asset',fileName:'sw.js',source:`const NAME = 'cais-carga-${hash}', FILES = ${JSON.stringify(['./',...files.sort(),...fixed].filter((f,i,a) => a.indexOf(f) === i))};\n` + readFileSync('src/sw.js','utf8')});
}});
// `--mode single` junta tudo num só ficheiro HTML, para enviar ou abrir sem servidor.
export default defineConfig(({mode}) => ({
  base:'./',
  plugins:[react(),...(mode === 'single' ? [viteSingleFile()] : [offline()])],
  define:{__OFFLINE__:JSON.stringify(mode === 'production')},
  build:{outDir:mode === 'single' ? 'dist-single' : 'dist',assetsInlineLimit:mode === 'single' ? 1e8 : 4096,chunkSizeWarningLimit:1400}
}));
