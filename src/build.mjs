// 1.2.2 production build: the client entry is a native-only no-op shell.
// Legacy WebGL preview sources remain in the repository only for historical
// comparison; they are not built or loaded by the Electron desktop entry.
import {build} from 'esbuild'
await build({entryPoints:['src/client.js'],outdir:'lib',bundle:true,platform:'browser',format:'iife',target:'es2022',legalComments:'eof',minify:true})
